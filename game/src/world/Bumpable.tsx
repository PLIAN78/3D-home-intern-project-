import { useRef, useState, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { runtime } from "../core/runtime";
import { ReactionContext } from "../models/human";
import { angleDelta } from "../sim/math";
import { focusThreat, newReaction, react, reacting, type Reaction } from "../sim/people";
import { playSound } from "../audio/sounds";

/**
 * Someone standing around the map who reacts to you (sim/people.ts): walk into
 * them and they stumble back, turn to you and grumble, then step back to their
 * spot; drive at them and they dive out of the way and shout after you. Wrap it
 * round a person (feet at the wrapper's origin) anywhere in the scene: it works
 * in world space, whatever the groups above it are turned to.
 */

/** Further than this from you (m), with nothing going on, they're left alone. */
const AWAKE = 40;
/** Sounds are heard within this distance of the camera (m). */
const HEAR = 28;

const base = new THREE.Vector3();
const target = new THREE.Vector3();
const parentQ = new THREE.Quaternion();
const parentQi = new THREE.Quaternion();
const lean = new THREE.Quaternion();
const yawQ = new THREE.Quaternion();
const axis = new THREE.Vector3();
const fwd = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Development only: everyone near you and how they're reacting, for play-tests (window.__people()). */
const nearby = new Map<Reaction, { x: number; z: number; g: THREE.Object3D }>();
if (import.meta.env.DEV && typeof window !== "undefined")
  Object.assign(window, {
    __reactions: () => [...nearby.keys()],
    __people: () => [...nearby].map(([r, at]) => ({ x: +at.x.toFixed(2), z: +at.z.toFixed(2), drawn: at.g.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)), face: r.face, phase: r.phase, kind: r.kind, say: r.say, dx: +r.dx.toFixed(2), dz: +r.dz.toFixed(2), hop: +r.hop.toFixed(2), lean: +r.lean.toFixed(2) })),
  });

export function Bumpable({ children, maxPush = 1.6, reaction }: { children: ReactNode; maxPush?: number; reaction?: Reaction }) {
  const outer = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const [own] = useState(newReaction);
  const r = reaction ?? own;
  const yaw = useRef(0);
  /** Where they were last seen (for a cheap "too far to bother" check), and frames until the next look. */
  const seen = useRef<{ x: number; z: number; wait: number } | null>(null);
  const camera = useThree((s) => s.camera);
  const sound = useReactionSound();
  useFrame((_, rawDt) => {
    const g = outer.current, body = inner.current, parent = g?.parent;
    if (!g || !body || !parent) return;
    const dt = Math.min(rawDt, 0.1);
    const b = runtime.body;
    // Far away and calm: look again only every half second or so.
    const last = seen.current;
    if (last && !reacting(r) && last.wait-- > 0 && Math.hypot(b.x - last.x, b.z - last.z) > AWAKE + 15) return;
    parent.updateWorldMatrix(true, false);
    base.setFromMatrixPosition(parent.matrixWorld);
    seen.current = { x: base.x, z: base.z, wait: 30 };
    if (import.meta.env.DEV) nearby.set(r, { x: base.x, z: base.z, g });
    if (!reacting(r) && Math.hypot(b.x - base.x, b.z - base.z) > AWAKE) {
      if (import.meta.env.DEV) nearby.delete(r);
      if (g.position.lengthSq() > 0 || yaw.current !== 0) {
        g.position.set(0, 0, 0);
        body.quaternion.identity();
        yaw.current = 0;
      }
      return;
    }
    react(r, base.x, base.y, base.z, [focusThreat(b)], dt, maxPush);
    sound(r, base.x + r.dx, base.z + r.dz, camera);

    // Where they are now, in the parent's own space.
    target.set(base.x + r.dx, base.y + r.hop, base.z + r.dz);
    g.position.copy(parent.worldToLocal(target));
    // Turned (from wherever the parent faces) to look at whoever it was, and leaning away.
    parent.getWorldQuaternion(parentQ);
    fwd.set(1, 0, 0).applyQuaternion(parentQ);
    const facing = Math.atan2(fwd.z, fwd.x);
    const want = r.face === null ? 0 : angleDelta(facing, r.face);
    yaw.current += angleDelta(yaw.current, want) * Math.min(1, dt * 10);
    axis.set(r.lz, 0, -r.lx);
    if (axis.lengthSq() < 1e-6) axis.set(0, 0, 1);
    lean.setFromAxisAngle(axis.normalize(), r.lean);
    yawQ.setFromAxisAngle(UP, -yaw.current);
    parentQi.copy(parentQ).invert();
    body.quaternion.copy(parentQi).multiply(lean).multiply(parentQ).multiply(yawQ);
  });
  return (
    <group ref={outer}>
      <group ref={inner}>
        <ReactionContext.Provider value={r}>{children}</ReactionContext.Provider>
      </group>
      <SpeechBubble r={r} />
    </group>
  );
}

/** Plays the sounds of a reaction (a soft bump; a scuffle into the dive and a thump landing), once each. */
export function useReactionSound() {
  const last = useRef({ seq: 0, phase: "none" as Reaction["phase"] });
  return (r: Reaction, x: number, z: number, camera: THREE.Camera) => {
    const was = last.current;
    const fresh = r.seq !== was.seq;
    const landed = was.phase === "leap" && r.phase !== "leap";
    if (fresh || landed) {
      const d = Math.hypot(camera.position.x - x, camera.position.z - z);
      const near = Math.max(0, 1 - d / HEAR);
      if (near > 0) {
        if (fresh && r.kind === "bump") playSound("land", { volume: 0.35 * near, rate: 1.35, jitter: 0.12 });
        else if (fresh && r.kind === "dodge") playSound("jump", { volume: 0.45 * near, jitter: 0.12 });
        else if (landed) playSound("land", { volume: 0.4 * near, jitter: 0.1 });
      }
    }
    was.seq = r.seq;
    was.phase = r.phase;
  };
}

/** A line of speech over someone's head ("Hey, watch it!"), facing the camera; fades out at the end. */
export function SpeechBubble({ r, height = 2.25 }: { r: Reaction; height?: number }) {
  const ref = useRef<THREE.Sprite>(null);
  const shown = useRef<string | null>(null);
  useFrame(() => {
    const sprite = ref.current;
    if (!sprite) return;
    const m = sprite.material;
    if (!r.say || r.sayFor <= 0) {
      sprite.visible = false;
      return;
    }
    if (shown.current !== r.say) {
      const b = bubble(r.say);
      m.map = b.texture;
      m.needsUpdate = true;
      sprite.scale.set(b.aspect * 0.4, 0.4, 1);
      shown.current = r.say;
    }
    sprite.visible = true;
    sprite.position.set(0, height + r.hop * 0.5, 0);
    m.opacity = Math.min(1, r.sayFor / 0.3);
  });
  return (
    <sprite ref={ref} visible={false} renderOrder={10}>
      <spriteMaterial transparent depthWrite={false} />
    </sprite>
  );
}

/** One texture per line, made once and shared. */
const bubbles = new Map<string, { texture: THREE.CanvasTexture; aspect: number }>();
function bubble(text: string) {
  const hit = bubbles.get(text);
  if (hit) return hit;
  const font = '600 44px "Inter", "Segoe UI", system-ui, sans-serif';
  const c = document.createElement("canvas");
  const x = c.getContext("2d")!;
  x.font = font;
  const w = Math.ceil(x.measureText(text).width) + 56, h = 96;
  c.width = w;
  c.height = h + 18;
  x.font = font;
  // A white rounded bubble with a little tail pointing down at the speaker.
  x.fillStyle = "rgba(255,255,255,0.96)";
  x.strokeStyle = "rgba(20,24,28,0.25)";
  x.lineWidth = 3;
  const rad = 30;
  x.beginPath();
  x.moveTo(rad, 2);
  x.lineTo(w - rad, 2);
  x.arcTo(w - 2, 2, w - 2, rad, rad);
  x.lineTo(w - 2, h - rad);
  x.arcTo(w - 2, h - 2, w - rad, h - 2, rad);
  x.lineTo(w / 2 + 14, h - 2);
  x.lineTo(w / 2, h + 16);
  x.lineTo(w / 2 - 14, h - 2);
  x.lineTo(rad, h - 2);
  x.arcTo(2, h - 2, 2, h - rad, rad);
  x.lineTo(2, rad);
  x.arcTo(2, 2, rad, 2, rad);
  x.closePath();
  x.fill();
  x.stroke();
  x.fillStyle = "#1d2125";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(text, w / 2, h / 2 + 2);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const b = { texture, aspect: c.width / c.height };
  bubbles.set(text, b);
  return b;
}

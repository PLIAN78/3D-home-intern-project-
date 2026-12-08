import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CATALOG, type AssetEntry } from "../assets/catalog";
import { REALISTIC } from "../assets/crowd";
import { bestLoaded, onAssetLoaded, release, retain } from "../assets/loader";

/**
 * The realistic animals (scripts/assets/animals.mjs): rigged, animated models
 * for the game's animals. A model loads as it comes; the game sizes it to its
 * species and turns it to face +x with its feet on y = 0 (measured once from
 * its idle pose), and plays idle, walk, trot, run and eat by speed, with the
 * legs matched to the ground speed. Models without a walk get a simple
 * procedural gait on their own leg bones.
 */
export type AnimalRole = "horse" | "elephant" | "goat" | "deer" | "stag" | "bear" | "fox" | "rabbit";
type ClipRole = "idle" | "walk" | "trot" | "run" | "eat";
export interface AnimalInfo {
  roles: AnimalRole[];
  forward: "+x" | "-x" | "+z" | "-z";
  size: { length?: number; height?: number };
  clips: Partial<Record<ClipRole, { source: string; duration: number; travel: number }>>;
  /** m/s each clip shows at normal speed (clips without root motion). */
  speeds: Partial<Record<ClipRole, number>>;
  /** Where a rider's hips go, in the sized model's frame. */
  seat: [number, number, number] | null;
  /** A procedural walk for a model without a walk clip: upper and lower leg bones (regexes) and stride (m). */
  gait?: { upper: string; lower: string; stride: number } | null;
}
export type AnimalEntry = AssetEntry & { animal: AnimalInfo };

const ALL = (Object.values(CATALOG) as AnimalEntry[]).filter((e) => e.kind === "animal" && e.animal);
/** The model for each of the game's animals (none with ?classic, which keeps the code-built ones). */
export const ANIMAL_FOR: Partial<Record<AnimalRole, AnimalEntry>> = REALISTIC ? Object.fromEntries(ALL.flatMap((e) => e.animal.roles.map((r) => [r, e]))) : {};

const YAW: Record<AnimalInfo["forward"], number> = { "+x": 0, "-x": Math.PI, "+z": Math.PI / 2, "-z": -Math.PI / 2 };

interface Fit {
  /** Turn (about y), scale and offset that put the model facing +x, sized, feet on y = 0. */
  yaw: number;
  scale: number;
  offset: THREE.Vector3;
}
const fits = new WeakMap<GLTF, Fit>();

/** Sizes a model once: poses its idle, measures the skinned body, scales it to the species. */
function fitOf(gltf: GLTF, info: AnimalInfo): Fit {
  const known = fits.get(gltf);
  if (known) return known;
  const yaw = YAW[info.forward] ?? 0;
  const turn = new THREE.Group();
  turn.rotation.y = yaw;
  const body = cloneSkinned(gltf.scene);
  turn.add(body);
  const idle = gltf.animations.find((c) => c.name === "idle") ?? gltf.animations[0];
  if (idle) {
    const mixer = new THREE.AnimationMixer(body);
    mixer.clipAction(idle).play();
    mixer.update(0);
  }
  turn.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(turn, true);
  const size = box.getSize(new THREE.Vector3());
  const scale = info.size.length ? info.size.length / Math.max(1e-6, size.x) : (info.size.height ?? 1) / Math.max(1e-6, size.y);
  const centre = box.getCenter(new THREE.Vector3());
  const fit = { yaw, scale, offset: new THREE.Vector3(-centre.x * scale, -box.min.y * scale, -centre.z * scale) };
  fits.set(gltf, fit);
  return fit;
}

/** m/s a clip shows at normal speed: its root motion, or the source's figure. */
function naturalSpeed(info: AnimalInfo, role: ClipRole, scale: number) {
  const c = info.clips[role];
  if (!c) return 0;
  const fromMotion = (c.travel * scale) / Math.max(0.05, c.duration);
  return info.speeds[role] ?? (fromMotion > 0.2 ? fromMotion : { walk: 1.2, trot: 3, run: 6 }[role as "walk"] ?? 0);
}

interface Leg {
  upper: THREE.Bone;
  lower?: THREE.Bone;
  /** Rest rotations, and the sideways axis in each bone's own frame. */
  upperRest: THREE.Quaternion;
  lowerRest?: THREE.Quaternion;
  axisUpper: THREE.Vector3;
  axisLower?: THREE.Vector3;
  phase: number;
  animated: boolean;
  lowerAnimated: boolean;
}

const q = new THREE.Quaternion();

/** One animal: its model's copy, its clips and how they blend. */
export class AnimalRig {
  readonly root = new THREE.Group();
  readonly fit: Fit;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<ClipRole, THREE.AnimationAction>();
  private weights = new Map<ClipRole, number>();
  private natural = new Map<ClipRole, number>();
  private legs: Leg[] = [];
  private stride = 1;
  private cycle = 0;
  private current: ClipRole = "idle";
  /** Names of the bones the clips turn. */
  private clipBones: string[] = [];

  constructor(gltf: GLTF, readonly info: AnimalInfo) {
    this.fit = fitOf(gltf, info);
    const turn = new THREE.Group();
    turn.rotation.y = this.fit.yaw;
    turn.scale.setScalar(this.fit.scale);
    turn.position.copy(this.fit.offset);
    const body = cloneSkinned(gltf.scene);
    body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        // Skinned bounds change as it moves: don't cull a leg that steps out of the rest pose's box.
        m.frustumCulled = false;
      }
    });
    turn.add(body);
    this.root.add(turn);
    this.mixer = new THREE.AnimationMixer(body);
    this.clipBones = gltf.animations.flatMap((c) => c.tracks.filter((t) => t.name.endsWith(".quaternion")).map((t) => t.name.slice(0, -".quaternion".length)));
    for (const clip of gltf.animations) {
      const role = clip.name as ClipRole;
      if (!info.clips[role]) continue;
      const a = this.mixer.clipAction(clip);
      a.play();
      a.setEffectiveWeight(role === "idle" ? 1 : 0);
      a.enabled = role === "idle";
      this.actions.set(role, a);
      this.weights.set(role, role === "idle" ? 1 : 0);
      this.natural.set(role, naturalSpeed(info, role, this.fit.scale));
    }
    // A model without a walk: swing its own legs.
    if (!this.actions.has("walk") && info.gait) this.setupGait(body, info.gait);
    this.mixer.update(Math.random() * 3);
  }

  /** Finds the four upper legs, which end is front, which side, and each leg's sideways axis. */
  private setupGait(body: THREE.Object3D, gait: NonNullable<AnimalInfo["gait"]>) {
    this.root.updateMatrixWorld(true);
    const up = new RegExp(gait.upper, "i"), low = new RegExp(gait.lower, "i");
    const uppers: THREE.Bone[] = [];
    body.traverse((o) => {
      if ((o as THREE.Bone).isBone && up.test(o.name)) uppers.push(o as THREE.Bone);
    });
    if (uppers.length < 4) return;
    // Bones a clip already turns get the swing on top; the others swing from their rest pose.
    const animated = new Set(this.clipBones);
    const inRoot = (o: THREE.Object3D) => this.root.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
    const pos = uppers.map(inRoot);
    const midX = pos.reduce((s, p) => s + p.x, 0) / pos.length;
    // Sideways in the animal's frame (+z, its right), in world space, then in each bone's own frame.
    const lateral = new THREE.Vector3(0, 0, 1).applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()));
    const axisIn = (b: THREE.Bone) => lateral.clone().applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    // A lateral-sequence walk: left hind, left fore, right hind, right fore.
    this.legs = uppers.map((b, i) => {
      const front = pos[i].x > midX, right = pos[i].z > 0;
      let lower: THREE.Bone | undefined;
      b.traverse((o) => {
        if (!lower && o !== b && (o as THREE.Bone).isBone && low.test(o.name)) lower = o as THREE.Bone;
      });
      return {
        upper: b,
        lower,
        upperRest: b.quaternion.clone(),
        lowerRest: lower?.quaternion.clone(),
        animated: animated.has(b.name),
        lowerAnimated: !!lower && animated.has(lower.name),
        axisUpper: axisIn(b),
        axisLower: lower ? axisIn(lower) : undefined,
        phase: (right ? 0.5 : 0) + (front ? 0.25 : 0),
      };
    });
    this.stride = gait.stride * this.fit.scale;
  }

  /** Plays the clips for this speed (m/s); `grazing` while standing picks eat. */
  update(dt: number, speed: number, grazing = false) {
    const s = Math.abs(speed);
    const want = this.choose(s, grazing);
    if (want !== this.current) this.current = want;
    // Cross-fade: every clip eases toward its target weight in about a quarter of a second.
    const k = Math.min(1, dt / 0.25);
    for (const [role, a] of this.actions) {
      const target = role === want ? 1 : 0;
      const w = (this.weights.get(role) ?? 0) + (target - (this.weights.get(role) ?? 0)) * k;
      this.weights.set(role, w);
      a.enabled = w > 0.001;
      a.setEffectiveWeight(w);
      const nat = this.natural.get(role) ?? 0;
      a.timeScale = nat > 0 && s > 0.05 && role !== "idle" && role !== "eat" ? THREE.MathUtils.clamp(s / nat, 0.5, 2.2) : 1;
    }
    this.mixer.update(dt);
    if (this.legs.length) this.swing(dt, s);
  }

  private choose(s: number, grazing: boolean): ClipRole {
    if (s < 0.12) return grazing && this.actions.has("eat") ? "eat" : "idle";
    const moving = (["walk", "trot", "run"] as ClipRole[]).filter((r) => this.actions.has(r));
    if (!moving.length) return "idle";
    // The clip whose own speed is nearest (on a ratio scale), with a little stickiness to the current one.
    let best = moving[0], score = Infinity;
    for (const r of moving) {
      const d = Math.abs(Math.log(s / Math.max(0.1, this.natural.get(r) ?? 1))) - (r === this.current ? 0.15 : 0);
      if (d < score) {
        best = r;
        score = d;
      }
    }
    return best;
  }

  /** The procedural walk: thighs swing and knees lift, in a four-beat sequence, at the ground speed. */
  private swing(dt: number, s: number) {
    const gait = THREE.MathUtils.clamp(s / 0.4, 0, 1);
    this.cycle = (this.cycle + (s / Math.max(0.1, this.stride)) * dt) % 1;
    const amp = 0.38 * gait;
    for (const leg of this.legs) {
      const t = (this.cycle + leg.phase) * Math.PI * 2;
      // On top of the pose the mixer just set, or of the rest pose if no clip moves the leg.
      if (!leg.animated) leg.upper.quaternion.copy(leg.upperRest);
      leg.upper.quaternion.multiply(q.setFromAxisAngle(leg.axisUpper, Math.sin(t) * amp));
      if (leg.lower && leg.axisLower && leg.lowerRest) {
        if (!leg.lowerAnimated) leg.lower.quaternion.copy(leg.lowerRest);
        leg.lower.quaternion.multiply(q.setFromAxisAngle(leg.axisLower, -Math.max(0, Math.cos(t)) * amp * 1.4));
      }
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}

/** The model's glTF once loaded, retained while in use; `wanted` false holds off the download. */
export function useAnimalGltf(entry: AnimalEntry | undefined, priority = 10, wanted = true) {
  const [got, setGot] = useState<{ id: string; gltf: GLTF; lod: number } | null>(null);
  useEffect(() => {
    if (!entry || !wanted) return;
    const check = () => {
      const b = bestLoaded(entry, 0, priority);
      if (b) setGot((g) => (g && g.id === entry.id && g.gltf === b.gltf ? g : { id: entry.id, gltf: b.gltf, lod: b.lod }));
    };
    check();
    return onAssetLoaded(check);
  }, [entry, priority, wanted]);
  const mine = got && entry && got.id === entry.id ? got : null;
  useEffect(() => {
    if (!mine) return;
    retain(mine.id, mine.lod);
    return () => release(mine.id, mine.lod);
  }, [mine]);
  return mine?.gltf ?? null;
}

const visibleUp = (o: THREE.Object3D | null) => {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};

/**
 * A realistic animal standing on y = 0, facing +x, animated by `speed` (m/s).
 * Draws nothing until its model loads: callers show the code-built one till then
 * (useAnimalGltf tells them when it's in).
 */
export function RealAnimal({ entry, gltf, speed, grazing }: { entry: AnimalEntry; gltf: GLTF; speed: () => number; grazing?: () => boolean }) {
  const rig = useMemo(() => new AnimalRig(gltf, entry.animal), [gltf, entry]);
  const holder = useRef<THREE.Group>(null);
  useEffect(() => () => rig.dispose(), [rig]);
  useFrame((_, rawDt) => {
    // Only animals in view of the player animate (a hidden parent means far away).
    if (!visibleUp(holder.current)) return;
    rig.update(Math.min(rawDt, 0.1), speed(), grazing?.() ?? false);
  });
  return (
    <group ref={holder} name={entry.id}>
      <primitive object={rig.root} />
    </group>
  );
}

/** Where a rider's origin goes on a realistic mount (the rider's hips sit `hips` above it). */
export function saddleOf(entry: AnimalEntry, hips: number): [number, number, number] | null {
  const s = entry.animal.seat;
  return s ? [s[0], s[1] - hips, s[2]] : null;
}

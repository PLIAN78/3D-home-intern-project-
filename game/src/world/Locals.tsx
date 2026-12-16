import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { runtime } from "../core/runtime";
import { Human } from "../models/human";
import { mat } from "../render/materials";
import { angleDelta } from "../sim/math";
import { gigById } from "../story/gigs";
import { LOCALS, type Local } from "../story/locals";
import { useGame } from "../story/store";
import { useV6 } from "../story/v6Store";
import { groundAt } from "./terrain";
import { Bumpable } from "./Bumpable";

/** How far away the locals are drawn (m). */
const SHOW = 180;
/** Arriving this close to your map pin clears it (m). */
export const PIN_REACH = 9;

/**
 * The locals who ask favours around the map (story/locals.ts), with a "!"
 * over the head of anyone who still has one; the thing to pick up and a
 * beacon at the next spot of the side job you're on; and a beacon on the pin
 * you dropped on the map.
 */
export function Locals() {
  return (
    <group name="Locals">
      {LOCALS.map((l) => (
        <LocalPerson key={l.id} local={l} />
      ))}
      <GigSpot />
      <PinBeacon />
    </group>
  );
}

const TEAL = "#2fb3a8";
const tealGlow = mat(TEAL, { emissive: TEAL });

/** A person who stands at their spot, turns to you as you come close, and shows "!" while they have a job for you. */
function LocalPerson({ local }: { local: Local }) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const mark = useRef<THREE.Group>(null);
  const near = useRef(false);
  const camera = useThree((s) => s.camera);
  const done = useV6((s) => s.gigsDone.includes(local.gig));
  const mine = useV6((s) => s.gig?.id === local.gig);
  const [x, z] = local.at;
  const y = groundAt(x, z);
  useFrame((_, dt) => {
    const g = root.current;
    if (!g) return;
    g.visible = Math.hypot(camera.position.x - x, camera.position.z - z) < SHOW;
    if (!g.visible) return;
    const b = runtime.body;
    const dx = b.x - x;
    const dz = b.z - z;
    near.current = Math.hypot(dx, dz) < 8;
    const turn = body.current;
    if (turn) {
      const want = near.current ? Math.atan2(dz, dx) : local.facing;
      const cur = -turn.rotation.y;
      turn.rotation.y = -(cur + angleDelta(cur, want) * Math.min(1, dt * 4));
    }
    if (mark.current) {
      mark.current.position.y = 2.45 + Math.sin(runtime.time * 2.4) * 0.08;
      mark.current.rotation.y = runtime.time * 1.6;
    }
  });
  return (
    <group ref={root} position={[x, y, z]} name={local.name}>
      <group ref={body} rotation={[0, -local.facing, 0]}>
        <Bumpable>
          <Human outfit={local.outfit} pose={() => (near.current ? "wave" : "auto")} />
        </Bumpable>
      </group>
      {!done && !mine && (
        <group ref={mark}>
          <mesh position={[0, 0.2, 0]} material={tealGlow}>
            <boxGeometry args={[0.13, 0.42, 0.13]} />
          </mesh>
          <mesh position={[0, -0.13, 0]} material={tealGlow}>
            <boxGeometry args={[0.13, 0.13, 0.13]} />
          </mesh>
        </group>
      )}
    </group>
  );
}

const bandMaterial = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
const tealBand = bandMaterial(TEAL, 0.3);
const tealColumn = new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.16, depthWrite: false, fog: false });
const pinBand = bandMaterial("#ef5b4f", 0.32);
const pinColumn = new THREE.MeshBasicMaterial({ color: "#ef5b4f", transparent: true, opacity: 0.2, depthWrite: false, fog: false });

/** A ring on the ground and a tall, faint column you can see from across the map. */
function Beacon({ at, radius, band, column }: { at: [number, number]; radius: number; band: THREE.Material; column: THREE.Material }) {
  const ring = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (ring.current) ring.current.scale.setScalar(1 + Math.sin(runtime.time * 3) * 0.05);
  });
  const y = groundAt(at[0], at[1]);
  return (
    <group position={[at[0], y, at[1]]}>
      <mesh ref={ring} position={[0, 1.2, 0]} material={band}>
        <cylinderGeometry args={[radius, radius, 2.4, 40, 1, true]} />
      </mesh>
      <mesh position={[0, 40, 0]} material={column}>
        <cylinderGeometry args={[0.35, 0.35, 80, 12, 1, true]} />
      </mesh>
    </group>
  );
}

/** The side job's next spot: a beacon, and the thing to pick up if there is one. */
function GigSpot() {
  const gig = useV6((s) => s.gig);
  const step = gig ? gigById(gig.id)?.steps[gig.step] : undefined;
  if (!step || step.visits || step.chops) return null;
  const [x, z] = step.at;
  const y = groundAt(x, z);
  return (
    <>
      <Beacon at={step.at} radius={Math.min(step.radius, 3.5)} band={tealBand} column={tealColumn} />
      {step.item === "suitcase" && (
        <group position={[x, y, z]} rotation={[0, 0.6, 0]}>
          <mesh position={[0, 0.13, 0]} rotation={[0, 0, Math.PI / 2]} material={mat("#8a2f2a")} castShadow>
            <boxGeometry args={[0.26, 0.72, 0.5]} />
          </mesh>
          <mesh position={[0.42, 0.13, 0]} material={mat("#2a2a2a")}>
            <boxGeometry args={[0.1, 0.05, 0.2]} />
          </mesh>
        </group>
      )}
      {step.item === "kite" && (
        <group position={[x, y + 0.05, z]} rotation={[-Math.PI / 2 + 0.15, 0, 0.5]}>
          <mesh material={mat("#e0a43a")} castShadow>
            <planeGeometry args={[0.8, 0.8]} />
          </mesh>
          <mesh position={[0, -0.75, 0.01]} material={mat("#d23a3a")}>
            <planeGeometry args={[0.05, 1.1]} />
          </mesh>
        </group>
      )}
    </>
  );
}

/** The pin you dropped on the map; it clears itself when you get there. */
function PinBeacon() {
  const pin = useGame((s) => s.pin);
  useFrame(() => {
    const p = useGame.getState().pin;
    if (!p) return;
    const b = runtime.body;
    if (Math.hypot(b.x - p[0], b.z - p[1]) < PIN_REACH) {
      useGame.getState().setPin(null);
      useGame.getState().toast("You've reached your pin.");
    }
  });
  if (!pin) return null;
  return <Beacon at={pin} radius={3} band={pinBand} column={pinColumn} />;
}

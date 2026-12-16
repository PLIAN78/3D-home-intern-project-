import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { runtime } from "../core/runtime";
import { Human } from "../models/human";
import { mat } from "../render/materials";
import { angleDelta } from "../sim/math";
import { GREETERS, type Greeter, type GreeterKind } from "../story/greeters";
import { groundAt } from "./terrain";
import { Bumpable } from "./Bumpable";

/** How far away greeters are drawn (m); their signs show from further. */
const SHOW = 170;
const SIGN = 320;

/**
 * The people at the front of every shop, service, station and mall counter
 * (story/greeters.ts). They face the street, turn to you and wave as you come
 * up, and carry a sign over their head: a gold coin where you can buy
 * things, a blue one where you can travel, a teal "!" where there's work.
 * The people who give side jobs elsewhere (the camp host, Gail, Raj, Rosa)
 * wear the "!" too, while they have one.
 */
export function Greeters() {
  return (
    <group name="Greeters">
      {GREETERS.map((g) => (
        <GreeterPerson key={g.id} greeter={g} />
      ))}
    </group>
  );
}

const GOLD = mat("#f2b707", { emissive: "#c98f00", emissiveIntensity: 0.6, metal: 0.6, rough: 0.35 });
const BLUE = mat("#3d8fe0", { emissive: "#1f5fa8", emissiveIntensity: 0.6, metal: 0.4, rough: 0.4 });
const TEAL = mat("#2fb3a8", { emissive: "#2fb3a8" });
const FACE = mat("#fff4c9", { emissive: "#fff4c9", emissiveIntensity: 0.4 });

/** A coin (gold: buy; blue: travel) with a raised rim and a bright centre, or the "!" of work on offer. */
function Sign({ kind }: { kind: GreeterKind }) {
  if (kind === "job")
    return (
      <group>
        <mesh position={[0, 0.2, 0]} material={TEAL}>
          <boxGeometry args={[0.13, 0.42, 0.13]} />
        </mesh>
        <mesh position={[0, -0.13, 0]} material={TEAL}>
          <boxGeometry args={[0.13, 0.13, 0.13]} />
        </mesh>
      </group>
    );
  const body = kind === "travel" ? BLUE : GOLD;
  return (
    <group rotation={[Math.PI / 2, 0, 0]}>
      <mesh material={body}>
        <cylinderGeometry args={[0.26, 0.26, 0.06, 28]} />
      </mesh>
      <mesh material={body}>
        <torusGeometry args={[0.25, 0.035, 8, 28]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, s * 0.032, 0]} rotation={[-s * (Math.PI / 2), 0, 0]} material={FACE}>
          <circleGeometry args={[0.13, 20]} />
        </mesh>
      ))}
    </group>
  );
}

/** A sign (kind) bobbing and turning over a spot, grown a little with distance so it reads from down the street. */
export function FloatingSign({ kind, at, show = true }: { kind: GreeterKind; at: [number, number, number]; show?: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const d = Math.hypot(camera.position.x - at[0], camera.position.z - at[2]);
    g.visible = show && d < SIGN;
    g.position.y = at[1] + Math.sin(runtime.time * 2.2 + at[0]) * 0.07;
    g.rotation.y = runtime.time * 1.5;
    g.scale.setScalar(1 + Math.max(0, d - 30) / 70);
  });
  return (
    <group ref={ref} position={at}>
      <Sign kind={kind} />
    </group>
  );
}

function GreeterPerson({ greeter: g }: { greeter: Greeter }) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const near = useRef(false);
  const camera = useThree((s) => s.camera);
  const [x, z] = g.at;
  const y = groundAt(x, z);
  useFrame((_, dt) => {
    const d = Math.hypot(camera.position.x - x, camera.position.z - z);
    if (root.current) root.current.visible = d < SHOW;
    if (d >= SHOW) return;
    const b = runtime.body;
    const dx = b.x - x;
    const dz = b.z - z;
    near.current = Math.hypot(dx, dz) < 7 && Math.abs(b.y - y) < 4;
    const turn = body.current;
    if (turn) {
      const want = near.current ? Math.atan2(dz, dx) : g.facing;
      const cur = -turn.rotation.y;
      turn.rotation.y = -(cur + angleDelta(cur, want) * Math.min(1, dt * 4));
    }
  });
  return (
    <group name={`${g.name} · ${g.place}`}>
      <group ref={root} position={[x, y, z]}>
        <group ref={body} rotation={[0, -g.facing, 0]}>
          <Bumpable maxPush={g.indoors ? 0.9 : 1.4}>
            <Human outfit={g.outfit} pose={() => (near.current ? "wave" : "auto")} />
          </Bumpable>
        </group>
      </group>
      {!g.indoors && <FloatingSign kind={g.kind} at={[x, y + 2.5, z]} />}
    </group>
  );
}

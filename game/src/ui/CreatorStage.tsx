import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { runtime } from "../core/runtime";
import { Human } from "../models/human";
import { useGame } from "../story/store";
import { turntable } from "./titleState";

/** The soft grey studio backdrop: light behind the figure, darker toward the edges. */
function backdropTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(256, 300, 20, 256, 300, 360);
  g.addColorStop(0, "#b8bdb6");
  g.addColorStop(0.45, "#7f8681");
  g.addColorStop(1, "#262c2c");
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Width of the creator's side panel on a wide screen (matches .creator-panel in styles.css). */
export const PANEL_WIDTH = (w: number) => Math.min(460, Math.max(340, w * 0.36));

/**
 * The character creator's 3D side (behind ui/Creator.tsx): you, in the look
 * you're making, on a turntable in a small grey studio. It stands where you'll
 * start, so the sun's shadows fall on its floor. The camera frames the figure
 * in the part of the screen the panel leaves free, and moves in for a close-up.
 */
export function CreatorStage() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const outfit = useGame((s) => s.outfit);
  const turn = useRef<THREE.Group>(null);
  const zoom = useRef(turntable.zoom);
  const at = useMemo(() => ({ x: runtime.body.x, z: runtime.body.z }), []);
  const backdrop = useMemo(() => new THREE.MeshBasicMaterial({ map: backdropTexture(), fog: false, toneMapped: false }), []);
  useEffect(
    () => () => {
      backdrop.map?.dispose();
      backdrop.dispose();
      camera.clearViewOffset();
    },
    [backdrop, camera],
  );
  useFrame((state, raw) => {
    const dt = Math.min(raw, 0.1);
    const t = turntable;
    if (t.sway && !t.dragging) t.yaw = Math.sin(state.clock.elapsedTime * 0.35) * 0.5;
    if (turn.current) turn.current.rotation.y = t.yaw;
    zoom.current += (t.zoom - zoom.current) * Math.min(1, dt * 6);
    const z = zoom.current;
    // Whole body from 2.7 m; head and shoulders from 1.15 m.
    const dist = 2.7 - 1.55 * z, eye = 1.0 + 0.58 * z;
    camera.position.set(at.x + dist, eye + 0.08, at.z);
    camera.lookAt(at.x, eye, at.z);
    // Centre the figure in the space beside the panel (or above it, on a narrow screen).
    const W = size.width, H = size.height;
    if (W < 760) camera.setViewOffset(W, H, 0, H * 0.29, W, H);
    else camera.setViewOffset(W, H, PANEL_WIDTH(W) / 2, 0, W, H);
  });
  return (
    <group name="Character creator">
      <mesh position={[at.x - 4.5, 3.5, at.z]} rotation={[0, Math.PI / 2, 0]} material={backdrop}>
        <planeGeometry args={[34, 20]} />
      </mesh>
      <mesh position={[at.x, 0.002, at.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[9, 48]} />
        <meshStandardMaterial color="#8b918c" roughness={0.95} />
      </mesh>
      <pointLight position={[at.x + 2.2, 2.3, at.z + 1.4]} intensity={6} distance={9} decay={1.6} color="#fff6ea" />
      <group ref={turn} position={[at.x, 0.002, at.z]}>
        <Human outfit={outfit} pose={() => (performance.now() < turntable.waveUntil ? "wave" : "auto")} motion={{ speed: () => 0 }} />
      </group>
    </group>
  );
}

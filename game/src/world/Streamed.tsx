import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

/**
 * A district drawn only while the camera is near it. The fog turns everything
 * past about 980 m fully to haze, so a district further than that from the
 * camera is taken out of the scene: fewer objects to cull and draw every
 * frame, and its geometry is freed from the graphics card. It comes back when
 * the camera is within MOUNT m of its bounds (the gap stops it flickering).
 * Physics, people and vehicles don't live here, so nothing else changes.
 */

/** x0, z0, x1, z1 (m). */
export type Bounds = readonly [number, number, number, number];

export const STREAM = { mount: 880, unmount: 960 };
const CHECK_EVERY = 0.5;

/** Ground distance from a point to a box (0 inside it). */
export function distanceToBounds(x: number, z: number, b: Bounds) {
  const dx = Math.max(b[0] - x, 0, x - b[2]);
  const dz = Math.max(b[1] - z, 0, z - b[3]);
  return Math.hypot(dx, dz);
}

/** Whether a district at this distance is drawn, given whether it is now. */
export function streamedIn(shown: boolean, distance: number) {
  return shown ? distance < STREAM.unmount : distance < STREAM.mount;
}

/** The districts that come and go, with their bounds as measured in the scene. */
export const DISTRICT_BOUNDS = {
  campus: [502, 531, 899, 991],
  downtown: [520, -928, 848, -568],
  airport: [-896, -275, -619, 275],
  woods: [-996, 428, -428, 993],
} as const satisfies Record<string, Bounds>;

export function Streamed({ bounds, children }: { bounds: Bounds; children: ReactNode }) {
  const camera = useThree((s) => s.camera);
  const [shown, setShown] = useState(() => streamedIn(false, distanceToBounds(camera.position.x, camera.position.z, bounds)));
  const timer = useRef(0);
  useFrame((_, dt) => {
    timer.current += dt;
    if (timer.current < CHECK_EVERY) return;
    timer.current = 0;
    const next = streamedIn(shown, distanceToBounds(camera.position.x, camera.position.z, bounds));
    if (next !== shown) setShown(next);
  });
  return shown ? <Freed>{children}</Freed> : null;
}

/** Frees the district's geometry and canvas-drawn textures from the graphics card when it goes (they upload again if used). */
function Freed({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const g = group.current;
    return () => {
      g?.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const m of mats) for (const v of Object.values(m)) if (v instanceof THREE.CanvasTexture) v.dispose();
      });
    };
  }, []);
  return <group ref={group}>{children}</group>;
}

import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { Acc } from "./builder";
import { SINGLES, TOWNS } from "./designs";
import { buildSingle } from "./single";
import { buildTownUnit } from "./town";
import { houseMaterial } from "./materials";
import { runtime } from "../core/runtime";

/**
 * `?houses`: a street of every Caivan elevation side by side, for checking the
 * models against the renderings. `&i=<n>` frames house n from the front,
 * `&view=corner|aerial|close`, `&lod=1` shows the distant version.
 */
const params = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
export const GALLERY = params.has("houses");

const SPACING = 19;
/** The sun is to the north (−z): turn the houses to face it, like the south side of a street. */
const FACE_SUN = params.has("back") ? new THREE.Matrix4() : new THREE.Matrix4().makeRotationY(Math.PI);
const SIDE = params.has("back") ? -1 : 1;
const FIT = { W: 15.25, D: 15, gW: 6.1, gProject: 1.2, garageSide: "right" as const };

function useHouseMeshes(lod: 0 | 1) {
  return useMemo(() => {
    const out: { key: string; geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];
    SINGLES.forEach((d, i) => {
      const acc = new Acc();
      buildSingle(acc, d, { ...FIT, garageSide: i % 5 === 4 ? "left" : "right" }, { lod, seed: i * 7919 + 13 });
      const m = new THREE.Matrix4().makeTranslation(i * SPACING * SIDE, 0, 0).multiply(FACE_SUN);
      for (const [k, g] of acc.toGeometries(m)) out.push({ key: `${d.id}:${k}`, geometry: g, material: houseMaterial(k) });
    });
    // A block of four Perfect Townhomes after the singles.
    TOWNS.forEach((t, ti) => {
      for (let u = 0; u < 4; u++) {
        const acc = new Acc();
        buildTownUnit(acc, t, { W: 7.2, D: 12.5, gW: 3.6, garageSide: u % 2 ? "left" : "right", index: u, count: 4 }, { lod, seed: u * 31 + ti });
        const m = new THREE.Matrix4().makeTranslation(SINGLES.length * SPACING + 6 + ti * 34 - u * 7.2, 0, 0).multiply(FACE_SUN);
        for (const [k, g] of acc.toGeometries(m)) out.push({ key: `${t.id}:${u}:${k}`, geometry: g, material: houseMaterial(k) });
      }
    });
    return out;
  }, [lod]);
}

/** Puts the camera in front of (or beside, or above) house `x`. */
function frameCamera(camera: THREE.Camera, x: number, view: string) {
  // The sun's shadow map follows the player; here, the house being looked at.
  Object.assign(runtime.body, { x, z: -18 * SIDE });
  runtime.cameraYaw = Math.PI / 2;
  if (view === "corner") camera.position.set(x - 15 * SIDE, 5, -34 * SIDE);
  else if (view === "aerial") camera.position.set(x - 30 * SIDE, 38, -60 * SIDE);
  else if (view === "close") camera.position.set(x + 2 * SIDE, 2.2, -22 * SIDE);
  else camera.position.set(x, 3.2, -38 * SIDE);
  camera.lookAt(new THREE.Vector3(x, 4.2, -8 * SIDE));
  if (camera instanceof THREE.PerspectiveCamera) {
    camera.fov = 45;
    camera.updateProjectionMatrix();
  }
}

function GalleryCamera() {
  const camera = useThree((s) => s.camera);
  const i = Number(params.get("i") ?? 0);
  const view = params.get("view") ?? "front";
  const x = i < SINGLES.length ? i * SPACING * SIDE : SINGLES.length * SPACING + 6 + (i - SINGLES.length) * 34 - 10.8;
  useEffect(() => frameCamera(camera, x, view), [camera, x, view]);
  return <OrbitControls target={[x, 4.2, -8 * SIDE]} makeDefault />;
}

export function HouseGallery() {
  const lod = params.get("lod") === "1" ? 1 : 0;
  const meshes = useHouseMeshes(lod);
  useEffect(() => () => meshes.forEach((m) => m.geometry.dispose()), [meshes]);
  return (
    <group name="HouseGallery">
      <GalleryCamera />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[SINGLES.length * SPACING * 0.5, 0, -10]} receiveShadow>
        <planeGeometry args={[SINGLES.length * SPACING + 200, 200]} />
        <meshStandardMaterial color="#5f7d45" roughness={1} />
      </mesh>
      {meshes.map((m) => (
        <mesh key={m.key} geometry={m.geometry} material={m.material} castShadow receiveShadow />
      ))}
    </group>
  );
}

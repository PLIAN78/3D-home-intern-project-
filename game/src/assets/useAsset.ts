import { useEffect, useState, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { assetEntry, lodFor, type AssetEntry } from "./catalog";
import { bestLoaded, onAssetLoaded, release, retain } from "./loader";

/**
 * The best loaded LOD of asset `id` (the wanted one once it's in): state, set
 * when a download finishes, so a re-render picks it up. Null until anything
 * has loaded. Keeps the LOD it returns from being freed while it's shown.
 */
export function useAssetScene(id: string | undefined, lod: number, priority: number) {
  const [got, setGot] = useState<{ id: string; scene: THREE.Object3D; lod: number } | null>(null);
  useEffect(() => {
    const entry = id ? assetEntry(id) : undefined;
    if (!id || !entry) return;
    const check = () => {
      const b = bestLoaded(entry, lod, priority);
      if (b) setGot((g) => (g && g.id === id && g.scene === b.gltf.scene ? g : { id, scene: b.gltf.scene, lod: b.lod }));
    };
    check();
    return onAssetLoaded(check);
  }, [id, lod, priority]);
  const mine = got && got.id === id ? got : null;
  useEffect(() => {
    if (!mine) return;
    retain(mine.id, mine.lod);
    return () => release(mine.id, mine.lod);
  }, [mine]);
  return mine?.scene ?? null;
}

const at = new THREE.Vector3();
/** The LOD for an asset at `ref`'s distance from the camera (starts at the far LOD; re-renders only on a change). */
export function useAssetLod(entry: AssetEntry | undefined, ref: RefObject<THREE.Object3D | null>) {
  const camera = useThree((st) => st.camera);
  const [lod, setLod] = useState(() => (entry ? entry.lods.length - 1 : 0));
  useFrame(() => {
    const o = ref.current;
    if (!entry || !o || !o.visible) return;
    o.getWorldPosition(at);
    const want = lodFor(entry, at.distanceTo(camera.position));
    if (want !== lod) setLod(want);
  });
  return lod;
}

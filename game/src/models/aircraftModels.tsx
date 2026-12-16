import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CATALOG, type AssetEntry } from "../assets/catalog";
import { REALISTIC } from "../assets/crowd";
import { loadKtx2 } from "../assets/loader";
import { useAssetLod, useAssetScene } from "../assets/useAsset";

/**
 * The realistic aircraft (scripts/assets/aircraft.mjs): models of no real make
 * or type, facing +x and standing on y = 0. Their rotors and propellers are
 * nodes named spin-<part> pivoting on the part's hub; `fit.spin` says where
 * each hub is, which axis it turns about and how far its blades reach.
 */
export type AircraftRole = "heli" | "trainer" | "airliner";
export interface SpinFit {
  at: [number, number, number];
  axis: "x" | "y" | "z";
  radius: number;
  /** Where the blade tips sit along the axis, from the hub (a rotor's blades are above its hub). */
  tip: number;
}
export type AircraftEntry = AssetEntry & {
  role: AircraftRole;
  fit: { scale: number; spin: Record<string, SpinFit>; box: [[number, number, number], [number, number, number]] };
};

/** The model for each kind of aircraft (none with ?classic: the code-built ones then). */
export const AIRCRAFT_FOR: Partial<Record<AircraftRole, AircraftEntry>> = REALISTIC
  ? Object.fromEntries((Object.values(CATALOG) as AircraftEntry[]).filter((e) => e.category === "aviation" && e.role && e.fit).map((e) => [e.role, e]))
  : {};

const paints = new Map<string, Promise<THREE.Texture>>();
/** A paint variant's colour texture, loaded once however many aircraft wear it. */
function paintTexture(file: string) {
  let p = paints.get(file);
  if (!p) {
    p = loadKtx2(import.meta.env.BASE_URL + file).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
    paints.set(file, p);
  }
  return p;
}

/** The paint variant's texture: undefined when none is asked for, null while it loads. */
function usePaint(entry: AircraftEntry | undefined, name: string | undefined) {
  const file = name ? entry?.variants.find((v) => v.name === name)?.texture : undefined;
  const [got, setGot] = useState<{ file: string; texture: THREE.Texture } | null>(null);
  useEffect(() => {
    if (!file) return;
    let live = true;
    paintTexture(file).then(
      (texture) => live && setGot({ file, texture }),
      (e) => console.warn(`paint ${file} failed to load`, e),
    );
    return () => {
      live = false;
    };
  }, [file]);
  if (!file) return undefined;
  return got?.file === file ? got.texture : null;
}

export interface AircraftModel {
  object: THREE.Object3D;
  /** The spinning parts by name (rotor, tail, prop). */
  spin: Record<string, THREE.Object3D>;
}

/**
 * A copy of an aircraft's model in the LOD its distance from the camera calls
 * for, wearing paint variant `paint`; null until it (and its paint) has loaded,
 * so the caller draws the code-built aircraft meanwhile. `ref`: where the
 * aircraft is (for the LOD).
 */
export function useAircraft(entry: AircraftEntry | undefined, ref: RefObject<THREE.Object3D | null>, paint?: string, priority = 3): AircraftModel | null {
  const lod = useAssetLod(entry, ref);
  const scene = useAssetScene(entry?.id, lod, priority);
  const texture = usePaint(entry, paint);
  return useMemo(() => {
    if (!scene || texture === null) return null;
    const object = scene.clone(true);
    if (texture) {
      const painted = new Map<THREE.Material, THREE.Material>();
      object.traverse((o) => {
        const m = o as THREE.Mesh;
        const mat = m.isMesh ? (m.material as THREE.MeshStandardMaterial) : null;
        if (!mat?.map) return;
        let p = painted.get(mat);
        if (!p) {
          const c = mat.clone();
          c.map = texture;
          painted.set(mat, (p = c));
        }
        m.material = p;
      });
    }
    const spin: Record<string, THREE.Object3D> = {};
    object.traverse((o) => {
      const part = /^spin-(\w+)$/.exec(o.name)?.[1];
      if (part) spin[part] = o;
    });
    return { object, spin };
  }, [scene, texture]);
}

/** Turns each spinning part at its rate (radians a second). */
export function useSpin(entry: AircraftEntry | undefined, model: AircraftModel | null, rates: Record<string, () => number>) {
  // The frame loop reads the latest render's arguments.
  const live = useRef({ entry, model, rates });
  useEffect(() => {
    live.current = { entry, model, rates };
  });
  useFrame((_, dt) => {
    const { entry, model, rates } = live.current;
    if (!entry || !model) return;
    for (const [part, rate] of Object.entries(rates)) {
      const node = model.spin[part], fit = entry.fit.spin[part];
      if (node && fit) node.rotation[fit.axis] += rate() * dt;
    }
  });
}

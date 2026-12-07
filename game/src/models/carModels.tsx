import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { assetEntry, CATALOG, lodFor, type AssetEntry } from "../assets/catalog";
import { REALISTIC } from "../assets/crowd";
import { bestLoaded, onAssetLoaded, release, retain } from "../assets/loader";
import { VEHICLES, type VehicleId } from "../sim/vehicle";
import { SEATED_HIP } from "./human";

/**
 * The realistic cars (scripts/assets/cars.mjs): original-design models fitted
 * to the game's vehicles. Each is a body and one wheel. In the car's own frame
 * the front faces +x, the right side is +z, the axles' midpoint is at x = 0
 * and the tyres stand on y = 0; `fit` gives the wheels' positions and size.
 */
export interface CarFit {
  scale: number;
  wheelbase: number;
  front: number;
  rear: number;
  /** Half the distance between the left and right wheels' centres. */
  track: number;
  radius: number;
  width: number;
  /** The whole car's bounds in its own frame: [min, max]. */
  box: [[number, number, number], [number, number, number]];
}
/** seat: the seated driver's hips in the car's own frame (null: the vehicle's usual seat). */
export type CarEntry = AssetEntry & { vehicle: VehicleId | null; fit: CarFit; wheel: string; seat: [number, number, number] | null; title?: string };

const ALL = Object.values(CATALOG) as CarEntry[];
/** ?devcars also uses pipeline test models (ids starting "dev-"), which never ship. */
const DEV = typeof location !== "undefined" && /[?&]devcars\b/.test(location.search);
/** Every car model. */
export const CAR_MODELS: CarEntry[] = ALL.filter((e) => e.kind === "vehicle" && e.fit && (DEV || !e.id.startsWith("dev-")));
/** The model for each of the player's vehicles (when realistic models are on: not with ?classic). */
export const CAR_FOR: Partial<Record<VehicleId, CarEntry>> = REALISTIC ? Object.fromEntries(CAR_MODELS.filter((e) => e.vehicle).map((e) => [e.vehicle, e])) : {};
/** The dealership's photo of a vehicle with a realistic model (public/ui/cars/<id>.webp), else null. */
export const carPhoto = (id: VehicleId) => (CAR_FOR[id] ? `${import.meta.env.BASE_URL}ui/cars/${id}.webp` : null);
/** Everyday cars for traffic and car parks (tagged "traffic" in cars.source.json). */
export const TRAFFIC_MODELS: CarEntry[] = REALISTIC ? CAR_MODELS.filter((e) => e.tags.includes("traffic")) : [];
const tagged = (tag: string) => TRAFFIC_MODELS.filter((e) => e.tags.includes(tag));
/** Traffic and parked cars: n-th pickup, police car or everyday car. */
export function trafficModel(kind: "car" | "truck" | "police", n: number): CarEntry | undefined {
  const pool = kind === "car" ? TRAFFIC_MODELS.filter((e) => !e.tags.includes("pickup")) : tagged(kind === "truck" ? "pickup" : "police");
  const list = pool.length ? pool : TRAFFIC_MODELS;
  return list.length ? list[n % list.length] : undefined;
}

/**
 * The best loaded LOD of `id` (the wanted one once it's in): state, set when a
 * download finishes, so a re-render picks it up.
 */
function useModel(id: string | undefined, lod: number, priority: number) {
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

/**
 * True once a car's body and wheel have loaded (any LOD). Starts their
 * downloads: the detailed LOD with `detailed` (the player's car), else the
 * light one (traffic and parked cars load their detail when the camera nears).
 */
export function useCarReady(entry: CarEntry | undefined, priority = 5, detailed = false) {
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    const body = entry, wheel = entry && assetEntry(entry.wheel);
    if (!body || !wheel) return;
    const lod = detailed ? 0 : body.lods.length - 1;
    const check = () => {
      if (bestLoaded(body, lod, priority) && bestLoaded(wheel, Math.min(lod, wheel.lods.length - 1), priority)) setReady(body.id);
    };
    check();
    return onAssetLoaded(check);
  }, [entry, priority, detailed]);
  return !!entry && ready === entry.id;
}

/** A copy of a loaded model; materials marked as car paint take `color` (when given). */
function copyOf(scene: THREE.Object3D, color?: string) {
  const copy = scene.clone(true);
  if (!color) return copy;
  const paint = new Map<THREE.Material, THREE.Material>();
  copy.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const swap = (mat: THREE.Material) => {
      if (!mat.userData?.paint) return mat;
      let p = paint.get(mat);
      if (!p) {
        p = mat.clone();
        const sm = p as THREE.MeshStandardMaterial;
        // A painted texture keeps its detail: tint it toward the colour instead of replacing it.
        sm.color = new THREE.Color(color);
        paint.set(mat, p);
      }
      return p;
    };
    m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material);
  });
  return copy;
}

/** A car's body. `priority`: download order (the player's own car comes first). */
export function CarModelBody({ entry, color, lod = 0, priority = 5 }: { entry: CarEntry; color?: string; lod?: number; priority?: number }) {
  const scene = useModel(entry.id, lod, priority);
  const object = useMemo(() => (scene ? copyOf(scene, color) : null), [scene, color]);
  return object ? <primitive object={object} /> : null;
}

/** One of a car's wheels, centred on its hub; `side` −1 mirrors it for the car's left. */
export function CarModelWheel({ entry, side, lod = 0, priority = 5 }: { entry: CarEntry; side: 1 | -1; lod?: number; priority?: number }) {
  const scene = useModel(entry.wheel, lod, priority);
  const object = useMemo(() => (scene ? scene.clone(true) : null), [scene]);
  return object ? <primitive object={object} scale={[1, 1, side]} /> : null;
}

/** Wheel hub positions in the car's frame: front right, front left, rear right, rear left. */
export const hubsOf = (fit: CarFit): [number, number, number][] => [
  [fit.front, fit.radius, fit.track],
  [fit.front, fit.radius, -fit.track],
  [fit.rear, fit.radius, fit.track],
  [fit.rear, fit.radius, -fit.track],
];

/**
 * A whole car standing on y = 0. `wheels` receives each wheel's outer group
 * (position, steering) whose first child spins about z, the same shape as the
 * code-built Wheel, so the game can drive either.
 */
export function RealCar({ entry, color, lod = 0, priority = 5, wheels }: { entry: CarEntry; color?: string; lod?: number; priority?: number; wheels?: { current: (THREE.Group | null)[] } }) {
  return (
    <group>
      <CarModelBody entry={entry} color={color} lod={lod} priority={priority} />
      {hubsOf(entry.fit).map((h, i) => (
        <group
          key={i}
          position={h}
          ref={(el) => {
            if (wheels) wheels.current[i] = el;
          }}
        >
          <group>
            <CarModelWheel entry={entry} side={i % 2 === 0 ? 1 : -1} lod={lod} priority={priority} />
          </group>
        </group>
      ))}
    </group>
  );
}

const at = new THREE.Vector3();
/** The LOD for a car at `ref`'s distance from the camera (starts at the far LOD; re-renders only on a change). */
export function useCarLod(entry: CarEntry | undefined, ref: RefObject<THREE.Object3D | null>) {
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

/** A parked car standing on y = 0, front toward +x (dealer displays, car parks). */
export function StillCar({ entry, color }: { entry: CarEntry; color?: string }) {
  const ref = useRef<THREE.Group>(null);
  const lod = useCarLod(entry, ref);
  return (
    <group ref={ref}>
      <RealCar entry={entry} color={color} lod={lod} />
    </group>
  );
}

/**
 * Where a realistic model goes on a vehicle's physics chassis: its axles'
 * midpoint between the physics wheels, its tyres on the ground the chassis
 * rests on, its own wheels in its own wheel arches (a hub's y here is at the
 * suspension's rest, like the code-built wheels' wheelY).
 */
export function modelPlace(id: VehicleId, model: CarEntry) {
  const spec = VEHICLES[id], f = model.fit;
  const sag = spec.suspensionRest * 0.72;
  const ground = -(spec.wheelRadius + sag - spec.wheelY);
  const mid = (spec.wheelFront + spec.wheelRear) / 2;
  const hubY = ground + f.radius + sag;
  const hubs: [number, number, number][] = [
    [mid + f.front, hubY, f.track],
    [mid + f.front, hubY, -f.track],
    [mid + f.rear, hubY, f.track],
    [mid + f.rear, hubY, -f.track],
  ];
  // `seat` is where the seated driver's hips go; the driver figure's origin is SEATED_HIP below them.
  const seat: [number, number, number] | null = model.seat ? [mid + model.seat[0], ground + model.seat[1] - SEATED_HIP.y, model.seat[2]] : null;
  return { body: [mid, ground, 0] as [number, number, number], hubs, seat, spinScale: spec.wheelRadius / f.radius };
}

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Lot } from "@/lib/models/community";
import { Acc, MAT_KEYS, type MatKey } from "./builder";
import { housePlans, variantKey, type HousePlan } from "./assign";
import { buildSingle, gardenSpots } from "./single";
import { leafMaterial, WIND } from "../world/Vegetation";
import { buildTownUnit } from "./town";
import { farHide, houseMaterial, MAX_CHUNKS } from "./materials";
import { useQuality } from "../render/quality";

/**
 * Every finished (and closed-in) home on the Caivan streets, as realistic
 * Caivan elevations. The far version of the whole city is one mesh per
 * material; chunks of about 100 m near the camera switch to the detailed
 * model, built a little at a time so it never stalls a frame. Houses with the
 * same design, side and stage share one built geometry (copied into place).
 */

export type HouseState = "complete" | "closed-in";

interface Arrays {
  p: Float32Array;
  n: Float32Array;
  uv: Float32Array;
  c: Float32Array;
}
const variants = new Map<string, Map<MatKey, Arrays>>();

/** Cladding goes on last: closed-in houses show house wrap where it will be. */
const WRAPPED: Partial<Record<MatKey, MatKey>> = {
  "brick-red": "wrap",
  "brick-dark": "wrap",
  "brick-buff": "wrap",
  "stone-light": "wrap",
  "stone-dark": "wrap",
  "siding-lap": "wrap",
  "siding-vertical": "wrap",
};

function variant(plan: HousePlan, state: HouseState, lod: 0 | 1): Map<MatKey, Arrays> {
  const key = variantKey(plan, state, lod);
  let v = variants.get(key);
  if (v) return v;
  const acc = new Acc();
  if (state === "closed-in") acc.remap = WRAPPED;
  const seed = key.length * 131 + key.charCodeAt(2) * 17;
  if (plan.kind === "single") buildSingle(acc, plan.design, plan.fit, { lod, seed });
  else buildTownUnit(acc, plan.design, plan.fit, { lod, seed });
  v = new Map();
  for (const [k, b] of acc.parts) {
    // House wrap is white; everything wrapped takes its colour.
    const c = k === "wrap" ? b.c.map((_, i) => [0.82, 0.85, 0.88][i % 3]) : b.c;
    v.set(k, { p: new Float32Array(b.p), n: new Float32Array(b.n), uv: new Float32Array(b.uv), c: new Float32Array(c) });
  }
  variants.set(key, v);
  return v;
}

interface Placed {
  plan: HousePlan;
  state: HouseState;
  chunk: number;
}

const _v = new THREE.Vector3();
const _nm = new THREE.Matrix3();

/** Merges placed copies of house variants into one geometry per material. */
function merge(items: Placed[], lod: 0 | 1, withChunk: boolean): Map<MatKey, THREE.BufferGeometry> {
  const sizes = new Map<MatKey, number>();
  const parts = items.map((it) => ({ it, v: variant(it.plan, it.state, lod) }));
  for (const { v } of parts) for (const [k, a] of v) sizes.set(k, (sizes.get(k) ?? 0) + a.p.length / 3);
  const out = new Map<MatKey, THREE.BufferGeometry>();
  for (const k of MAT_KEYS) {
    const n = sizes.get(k);
    if (!n) continue;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), UV = new Float32Array(n * 2), C = new Float32Array(n * 3);
    const CH = withChunk ? new Float32Array(n) : null;
    let o = 0;
    for (const { it, v } of parts) {
      const a = v.get(k);
      if (!a) continue;
      const m = it.plan.matrix;
      _nm.getNormalMatrix(m);
      const cnt = a.p.length / 3;
      for (let i = 0; i < cnt; i++) {
        _v.set(a.p[i * 3], a.p[i * 3 + 1], a.p[i * 3 + 2]).applyMatrix4(m);
        P[(o + i) * 3] = _v.x;
        P[(o + i) * 3 + 1] = _v.y;
        P[(o + i) * 3 + 2] = _v.z;
        _v.set(a.n[i * 3], a.n[i * 3 + 1], a.n[i * 3 + 2]).applyMatrix3(_nm).normalize();
        N[(o + i) * 3] = _v.x;
        N[(o + i) * 3 + 1] = _v.y;
        N[(o + i) * 3 + 2] = _v.z;
        if (CH) CH[o + i] = it.chunk;
      }
      UV.set(a.uv, o * 2);
      C.set(a.c, o * 3);
      o += cnt;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(UV, 2));
    g.setAttribute("color", new THREE.BufferAttribute(C, 3));
    if (CH) g.setAttribute("aChunk", new THREE.BufferAttribute(CH, 1));
    g.computeBoundingSphere();
    out.set(k, g);
  }
  return out;
}

const CHUNK = 96;

function meshesFor(geoms: Map<MatKey, THREE.BufferGeometry>, far: boolean) {
  const group = new THREE.Group();
  for (const [k, g] of geoms) {
    const mesh = new THREE.Mesh(g, houseMaterial(k, far));
    mesh.castShadow = k !== "glass";
    mesh.receiveShadow = true;
    mesh.name = `house-${k}`;
    group.add(mesh);
  }
  return group;
}

function disposeGroup(g: THREE.Group) {
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
  });
  g.removeFromParent();
}

interface NearState {
  near: Map<number, THREE.Group>;
  pending: number[];
  timer: number;
}

function resetNear(st: NearState) {
  for (const g of st.near.values()) disposeGroup(g);
  st.near.clear();
  st.pending = [];
  farHide.value.fill(0);
}

/**
 * Four times a second, work out which chunks are within reach of the camera
 * (nearest first); each frame, build or show one of them in full detail and
 * hide its far copy. A chunk that's taking long builds over several frames
 * (a couple of new house variants per frame, at most ~6 ms).
 */
function stepNear(st: NearState, root: THREE.Group, cam: THREE.Vector3, placed: Placed[], centres: THREE.Vector3[], reach: number, dt: number) {
  st.timer -= dt;
  if (st.timer <= 0) {
    st.timer = 0.25;
    const want: { id: number; d: number }[] = [];
    centres.forEach((c, id) => {
      const d = Math.max(0, Math.hypot(cam.x - c.x, cam.z - c.z) - CHUNK * 0.7);
      if (d < reach) want.push({ id, d });
    });
    want.sort((a, b) => a.d - b.d);
    const wantIds = new Set(want.map((w) => w.id));
    for (const [id, g] of st.near) {
      if (wantIds.has(id)) continue;
      // Out of reach: back to the far model (the detail is kept for a while unless there's a lot of it).
      g.visible = false;
      farHide.value[id] = 0;
      if (st.near.size > 10) {
        disposeGroup(g);
        st.near.delete(id);
      }
    }
    st.pending = want.map((w) => w.id).filter((id) => !st.near.get(id)?.visible);
  }
  const id = st.pending.shift();
  if (id === undefined) return;
  let g = st.near.get(id);
  if (!g) {
    const items = placed.filter((p) => p.chunk === id);
    const t0 = performance.now();
    let built = 0;
    for (const it of items) {
      if (variants.has(variantKey(it.plan, it.state, 0))) continue;
      variant(it.plan, it.state, 0);
      built++;
      if (performance.now() - t0 > 6 || built >= 2) {
        st.pending.unshift(id);
        return;
      }
    }
    g = meshesFor(merge(items, 0, false), false);
    st.near.set(id, g);
    root.add(g);
  }
  g.visible = true;
  farHide.value[id] = 1;
}

export function CaivanHomes({ allLots, states }: { allLots: Lot[]; states: Map<string, HouseState> }) {
  const plans = useMemo(() => housePlans(allLots), [allLots]);
  const high = useQuality((s) => s.level === "high");
  const root = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);

  // Stable chunk ids from the lots' positions.
  const chunkOf = useMemo(() => {
    const ids = new Map<string, number>();
    const map = new Map<string, number>();
    const centres: THREE.Vector3[] = [];
    for (const lot of allLots) {
      const key = `${Math.floor(lot.position[0] / CHUNK)}:${Math.floor(lot.position[2] / CHUNK)}`;
      let id = ids.get(key);
      if (id === undefined) {
        id = Math.min(MAX_CHUNKS - 1, ids.size);
        ids.set(key, id);
        centres[id] = new THREE.Vector3((Math.floor(lot.position[0] / CHUNK) + 0.5) * CHUNK, 4, (Math.floor(lot.position[2] / CHUNK) + 0.5) * CHUNK);
      }
      map.set(lot.id, id);
    }
    return { map, centres };
  }, [allLots]);

  const placed = useMemo(() => {
    const list: Placed[] = [];
    for (const [id, state] of states) {
      const plan = plans.get(id);
      if (plan) list.push({ plan, state, chunk: chunkOf.map.get(id) ?? 0 });
    }
    return list;
  }, [plans, states, chunkOf]);

  // The far city: built at once (variants are cached, so rebuilding after a stage change is a copy).
  const far = useMemo(() => meshesFor(merge(placed, 1, true), true), [placed]);
  useEffect(() => {
    const r = root.current;
    if (!r) return;
    r.add(far);
    return () => disposeGroup(far);
  }, [far]);

  // Near chunks: detailed geometry, built lazily (see stepNear).
  const lod = useRef<NearState>({ near: new Map(), pending: [], timer: 0 });
  useEffect(() => {
    const st = lod.current;
    // Stage changes: drop detailed chunks (they're rebuilt on demand).
    resetNear(st);
    return () => resetNear(st);
  }, [placed]);
  useFrame((_, dt) => {
    if (root.current) stepNear(lod.current, root.current, camera.position, placed, chunkOf.centres, high ? 150 : 85, dt);
  });

  return (
    <group ref={root} name="CaivanHomes">
      <GardenShrubs placed={placed} />
    </group>
  );
}

/** A shrub: a small cloud of leaf cards with normals pointing out from its centre (so it shades like a bush, not a ball). */
function shrubGeometry() {
  let seed = 9;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cards: THREE.BufferGeometry[] = [];
  const centre = new THREE.Vector3(0, 0.5, 0);
  for (let i = 0; i < 18; i++) {
    const card = new THREE.PlaneGeometry(0.75, 0.75);
    const u = r() * 2 - 1, a = r() * Math.PI * 2, rr = Math.cbrt(r()) * 0.55;
    const p = new THREE.Vector3(Math.sqrt(1 - u * u) * Math.cos(a) * rr * 1.2, Math.abs(u) * rr * 0.8, Math.sqrt(1 - u * u) * Math.sin(a) * rr * 1.2).add(centre);
    card.lookAt(new THREE.Vector3(r() - 0.5, r() - 0.3, r() - 0.5));
    card.translate(p.x, p.y, p.z);
    const pos = card.getAttribute("position"), nor = card.getAttribute("normal");
    for (let k = 0; k < pos.count; k++) {
      const v = new THREE.Vector3(pos.getX(k), pos.getY(k), pos.getZ(k)).sub(centre).normalize();
      nor.setXYZ(k, v.x, v.y * 0.8 + 0.25, v.z);
    }
    cards.push(card);
  }
  return mergeGeometries(cards, false)!;
}

const SHRUB_TINTS = ["#4d7a30", "#3c6a2a", "#5f8a35", "#6e3a35", "#879f3a", "#2f5a2c"];

/** Foundation plantings in every finished home's front beds (one instanced mesh). */
function GardenShrubs({ placed }: { placed: Placed[] }) {
  const geometry = useMemo(() => shrubGeometry(), []);
  const material = useMemo(() => leafMaterial("broadleaf", WIND), []);
  const mesh = useMemo(() => {
    const spots: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const o = new THREE.Object3D();
    let k = 0;
    for (const it of placed) {
      if (it.state !== "complete" || it.plan.kind !== "single") continue;
      for (const [x, z, s] of gardenSpots(it.plan.design, it.plan.fit, k++)) {
        o.position.set(x, 0.05, z);
        o.rotation.set(0, (k * 2.39996) % (Math.PI * 2), 0);
        o.scale.setScalar(s);
        o.updateMatrix();
        spots.push({ m: new THREE.Matrix4().multiplyMatrices(it.plan.matrix, o.matrix), c: new THREE.Color(SHRUB_TINTS[(k * 7 + spots.length) % SHRUB_TINTS.length]) });
      }
    }
    const im = new THREE.InstancedMesh(geometry, material, Math.max(1, spots.length));
    spots.forEach((sp, i) => {
      im.setMatrixAt(i, sp.m);
      im.setColorAt(i, sp.c);
    });
    im.count = spots.length;
    im.castShadow = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    im.name = "garden-shrubs";
    return im;
  }, [placed, geometry, material]);
  useEffect(() => () => mesh.dispose(), [mesh]);
  return <primitive object={mesh} />;
}

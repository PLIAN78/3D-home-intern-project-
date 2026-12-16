import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { groundPavers, mat } from "../render/materials";
import { atlasCell } from "./natureGeometry";
import { leafMaterial, WIND } from "./Vegetation";
import { BIRCH_CLUMPS, BOLLARDS, CAMPUS_LAMPS, LIBRARY_FORECOURT, PATIO_SETS, PAVED, WAYFINDERS, type WayLine, type Wayfinder } from "./campusPlazaData";
import type { Point } from "./v6";

/**
 * The campus's outdoor furniture (campusPlazaData.ts): paved plazas, patio sets
 * of white Muskoka chairs under yellow umbrellas, black wayfinding signs with
 * gold lettering, round-headed lamp posts, bollards and clumps of birch.
 * Everything that repeats is instanced.
 */

const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  g.rotateX(rx);
  g.rotateY(ry);
  g.translate(x, y, z);
  return g;
};

/** A Muskoka chair facing +z: slatted seat sloping back, a tall fanned back, broad flat arms. */
function chairGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  // Seat: five slats from front (z 0.25) to back (z −0.25), dropping toward the back.
  for (let i = 0; i < 5; i++) {
    const z = 0.22 - i * 0.11;
    parts.push(box(0.56, 0.025, 0.09, 0, 0.4 - (0.22 - z) * 0.2, z, 0.2));
  }
  // Back: seven slats fanning out, leaning back.
  for (let i = 0; i < 7; i++) {
    const t = (i - 3) / 3;
    const g = new THREE.BoxGeometry(0.075, 0.82, 0.022);
    g.translate(0, 0.41, 0);
    g.rotateZ(-t * 0.16);
    g.rotateX(-0.42);
    g.translate(t * 0.2, 0.32, -0.3);
    parts.push(g);
  }
  parts.push(box(0.6, 0.05, 0.03, 0, 0.62, -0.47, -0.42), box(0.5, 0.05, 0.03, 0, 0.36, -0.34, -0.42));
  // Arms, front legs, and the side rails down to the back feet.
  for (const s of [-1, 1]) {
    parts.push(box(0.14, 0.025, 0.72, s * 0.37, 0.64, 0.02));
    parts.push(box(0.06, 0.63, 0.06, s * 0.33, 0.315, 0.27));
    parts.push(box(0.04, 0.09, 0.72, s * 0.3, 0.33, -0.08, 0.24));
    parts.push(box(0.05, 0.36, 0.05, s * 0.3, 0.18, -0.4));
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()), false)!;
  g.computeVertexNormals();
  parts.forEach((p) => p.dispose());
  return g;
}

/** Table, pole and an eight-panel umbrella, all centred on the origin. */
function umbrellaGeometry() {
  const canopy = new THREE.ConeGeometry(1.65, 0.55, 8, 1, true);
  canopy.translate(0, 2.42, 0);
  const valance = new THREE.CylinderGeometry(1.65, 1.65, 0.13, 8, 1, true);
  valance.translate(0, 2.09, 0);
  const finial = new THREE.SphereGeometry(0.06, 8, 6);
  finial.translate(0, 2.72, 0);
  return { canopy: mergeGeometries([canopy, valance], false)!, finial };
}
function tableGeometry() {
  const top = new THREE.CylinderGeometry(0.42, 0.42, 0.035, 20);
  top.translate(0, 0.46, 0);
  const stem = new THREE.CylinderGeometry(0.028, 0.028, 2.7, 8);
  stem.translate(0, 1.35, 0);
  const foot = new THREE.CylinderGeometry(0.26, 0.3, 0.05, 16);
  foot.translate(0, 0.025, 0);
  return mergeGeometries([top, stem, foot], false)!;
}

/** Writes the matrices of an instanced mesh from a list of (position, turn). */
function useInstances(ref: React.RefObject<THREE.InstancedMesh | null>, items: { p: Point; y?: number; turn?: number; scale?: number }[]) {
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    items.forEach((it, i) => {
      o.position.set(it.p[0], it.y ?? 0, it.p[1]);
      o.rotation.set(0, it.turn ?? 0, 0);
      o.scale.setScalar(it.scale ?? 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [ref, items]);
}

function PatioSets() {
  const geo = useMemo(() => ({ chair: chairGeometry(), table: tableGeometry(), ...umbrellaGeometry() }), []);
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
  // Four chairs round each table, turned to face it.
  const chairs = useMemo(
    () =>
      PATIO_SETS.flatMap((s) =>
        [0, 1, 2, 3].map((k) => {
          const a = s.turn + Math.PI / 4 + (k * Math.PI) / 2 + (k % 2 ? 0.2 : -0.15);
          const p: Point = [s.at[0] + Math.cos(a) * 1.35, s.at[1] + Math.sin(a) * 1.35];
          // Local +z toward the table: a rotation about y of atan2(dx, dz).
          return { p, turn: Math.atan2(s.at[0] - p[0], s.at[1] - p[1]) };
        }),
      ),
    [],
  );
  const sets = useMemo(() => PATIO_SETS.map((s) => ({ p: s.at, turn: s.turn })), []);
  const chairRef = useRef<THREE.InstancedMesh>(null), tableRef = useRef<THREE.InstancedMesh>(null), canopyRef = useRef<THREE.InstancedMesh>(null), finialRef = useRef<THREE.InstancedMesh>(null);
  useInstances(chairRef, chairs);
  useInstances(tableRef, sets);
  useInstances(canopyRef, sets);
  useInstances(finialRef, sets);
  const canopyMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#f0b92c", roughness: 0.85, side: THREE.DoubleSide }), []);
  return (
    <group name="Patio sets">
      <instancedMesh ref={chairRef} args={[geo.chair, mat("#f1eee6", { rough: 0.55 }), chairs.length]} castShadow receiveShadow />
      <instancedMesh ref={tableRef} args={[geo.table, mat("#2b2f33", { rough: 0.45, metal: 0.5 }), sets.length]} castShadow />
      <instancedMesh ref={canopyRef} args={[geo.canopy, canopyMat, sets.length]} castShadow receiveShadow />
      <instancedMesh ref={finialRef} args={[geo.finial, mat("#2b2f33", { rough: 0.45, metal: 0.5 }), sets.length]} />
    </group>
  );
}

/** Round-headed lamp posts: a slim black pole and a flat disc head that glows underneath. */
function Lamps() {
  const geo = useMemo(() => {
    const pole = new THREE.CylinderGeometry(0.055, 0.075, 4.3, 10);
    pole.translate(0, 2.15, 0);
    const base = new THREE.CylinderGeometry(0.16, 0.18, 0.5, 12);
    base.translate(0, 0.25, 0);
    const head = new THREE.CylinderGeometry(0.42, 0.36, 0.14, 24);
    head.translate(0, 4.38, 0);
    const lens = new THREE.CircleGeometry(0.33, 24);
    lens.rotateX(Math.PI / 2);
    lens.translate(0, 4.305, 0);
    return { body: mergeGeometries([pole, base, head], false)!, lens };
  }, []);
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
  const items = useMemo(() => CAMPUS_LAMPS.map((p) => ({ p })), []);
  const body = useRef<THREE.InstancedMesh>(null), lens = useRef<THREE.InstancedMesh>(null);
  useInstances(body, items);
  useInstances(lens, items);
  return (
    <group name="Campus lamps">
      <instancedMesh ref={body} args={[geo.body, mat("#1d2124", { rough: 0.5, metal: 0.4 }), items.length]} castShadow />
      <instancedMesh ref={lens} args={[geo.lens, mat("#fff4dc", { emissive: "#ffe9bf", emissiveIntensity: 1.4 }), items.length]} />
    </group>
  );
}

/** Black bollards with a pale reflective band. */
function Bollards() {
  const geo = useMemo(() => {
    const post = new THREE.CylinderGeometry(0.1, 0.1, 0.92, 12);
    post.translate(0, 0.46, 0);
    const cap = new THREE.SphereGeometry(0.1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.translate(0, 0.92, 0);
    const band = new THREE.CylinderGeometry(0.103, 0.103, 0.06, 12, 1, true);
    band.translate(0, 0.78, 0);
    return { post: mergeGeometries([post, cap], false)!, band };
  }, []);
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
  const items = useMemo(() => BOLLARDS.map((p) => ({ p })), []);
  const post = useRef<THREE.InstancedMesh>(null), band = useRef<THREE.InstancedMesh>(null);
  useInstances(post, items);
  useInstances(band, items);
  return (
    <group name="Bollards">
      <instancedMesh ref={post} args={[geo.post, mat("#1d2124", { rough: 0.5, metal: 0.3 }), items.length]} castShadow />
      <instancedMesh ref={band} args={[geo.band, mat("#d6d9d8", { rough: 0.3 }), items.length]} />
    </group>
  );
}

// ── Birch ───────────────────────────────────────────────────────────────

function rand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** White birch bark with dark horizontal lenticels and a few black scars. */
let birchTex: THREE.CanvasTexture | null = null;
function birchBark() {
  if (!birchTex) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 512;
    const x = c.getContext("2d")!;
    x.fillStyle = "#e9e6dc";
    x.fillRect(0, 0, 128, 512);
    const r = rand(5);
    for (let i = 0; i < 140; i++) {
      x.fillStyle = r() < 0.15 ? "rgba(20,20,20,0.85)" : `rgba(${60 + r() * 40},${55 + r() * 35},${50 + r() * 30},${0.35 + r() * 0.4})`;
      const w = 6 + r() * 34, h = 1.5 + r() * (r() < 0.15 ? 9 : 3);
      x.fillRect(r() * 128 - w / 2, r() * 512, w, h);
    }
    birchTex = new THREE.CanvasTexture(c);
    birchTex.colorSpace = THREE.SRGBColorSpace;
    birchTex.wrapS = birchTex.wrapT = THREE.RepeatWrapping;
  }
  return birchTex;
}

/** A birch stem (8 m, slender) and its airy crown of leaf cards, at unit scale. */
function birchGeometry() {
  const trunk = new THREE.CylinderGeometry(0.05, 0.11, 8, 8, 6);
  trunk.translate(0, 4, 0);
  const uv = trunk.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 4);
  const r = rand(91);
  const cards: THREE.BufferGeometry[] = [];
  const centre = new THREE.Vector3(0, 6.1, 0);
  for (let i = 0; i < 70; i++) {
    const card = new THREE.PlaneGeometry(1, 1);
    const u = r() * 2 - 1, a = r() * Math.PI * 2, rr = Math.cbrt(r()) * 1.35;
    const p = new THREE.Vector3(Math.sqrt(1 - u * u) * Math.cos(a) * rr, u * rr * 1.7, Math.sqrt(1 - u * u) * Math.sin(a) * rr).add(centre);
    atlasCell(card, Math.floor(r() * 4));
    const size = 0.9 + r() * 0.6;
    card.scale(size, size, size);
    card.lookAt(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5));
    card.translate(p.x, p.y, p.z);
    const pos = card.getAttribute("position"), nor = card.getAttribute("normal");
    for (let k = 0; k < pos.count; k++) {
      const v = new THREE.Vector3(pos.getX(k), pos.getY(k), pos.getZ(k)).sub(centre).normalize();
      nor.setXYZ(k, v.x, v.y * 0.8 + 0.2, v.z);
    }
    cards.push(card);
  }
  return { trunk, crown: mergeGeometries(cards, false)! };
}

function Birches() {
  const geo = useMemo(() => birchGeometry(), []);
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
  const leaf = useMemo(() => leafMaterial("broadleaf", WIND), []);
  const barkMat = useMemo(() => new THREE.MeshStandardMaterial({ map: birchBark(), roughness: 0.85 }), []);
  // Each clump's stems lean a little out from its centre.
  const stems = useMemo(() => {
    const out: THREE.Matrix4[] = [];
    const o = new THREE.Object3D();
    for (const c of BIRCH_CLUMPS) {
      const r = rand(c.seed);
      for (let k = 0; k < c.stems; k++) {
        const a = (k / c.stems) * Math.PI * 2 + r();
        o.position.set(c.at[0] + Math.cos(a) * 0.45, 0, c.at[1] + Math.sin(a) * 0.45);
        o.rotation.set(0, 0, 0);
        o.rotateY(-a);
        o.rotateZ(-(0.06 + r() * 0.07));
        o.scale.setScalar(0.85 + r() * 0.3);
        o.updateMatrix();
        out.push(o.matrix.clone());
      }
    }
    return out;
  }, []);
  const trunk = useRef<THREE.InstancedMesh>(null), crown = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const color = new THREE.Color();
    stems.forEach((m, i) => {
      trunk.current?.setMatrixAt(i, m);
      crown.current?.setMatrixAt(i, m);
      crown.current?.setColorAt(i, color.set(["#f3f6d2", "#eaf2c4", "#f8f4d0"][i % 3]));
    });
    for (const m of [trunk.current, crown.current]) {
      if (!m) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
    // Recompile the leaves with per-instance colours.
    if (crown.current) (crown.current.material as THREE.Material).needsUpdate = true;
  }, [stems]);
  return (
    <group name="Birches">
      <instancedMesh ref={trunk} args={[geo.trunk, barkMat, stems.length]} castShadow receiveShadow />
      <instancedMesh ref={crown} args={[geo.crown, leaf, stems.length]} castShadow receiveShadow />
    </group>
  );
}

// ── Wayfinding signs ────────────────────────────────────────────────────

const GOLD = "#e3b23c";
/** The face of a sign: heading and building codes in gold, then one line per destination with its arrow. */
function signTexture(w: Wayfinder, lines: WayLine[]) {
  const W = 384, H = 960, c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;
  const font = (weight: number, px: number) => `${weight} ${px}px "Inter", "Helvetica Neue", system-ui, Arial, sans-serif`;
  x.fillStyle = "#15191c";
  x.fillRect(0, 0, W, H);
  x.fillStyle = GOLD;
  x.fillRect(0, 0, W, 10);
  x.font = font(700, 30);
  x.fillText(w.heading.split("").join(String.fromCharCode(8202)), 30, 74);
  x.font = font(800, 74);
  x.fillText(w.codes, 28, 168, W - 56);
  x.fillStyle = "rgba(255,255,255,0.18)";
  x.fillRect(30, 204, W - 60, 2);
  lines.forEach((l, i) => {
    const y = 270 + i * 150;
    x.fillStyle = "#f2efe6";
    x.font = font(700, 54);
    x.fillText(l.arrow, 28, y + 6);
    x.fillStyle = GOLD;
    x.font = font(800, 40);
    x.fillText(l.code, 96, y);
    x.fillStyle = "#d7d4cb";
    x.font = font(500, 27);
    // Wrap the name onto two lines if it's long.
    const words = l.name.split(" "), rows: string[] = [""];
    for (const word of words) {
      const next = rows[rows.length - 1] ? rows[rows.length - 1] + " " + word : word;
      if (x.measureText(next).width > W - 126 && rows[rows.length - 1]) rows.push(word);
      else rows[rows.length - 1] = next;
    }
    rows.slice(0, 2).forEach((row, k) => x.fillText(row, 96, y + 38 + k * 32));
  });
  x.fillStyle = "rgba(255,255,255,0.4)";
  x.font = font(600, 22);
  x.fillText("UNIVERSITY OF VATALOO", 30, H - 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function Sign({ w }: { w: Wayfinder }) {
  const faces = useMemo(() => [signTexture(w, w.front), signTexture(w, w.back)].map((map) => new THREE.MeshStandardMaterial({ map, roughness: 0.55 })), [w]);
  useEffect(() => () => faces.forEach((m) => (m.map?.dispose(), m.dispose())), [faces]);
  // Local +z is the front face's normal.
  const turn = Math.atan2(w.facing[0], w.facing[1]);
  return (
    <group position={[w.at[0], 0, w.at[1]]} rotation={[0, turn, 0]} name={"Wayfinding " + w.codes}>
      <mesh position={[0, 0.06, 0]} material={mat("#9fa29f")} receiveShadow>
        <boxGeometry args={[1.25, 0.12, 0.5]} />
      </mesh>
      <mesh position={[0, 1.3, 0]} material={mat("#15191c", { rough: 0.5, metal: 0.3 })} castShadow>
        <boxGeometry args={[1.02, 2.4, 0.16]} />
      </mesh>
      <mesh position={[0, 1.3, 0.081]} material={faces[0]}>
        <planeGeometry args={[0.96, 2.4]} />
      </mesh>
      <mesh position={[0, 1.3, -0.081]} rotation={[0, Math.PI, 0]} material={faces[1]}>
        <planeGeometry args={[0.96, 2.4]} />
      </mesh>
    </group>
  );
}

// ── Pavers ──────────────────────────────────────────────────────────────

function Paving({ poly, y }: { poly: Point[]; y: number }) {
  const g = useMemo(() => {
    const s = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ShapeGeometry(s);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, y, 0);
    return geo;
  }, [poly, y]);
  useEffect(() => () => g.dispose(), [g]);
  return <mesh geometry={g} material={groundPavers()} receiveShadow />;
}

export function CampusPlazas() {
  return (
    <group name="Campus plazas">
      {PAVED.map((poly) => (
        <Paving key={poly === LIBRARY_FORECOURT ? "library" : "plaza"} poly={poly} y={poly === LIBRARY_FORECOURT ? 0.095 : 0.09} />
      ))}
      <PatioSets />
      <Lamps />
      <Bollards />
      <Birches />
      {WAYFINDERS.map((w) => (
        <Sign key={w.codes} w={w} />
      ))}
    </group>
  );
}

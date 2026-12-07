import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Geometry and maps for the natural world, with no rendering dependencies (so
 * the tests can check them): leaf-card atlas cells, shrubs, boulders, a noise
 * for shaping them, and the woods density map for the forest floor.
 */

/**
 * Leaf cards show one cell of a 2×2 atlas of real foliage, baked from Poly
 * Haven's scanned trees (scripts/assets/bake-foliage.mjs): leafy twigs for
 * broadleaf crowns, needle sprays for conifers. KTX2 textures aren't flipped,
 * so v runs down the image.
 */
export function atlasCell(card: THREE.BufferGeometry, cell: number) {
  const uv = card.getAttribute("uv");
  const col = cell % 2, row = Math.floor(cell / 2);
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) + col) * 0.5, (1 - uv.getY(k) + row) * 0.5);
  uv.needsUpdate = true;
}

/** A rounded shrub of scanned leaf cards, about 1.3 m across and 1 m high at scale 1. */
export function shrubGeometry() {
  let seed = 9;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cards: THREE.BufferGeometry[] = [];
  const centre = new THREE.Vector3(0, 0.5, 0);
  for (let i = 0; i < 18; i++) {
    const card = new THREE.PlaneGeometry(0.75, 0.75);
    atlasCell(card, Math.floor(r() * 4));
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

/** Smooth 3D value noise for shaping rocks and far woods (deterministic, 0–1). */
export function noise3(x: number, y: number, z: number) {
  const h = (i: number, j: number, k: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
    l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}

/**
 * A glacial boulder about 2 m across at scale 1: a sphere pushed out of round
 * by layered noise, with a few flat fractured faces and a settled base.
 * Detail 3 is 1,280 triangles, detail 2 is 320 (Fast graphics).
 */
export function boulderGeometry(detail = 3) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.getAttribute("position");
  const v = new THREE.Vector3();
  const cuts = [new THREE.Vector3(0.8, 0.3, 0.2), new THREE.Vector3(-0.4, 0.5, 0.8), new THREE.Vector3(-0.6, 0.2, -0.7)].map((c) => c.normalize());
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let r = 1 + (noise3(v.x * 1.6 + 3, v.y * 1.6, v.z * 1.6) - 0.5) * 0.5 + (noise3(v.x * 4 + 9, v.y * 4, v.z * 4) - 0.5) * 0.16 + (noise3(v.x * 11, v.y * 11 + 5, v.z * 11) - 0.5) * 0.05;
    // Fractured faces: clip against a few planes.
    for (const c of cuts) {
      const d = v.dot(c);
      if (d * r > 0.78) r = 0.78 / d;
    }
    v.multiplyScalar(r);
    if (v.y < -0.35) v.y = -0.35 - (v.y + 0.35) * 0.15;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute("uv");
  const merged = mergeVertices(g);
  merged.computeVertexNormals();
  return merged;
}

/**
 * A soft top-down map of the woods (1 under a closed canopy, 0 in the open)
 * from the wild trees, for the forest floor in the hills' ground shader.
 */
export function woodsDensity(trees: { position: [number, number]; scale: number }[], half: number, res: number) {
  const acc = new Float32Array(res * res);
  const px = (2 * half) / res;
  for (const t of trees) {
    const sigma = 5.5 * t.scale, reach = Math.ceil((sigma * 2.2) / px);
    const cx = (t.position[0] + half) / px, cz = (t.position[1] + half) / px;
    for (let j = Math.floor(cz) - reach; j <= Math.ceil(cz) + reach; j++) {
      if (j < 0 || j >= res) continue;
      for (let i = Math.floor(cx) - reach; i <= Math.ceil(cx) + reach; i++) {
        if (i < 0 || i >= res) continue;
        const d2 = ((i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2) * px * px;
        acc[j * res + i] += Math.exp(-d2 / (2 * sigma * sigma)) * 0.75;
      }
    }
  }
  const out = new Uint8Array(res * res * 4);
  for (let k = 0; k < acc.length; k++) {
    const v = Math.round(Math.min(1, acc[k]) * 255);
    out[k * 4] = out[k * 4 + 1] = out[k * 4 + 2] = v;
    out[k * 4 + 3] = 255;
  }
  return out;
}

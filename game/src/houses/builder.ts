import * as THREE from "three";

/**
 * Geometry toolkit for the Caivan houses: everything is emitted into per-material
 * buckets (positions, normals, uvs in metres, and a linear colour per vertex)
 * so a whole street merges into one mesh per material.
 *
 * Plan space, as Home Studio's placeholders use it: x across the lot (+x is the
 * right-hand side seen from the street), y up, z from the back wall (0) toward
 * the street (the front is at larger z).
 */

export type MatKey =
  | "brick-red"
  | "brick-dark"
  | "brick-buff"
  | "stone-light"
  | "stone-dark"
  | "siding-lap"
  | "siding-vertical"
  | "roof"
  | "paint"
  | "glass"
  | "concrete"
  | "wrap";

export const MAT_KEYS: MatKey[] = ["brick-red", "brick-dark", "brick-buff", "stone-light", "stone-dark", "siding-lap", "siding-vertical", "roof", "paint", "glass", "concrete", "wrap"];

type V3 = [number, number, number];
export type Lin = [number, number, number];

const linCache = new Map<string, Lin>();
/** sRGB hex → linear RGB (what vertex colours multiply in). */
export function lin(hex: string): Lin {
  let c = linCache.get(hex);
  if (!c) {
    const col = new THREE.Color(hex); // three converts sRGB hex to its linear working space
    c = [col.r, col.g, col.b];
    linCache.set(hex, c);
  }
  return c;
}
export const WHITE: Lin = [1, 1, 1];

interface Bucket {
  p: number[];
  n: number[];
  uv: number[];
  c: number[];
}

/** A face of a wall: origin, `u` running left→right as seen from outside, `v` up, `n` out. */
export interface Face {
  o: V3;
  u: V3;
  v: V3;
  n: V3;
}

export const face = (o: V3, u: V3, n: V3): Face => ({ o, u, v: [0, 1, 0], n });
const at = (f: Face, s: number, t: number, d: number): V3 => [f.o[0] + f.u[0] * s + f.v[0] * t + f.n[0] * d, f.o[1] + f.u[1] * s + f.v[1] * t + f.n[1] * d, f.o[2] + f.u[2] * s + f.v[2] * t + f.n[2] * d];

export interface Hole {
  s0: number;
  s1: number;
  t0: number;
  t1: number;
}

export class Acc {
  readonly parts = new Map<MatKey, Bucket>();
  /** Material substitutions (houses being built show house wrap instead of cladding). */
  remap: Partial<Record<MatKey, MatKey>> = {};

  private bucket(m: MatKey) {
    const k = this.remap[m] ?? m;
    let b = this.parts.get(k);
    if (!b) this.parts.set(k, (b = { p: [], n: [], uv: [], c: [] }));
    return b;
  }

  tri(m: MatKey, a: V3, b: V3, c: V3, ua: [number, number], ub: [number, number], uc: [number, number], col: Lin, nrm?: V3) {
    const bk = this.bucket(m);
    let n = nrm;
    if (!n) {
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const x = e1[1] * e2[2] - e1[2] * e2[1], y = e1[2] * e2[0] - e1[0] * e2[2], z = e1[0] * e2[1] - e1[1] * e2[0];
      const l = Math.hypot(x, y, z) || 1;
      n = [x / l, y / l, z / l];
    }
    bk.p.push(...a, ...b, ...c);
    bk.n.push(...n, ...n, ...n);
    bk.uv.push(...ua, ...ub, ...uc);
    bk.c.push(...col, ...col, ...col);
  }

  /** A triangle wound to face `out` (whatever order its corners come in). */
  triOut(m: MatKey, a: V3, b: V3, c: V3, ua: [number, number], ub: [number, number], uc: [number, number], col: Lin, out: V3) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const x = e1[1] * e2[2] - e1[2] * e2[1], y = e1[2] * e2[0] - e1[0] * e2[2], z = e1[0] * e2[1] - e1[1] * e2[0];
    if (x * out[0] + y * out[1] + z * out[2] < 0) this.tri(m, a, c, b, ua, uc, ub, col);
    else this.tri(m, a, b, c, ua, ub, uc, col);
  }

  /** A quad wound to face `out`. */
  quadOut(m: MatKey, a: V3, b: V3, c: V3, d: V3, uv: [number, number][], col: Lin, out: V3) {
    this.triOut(m, a, b, c, uv[0], uv[1], uv[2], col, out);
    this.triOut(m, a, c, d, uv[0], uv[2], uv[3], col, out);
  }

  /** a, b, c, d counter-clockwise as seen from the side the quad faces. */
  quad(m: MatKey, a: V3, b: V3, c: V3, d: V3, uv: [number, number][], col: Lin, nrm?: V3) {
    this.tri(m, a, b, c, uv[0], uv[1], uv[2], col, nrm);
    this.tri(m, a, c, d, uv[0], uv[2], uv[3], col, nrm);
  }

  /** A rectangle on a face (s along, t up, at depth d), uvs in metres from the face origin. */
  rect(m: MatKey, f: Face, s0: number, s1: number, t0: number, t1: number, d: number, col: Lin, uvOff: [number, number] = [0, 0]) {
    if (s1 - s0 < 1e-4 || t1 - t0 < 1e-4) return;
    const u = (s: number, t: number): [number, number] => [s + uvOff[0], t + uvOff[1]];
    this.quad(m, at(f, s0, t0, d), at(f, s1, t0, d), at(f, s1, t1, d), at(f, s0, t1, d), [u(s0, t0), u(s1, t0), u(s1, t1), u(s0, t1)], col, f.n);
  }

  /** A wall rectangle with rectangular openings cut out (grid decomposition). */
  wall(m: MatKey, f: Face, s0: number, s1: number, t0: number, t1: number, holes: Hole[], col: Lin, d = 0) {
    const hs = holes.filter((h) => h.s1 > s0 && h.s0 < s1 && h.t1 > t0 && h.t0 < t1);
    if (!hs.length) return this.rect(m, f, s0, s1, t0, t1, d, col);
    const ss = [...new Set([s0, s1, ...hs.flatMap((h) => [h.s0, h.s1])].map((v) => Math.min(s1, Math.max(s0, v))))].sort((a, b) => a - b);
    const ts = [...new Set([t0, t1, ...hs.flatMap((h) => [h.t0, h.t1])].map((v) => Math.min(t1, Math.max(t0, v))))].sort((a, b) => a - b);
    for (let i = 0; i < ss.length - 1; i++)
      for (let j = 0; j < ts.length - 1; j++) {
        const cs = (ss[i] + ss[i + 1]) / 2, ct = (ts[j] + ts[j + 1]) / 2;
        if (hs.some((h) => cs > h.s0 && cs < h.s1 && ct > h.t0 && ct < h.t1)) continue;
        this.rect(m, f, ss[i], ss[i + 1], ts[j], ts[j + 1], d, col);
      }
  }

  /** A box in a face's frame: s0..s1 along, t0..t1 up, d0..d1 out from the face. */
  fbox(m: MatKey, f: Face, s0: number, s1: number, t0: number, t1: number, d0: number, d1: number, col: Lin, skip: { back?: boolean; bottom?: boolean; top?: boolean } = {}) {
    const P = (s: number, t: number, d: number) => at(f, s, t, d);
    const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
    // front (facing n)
    this.quad(m, P(s0, t0, d1), P(s1, t0, d1), P(s1, t1, d1), P(s0, t1, d1), [[s0, t0], [s1, t0], [s1, t1], [s0, t1]], col, f.n);
    if (!skip.back) this.quad(m, P(s1, t0, d0), P(s0, t0, d0), P(s0, t1, d0), P(s1, t1, d0), [[s1, t0], [s0, t0], [s0, t1], [s1, t1]], col, neg(f.n));
    // sides (facing −u and +u)
    this.quad(m, P(s0, t0, d0), P(s0, t0, d1), P(s0, t1, d1), P(s0, t1, d0), [[d0, t0], [d1, t0], [d1, t1], [d0, t1]], col, neg(f.u));
    this.quad(m, P(s1, t0, d1), P(s1, t0, d0), P(s1, t1, d0), P(s1, t1, d1), [[d1, t0], [d0, t0], [d0, t1], [d1, t1]], col, f.u);
    if (!skip.top) this.quad(m, P(s0, t1, d1), P(s1, t1, d1), P(s1, t1, d0), P(s0, t1, d0), [[s0, d1], [s1, d1], [s1, d0], [s0, d0]], col, f.v);
    if (!skip.bottom) this.quad(m, P(s0, t0, d0), P(s1, t0, d0), P(s1, t0, d1), P(s0, t0, d1), [[s0, d0], [s1, d0], [s1, d1], [s0, d1]], col, neg(f.v));
  }

  /** Axis-aligned box in plan space (uvs in metres per face). */
  box(m: MatKey, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: Lin, skip: { bottom?: boolean; top?: boolean } = {}) {
    // Built as a box on the front face frame (u = +x, n = +z) from z0 to z1.
    this.fbox(m, face([0, 0, 0], [1, 0, 0], [0, 0, 1]), x0, x1, y0, y1, z0, z1, col, skip);
  }

  /** A flat polygon facing up (convex, counter-clockwise from above in x/−z). */
  floor(m: MatKey, pts: [number, number][], y: number, col: Lin) {
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[0], b = pts[i], c = pts[i + 1];
      this.triOut(m, [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [a[0], a[1]], [b[0], b[1]], [c[0], c[1]], col, [0, 1, 0]);
    }
  }

  /** A sloped roof plane as a polygon (3 or 4 points), uvs: u along `eaveDir`, v up the slope. */
  roofPlane(m: MatKey, pts: V3[], eaveDir: V3, col: Lin) {
    const o = pts[0];
    // Up-slope direction: perpendicular to the eave, in the plane.
    const e1: V3 = [pts[1][0] - o[0], pts[1][1] - o[1], pts[1][2] - o[2]];
    const e2: V3 = [pts[pts.length - 1][0] - o[0], pts[pts.length - 1][1] - o[1], pts[pts.length - 1][2] - o[2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const up: V3 = [ny * eaveDir[2] - nz * eaveDir[1], nz * eaveDir[0] - nx * eaveDir[2], nx * eaveDir[1] - ny * eaveDir[0]];
    const uv = (p: V3): [number, number] => {
      const d: V3 = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
      return [d[0] * eaveDir[0] + d[1] * eaveDir[1] + d[2] * eaveDir[2], Math.abs(d[0] * up[0] + d[1] * up[1] + d[2] * up[2])];
    };
    for (let i = 1; i < pts.length - 1; i++) this.triOut(m, pts[0], pts[i], pts[i + 1], uv(pts[0]), uv(pts[i]), uv(pts[i + 1]), col, [nx, ny, nz]);
  }

  /** A thin board along a 3D segment (rake trim, eavestrough), as a box oriented along the segment. */
  beam(m: MatKey, a: V3, b: V3, side: V3, w: number, h: number, col: Lin) {
    // Cross-section: `side` (unit, horizontal-ish) × up-ish; centred on the segment.
    const dir: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(...dir);
    if (len < 1e-4) return;
    const dn: V3 = [dir[0] / len, dir[1] / len, dir[2] / len];
    // vertical-ish axis perpendicular to dir and side
    let ux = side[1] * dn[2] - side[2] * dn[1], uy = side[2] * dn[0] - side[0] * dn[2], uz = side[0] * dn[1] - side[1] * dn[0];
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    if (uy < 0) {
      ux = -ux;
      uy = -uy;
      uz = -uz;
    }
    const corner = (p: V3, ss: number, tt: number): V3 => [p[0] + side[0] * ss * w + ux * tt * h, p[1] + side[1] * ss * w + uy * tt * h, p[2] + side[2] * ss * w + uz * tt * h];
    const A = (ss: number, tt: number) => corner(a, ss, tt);
    const B = (ss: number, tt: number) => corner(b, ss, tt);
    const uvs: [number, number][] = [[0, 0], [len, 0], [len, h], [0, h]];
    const U: V3 = [ux, uy, uz];
    const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
    this.quadOut(m, A(0.5, -0.5), B(0.5, -0.5), B(0.5, 0.5), A(0.5, 0.5), uvs, col, side);
    this.quadOut(m, B(-0.5, -0.5), A(-0.5, -0.5), A(-0.5, 0.5), B(-0.5, 0.5), uvs, col, neg(side));
    this.quadOut(m, A(-0.5, 0.5), A(0.5, 0.5), B(0.5, 0.5), B(-0.5, 0.5), uvs, col, U);
    this.quadOut(m, A(0.5, -0.5), A(-0.5, -0.5), B(-0.5, -0.5), B(0.5, -0.5), uvs, col, neg(U));
    this.quadOut(m, A(-0.5, -0.5), A(0.5, -0.5), A(0.5, 0.5), A(-0.5, 0.5), uvs, col, neg(dn));
    this.quadOut(m, B(0.5, -0.5), B(-0.5, -0.5), B(-0.5, 0.5), B(0.5, 0.5), uvs, col, dn);
  }

  /** Every bucket as a BufferGeometry, transformed by `m` (plan → world). */
  toGeometries(m?: THREE.Matrix4): Map<MatKey, THREE.BufferGeometry> {
    const out = new Map<MatKey, THREE.BufferGeometry>();
    for (const [k, b] of this.parts) {
      if (!b.p.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(b.p, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(b.n, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
      g.setAttribute("color", new THREE.Float32BufferAttribute(b.c, 3));
      if (m) g.applyMatrix4(m);
      out.set(k, g);
    }
    return out;
  }
}

/** Faces of an axis-aligned body [x0,x1] × [z0,z1] (outside-looking frames). */
export function bodyFaces(x0: number, x1: number, z0: number, z1: number) {
  return {
    front: face([x0, 0, z1], [1, 0, 0], [0, 0, 1]),
    rear: face([x1, 0, z0], [-1, 0, 0], [0, 0, -1]),
    left: face([x0, 0, z0], [0, 0, 1], [-1, 0, 0]),
    right: face([x1, 0, z1], [0, 0, -1], [1, 0, 0]),
  };
}

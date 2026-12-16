import * as THREE from "three";
import type { Point } from "./v6";

/**
 * A street that bends (Ring Road, the riverfront), drawn as one continuous
 * ribbon: mitred asphalt, curbs and sidewalks on both sides, and a dashed
 * centre line. The site builder lays each straight piece of a road
 * separately, which on a bend leaves wedge-shaped gaps at every joint and
 * cuts the curbs and sidewalks into pieces where the pieces overlap.
 *
 * Side streets that end on the ribbon's centre line are junctions: the street
 * stops just short of the ribbon's asphalt, an apron fills the rest, and the
 * curb and sidewalk on that side open across its mouth.
 *
 * Pure geometry (three only).
 */

export interface RibbonDims {
  width: number;
  boulevardWidth: number;
  sidewalkWidth: number;
}
interface SideRoad {
  id: string;
  from: Point;
  to: Point;
  width: number;
  boulevardWidth: number;
  sidewalkWidth: number;
  /** A road drawn by something else (a country road) that stops short: pave all the way from its end. */
  apronAll?: boolean;
}
export interface RibbonJunction<R extends SideRoad = SideRoad> {
  id: string;
  road: R;
  /** Which end of the side street meets the ribbon. */
  end: "from" | "to";
  /** Where the drawn street stops (just clear of the ribbon's asphalt). */
  cut: Point;
  /** Direction along the side street toward the ribbon. */
  dir: Point;
  /** Arc length along the ribbon where it joins, and the range where that side's curb and sidewalk open. */
  s: number;
  gap: [number, number];
  /** Which side of the ribbon it joins from: +1 along the ribbon's left normal (−dz, dx), −1 the other. */
  side: 1 | -1;
}

/** Cumulative arc lengths at each point (closed: one more, back to the start). */
export function arcLengths(points: Point[], closed: boolean) {
  const n = closed ? points.length : points.length - 1, out = [0];
  for (let i = 1; i <= n; i++) {
    const a = points[i - 1], b = points[i % points.length];
    out.push(out[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return out;
}

/** Nearest point on the centre line: arc length, distance, tangent and which side (+1 = left normal). */
export function nearestOnLine(points: Point[], closed: boolean, x: number, z: number, lengths = arcLengths(points, closed)) {
  let best = { s: 0, d: Infinity, t: [1, 0] as Point, side: 1 as 1 | -1 };
  const n = closed ? points.length : points.length - 1;
  for (let i = 0; i < n; i++) {
    const a = points[i], b = points[(i + 1) % points.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (L * L))), px = a[0] + dx * u, pz = a[1] + dz * u, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { s: lengths[i] + u * L, d, t: [dx / L, dz / L], side: (-dz * (x - px) + dx * (z - pz)) / L >= 0 ? 1 : -1 };
  }
  return best;
}

/**
 * The side streets that end on a ribbon's centre line (either end), with where
 * to stop each one and where to open the ribbon's curb. `side` is the side the
 * street comes from: the side its other end is on.
 */
export function ribbonJunctions<R extends SideRoad>(points: Point[], closed: boolean, dims: RibbonDims, roads: R[]): RibbonJunction<R>[] {
  const lengths = arcLengths(points, closed), out: RibbonJunction<R>[] = [];
  for (const r of roads)
    for (const end of ["to", "from"] as const) {
      const p = r[end], q = end === "to" ? r.from : r.to, n = nearestOnLine(points, closed, p[0], p[1], lengths);
      if (n.d > 0.5) continue;
      const L = Math.hypot(p[0] - q[0], p[1] - q[1]), dir: Point = [(p[0] - q[0]) / L, (p[1] - q[1]) / L];
      const sin = Math.max(0.35, Math.abs(dir[0] * n.t[1] - dir[1] * n.t[0])), cos = Math.abs(dir[0] * n.t[0] + dir[1] * n.t[1]);
      // Far enough back that both curbs end clear of the ribbon's asphalt, however it meets it.
      const trim = r.apronAll ? L : Math.min(L - 0.5, (dims.width / 2 + (r.width / 2 + 0.2) * cos) / sin);
      const open = (r.width / 2 + r.boulevardWidth + r.sidewalkWidth + 1) / sin;
      const back = nearestOnLine(points, closed, q[0], q[1], lengths);
      out.push({ id: r.id, road: r, end, cut: [p[0] - dir[0] * trim, p[1] - dir[1] * trim], dir, s: n.s, gap: [n.s - open, n.s + open], side: back.side });
    }
  return out;
}

/** A side street as drawn by the site builder: stopped short of the ribbon it meets. */
export function trimToRibbons<T extends { id: string; from: Point; to: Point }>(r: T, junctions: RibbonJunction[]): T {
  let out = r;
  for (const j of junctions) if (j.id === r.id) out = { ...out, [j.end]: j.cut };
  return out;
}

/**
 * The ribbon's geometry at height `top` (asphalt top; curbs and sidewalks sit
 * on y = 0 like the site builder's). `centre`: dashed yellow centre line.
 */
export function ribbonGeometry(points: Point[], closed: boolean, dims: RibbonDims, junctions: RibbonJunction[], opts: { top?: number; centre?: boolean } = {}) {
  const top = opts.top ?? 0.028, N = points.length, P = points, lengths = arcLengths(points, closed), total = lengths[lengths.length - 1];
  // Cross-section frames: the average direction at each point, with a mitre so widths stay even.
  const frames = P.map((p, i) => {
    const a = P[closed ? (i + N - 1) % N : Math.max(0, i - 1)], b = P[closed ? (i + 1) % N : Math.min(N - 1, i + 1)];
    const pa = i === 0 && !closed ? p : a, pb = i === N - 1 && !closed ? p : b;
    let ux = p[0] - pa[0], uz = p[1] - pa[1], vx = pb[0] - p[0], vz = pb[1] - p[1];
    const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
    if (lu < 1e-6) { ux = vx; uz = vz; } else { ux /= lu; uz /= lu; }
    if (lv < 1e-6) { vx = ux; vz = uz; } else { vx /= lv; vz /= lv; }
    if (lu < 1e-6) { ux = vx; uz = vz; }
    let tx = ux + vx, tz = uz + vz;
    const lt = Math.hypot(tx, tz);
    tx /= lt;
    tz /= lt;
    const m = Math.min(2, 1 / Math.max(0.5, tx * ux + tz * uz));
    return { p, n: [-tz, tx] as Point, m };
  });
  const wrap = (s: number) => (closed ? (((s % total) + total * 1.5) % total) - total / 2 : s);
  const inGap = (s: number, side: number) =>
    junctions.some((j) => j.side === side && (closed ? Math.abs(wrap(s - (j.gap[0] + j.gap[1]) / 2)) : Math.abs(s - (j.gap[0] + j.gap[1]) / 2)) < (j.gap[1] - j.gap[0]) / 2);
  const at = (i: number, off: number, y: number) => {
    const f = frames[i % N];
    return [f.p[0] + f.n[0] * f.m * off, y, f.p[1] + f.n[1] * f.m * off];
  };
  const build = () => ({ pos: [] as number[], uv: [] as number[] });
  type G = ReturnType<typeof build>;
  const quad = (g: G, a: number[], b: number[], c: number[], d: number[], uv: number[][]) => {
    g.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (const k of [0, 1, 2, 0, 2, 3]) g.uv.push(...uv[k]);
  };
  const asphalt = build(), curb = build(), walk = build(), dash = build();
  const segs = closed ? N : N - 1;
  /**
   * A raised strip between two offsets (signed, along the normal): top and both
   * sides, broken where a junction opens it (gapSide). Pieces cut at a gap get
   * an end face, so a curb never shows as a hollow shell.
   */
  const strip = (g: G, o0: number, o1: number, y0: number, y1: number, gapSide: number) => {
    // Sub-divide long pieces so junction gaps can open mid-piece.
    for (let i = 0; i < segs; i++) {
      const s0 = lengths[i], s1 = lengths[i + 1], k = Math.max(1, Math.ceil((s1 - s0) / 2));
      for (let q = 0; q < k; q++) {
        const u0 = q / k, u1 = (q + 1) / k, a0 = s0 + (s1 - s0) * u0, a1 = s0 + (s1 - s0) * u1;
        if (gapSide && inGap((a0 + a1) / 2, gapSide)) continue;
        const A = (o: number, y: number) => lerp3(at(i, o, y), at(i + 1, o, y), u0), B = (o: number, y: number) => lerp3(at(i, o, y), at(i + 1, o, y), u1);
        const w = Math.abs(o1 - o0);
        quad(g, A(o0, y1), A(o1, y1), B(o1, y1), B(o0, y1), [[a0, 0], [a0, w], [a1, w], [a1, 0]]);
        if (y0 < y1) {
          for (const o of [o0, o1]) {
            const u = [[a0, 0], [a0, y1 - y0], [a1, y1 - y0], [a1, 0]];
            if (o === Math.max(o0, o1)) quad(g, A(o, y0), B(o, y0), B(o, y1), A(o, y1), [u[0], u[3], u[2], u[1]]);
            else quad(g, A(o, y0), A(o, y1), B(o, y1), B(o, y0), u);
          }
          // End faces where a gap begins (facing back into it) or ends (facing on into it).
          const lo = Math.min(o0, o1), hi = Math.max(o0, o1), e = [[0, 0], [w, 0], [w, y1 - y0], [0, y1 - y0]];
          if (gapSide && inGap(a0 - 0.5, gapSide)) quad(g, A(lo, y0), A(hi, y0), A(hi, y1), A(lo, y1), e);
          if (gapSide && inGap(a1 + 0.5, gapSide)) quad(g, B(hi, y0), B(lo, y0), B(lo, y1), B(hi, y1), e);
        }
      }
    }
  };
  const { width: W, boulevardWidth: BL, sidewalkWidth: SW } = dims, h = W / 2;
  strip(asphalt, -h, h, top, top, 0);
  for (const side of [1, -1]) {
    strip(curb, side * h, side * (h + 0.18), 0, 0.14, side);
    strip(walk, side * (h + BL), side * (h + BL + SW), 0, 0.08, side);
  }
  // Aprons: asphalt from where each side street stops to the ribbon's centre line.
  for (const j of junctions) {
    const r = j.road, [dx, dz] = j.dir, nx = (-dz * r.width) / 2, nz = (dx * r.width) / 2, y = top - 0.004, p = r[j.end];
    quad(asphalt, [j.cut[0] - nx, y, j.cut[1] - nz], [j.cut[0] + nx, y, j.cut[1] + nz], [p[0] + nx, y, p[1] + nz], [p[0] - nx, y, p[1] - nz], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  // Dashed yellow centre line, broken across the junctions.
  if (opts.centre ?? true)
    for (let s = 3; s < total - 3; s += 9) {
      if (junctions.some((j) => Math.abs(wrap(s + 1.5 - j.s)) < (j.road.width / 2 + 2.5) / 0.6)) continue;
      let i = 0;
      while (lengths[i + 1] < s) i++;
      const a = P[i], b = P[(i + 1) % N], L = lengths[i + 1] - lengths[i], u = (s - lengths[i]) / L, tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L, x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u, y = top + 0.006;
      const len = Math.min(3, lengths[i + 1] - s);
      if (len < 0.5) continue;
      quad(dash, [x - tz * 0.07, y, z + tx * 0.07], [x + tz * 0.07, y, z - tx * 0.07], [x + tx * len + tz * 0.07, y, z + tz * len - tx * 0.07], [x + tx * len - tz * 0.07, y, z + tz * len + tx * 0.07], [[0, 0], [0, 1], [1, 1], [1, 0]]);
    }
  const geo = (g: G) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(g.pos, 3));
    out.setAttribute("uv", new THREE.Float32BufferAttribute(g.uv, 2));
    // Flat pieces face up whichever way the line runs (side faces are already wound outward).
    const p = out.getAttribute("position") as THREE.BufferAttribute, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
      A.fromBufferAttribute(p, i);
      B.fromBufferAttribute(p, i + 1);
      C.fromBufferAttribute(p, i + 2);
      n.subVectors(B, A).cross(C.clone().sub(A));
      if (Math.abs(n.y) > Math.hypot(n.x, n.z) && n.y < 0) {
        p.setXYZ(i + 1, C.x, C.y, C.z);
        p.setXYZ(i + 2, B.x, B.y, B.z);
      }
    }
    out.computeVertexNormals();
    return out;
  };
  return { asphalt: geo(asphalt), curb: geo(curb), walk: geo(walk), dash: geo(dash) };
}

const lerp3 = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

import * as THREE from "three";
import type { Point } from "./v6";

/**
 * Where streets meet at their ends, the site builder (one box per straight
 * street, ending square on the centre line) leaves holes: a square notch of
 * grass at the outside of every corner, wedges where streets meet at an
 * angle, and curbs and sidewalks that stop dead instead of turning the
 * corner. This fills them, and paints the centre lines so they break at
 * junctions instead of running through them.
 *
 * - Every node where two or more street ends meet (and no street runs on
 *   through) gets a round asphalt pad, so the outside of a bend is paved.
 * - Where the streets at a node leave a gap wider than a straight line
 *   (the outside of a corner), the curb and sidewalk turn round it on an arc.
 * - Where a street carries on narrower (a town street becoming a country
 *   road), the asphalt tapers over 12 m instead of stepping.
 *
 * Pure geometry (three only).
 */

export interface Street {
  id: string;
  from: Point;
  to: Point;
  width: number;
  boulevardWidth: number;
  sidewalkWidth: number;
}
/** A road that only joins at its end (a country road): it has no curbs or sidewalks of its own. */
export interface RoadEnd {
  id: string;
  at: Point;
  /** A point a little way along the road, away from the node. */
  toward: Point;
  width: number;
}

interface Arm {
  id: string;
  dir: Point;
  ang: number;
  width: number;
  /** Curb and sidewalk offsets (none for a country road). */
  walk: { boulevard: number; sidewalk: number } | null;
}

const key = (p: Point) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;

/** Is p on the interior of a street (not at its ends)? */
function onInterior(p: Point, r: Street) {
  const dx = r.to[0] - r.from[0], dz = r.to[1] - r.from[1], L2 = dx * dx + dz * dz;
  const t = ((p[0] - r.from[0]) * dx + (p[1] - r.from[1]) * dz) / L2;
  if (t <= 0.01 || t >= 0.99) return false;
  return Math.hypot(p[0] - r.from[0] - dx * t, p[1] - r.from[1] - dz * t) < 0.5;
}

/** The nodes where street ends meet (with the arms leaving each), skipping those a street runs through. */
export function streetNodes(streets: Street[], roadEnds: RoadEnd[] = []) {
  const nodes = new Map<string, { at: Point; arms: Arm[] }>();
  const add = (at: Point, toward: Point, arm: Omit<Arm, "dir" | "ang">) => {
    const k = key(at);
    if (!nodes.has(k)) nodes.set(k, { at, arms: [] });
    const dx = toward[0] - at[0], dz = toward[1] - at[1], L = Math.hypot(dx, dz);
    nodes.get(k)!.arms.push({ ...arm, dir: [dx / L, dz / L], ang: Math.atan2(dz, dx) });
  };
  for (const r of streets)
    for (const [at, toward] of [[r.from, r.to], [r.to, r.from]] as const) add(at, toward, { id: r.id, width: r.width, walk: { boulevard: r.boulevardWidth, sidewalk: r.sidewalkWidth } });
  for (const e of roadEnds) add(e.at, e.toward, { id: e.id, width: e.width, walk: null });
  return [...nodes.values()].filter((n) => n.arms.length >= 2 && !streets.some((r) => onInterior(n.at, r))).map((n) => ({ ...n, arms: n.arms.sort((a, b) => a.ang - b.ang) }));
}

type Buf = { pos: number[]; uv: number[] };
const tri = (g: Buf, a: number[], b: number[], c: number[]) => {
  // Facing up (or outward for walls, by the caller's order).
  g.pos.push(...a, ...b, ...c);
  g.uv.push(a[0], a[2], b[0], b[2], c[0], c[2]);
};
/** An upward-facing triangle whatever order its corners come in. */
const flatTri = (g: Buf, a: number[], b: number[], c: number[]) => {
  const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  if (ny >= 0) tri(g, a, b, c);
  else tri(g, a, c, b);
};

/** A raised ring sector (curb or sidewalk) round a node: top, and the inner and outer faces. */
function arcStrip(g: Buf, c: Point, r0: number, r1: number, a0: number, a1: number, y0: number, y1: number) {
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r1) / 1.2));
  for (let i = 0; i < n; i++) {
    const t0 = a0 + ((a1 - a0) * i) / n, t1 = a0 + ((a1 - a0) * (i + 1)) / n;
    const P = (r: number, t: number, y: number) => [c[0] + Math.cos(t) * r, y, c[1] + Math.sin(t) * r];
    flatTri(g, P(r0, t0, y1), P(r1, t0, y1), P(r1, t1, y1));
    flatTri(g, P(r0, t0, y1), P(r1, t1, y1), P(r0, t1, y1));
    if (y1 > y0)
      for (const [r, outward] of [[r1, true], [r0, false]] as const) {
        const a = P(r, t0, y0), b = P(r, t1, y0), cc = P(r, t1, y1), d = P(r, t0, y1);
        // Wound to face away from the node (outer face) or toward it (inner face).
        const mx = (a[0] + b[0]) / 2 - c[0], mz = (a[2] + b[2]) / 2 - c[1];
        const e1 = [b[0] - a[0], 0, b[2] - a[2]], nx = -e1[2], nz = e1[0]; // (b−a) × up, horizontal
        const facesOut = nx * mx + nz * mz > 0;
        if (facesOut === outward) {
          tri(g, a, b, cc);
          tri(g, a, cc, d);
        } else {
          tri(g, a, cc, b);
          tri(g, a, d, cc);
        }
      }
  }
}

/** A cul-de-sac: the turning circle at the end of a street that goes nowhere. */
export interface Bulb {
  /** The street's original end (the circle's centre), and its direction there (toward the end). */
  at: Point;
  dir: Point;
  width: number;
  boulevardWidth: number;
  sidewalkWidth: number;
}
/** How far back from its end a street with a turning circle is drawn by the site builder. */
export const BULB_TRIM = 10;
/** The turning circle's radius (to the curb) for a street of this width. */
export const bulbRadius = (width: number) => width / 2 + 4.5;

/**
 * Streets that end in a field get a turning circle: the street (trimmed back
 * BULB_TRIM metres) carries on into a round paved bulb, with the curb and
 * sidewalk running round it. `ok` says which loose ends may have one (not
 * where a street stops at Ring Road or the riverfront, or by a building).
 */
export function culDeSacs<T extends Street>(streets: T[], ok: (end: Point, street: T) => boolean) {
  const bulbs: Bulb[] = [];
  const out = streets.map((r) => {
    let road = r;
    for (const end of ["from", "to"] as const) {
      const p = r[end], q = end === "to" ? r.from : r.to;
      const touches = streets.some((o) => o !== r && (Math.hypot(o.from[0] - p[0], o.from[1] - p[1]) < 0.5 || Math.hypot(o.to[0] - p[0], o.to[1] - p[1]) < 0.5 || onInterior(p, o)));
      const L = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (touches || L < BULB_TRIM * 2 || !ok(p, r)) continue;
      const dir: Point = [(p[0] - q[0]) / L, (p[1] - q[1]) / L];
      bulbs.push({ at: p, dir, width: r.width, boulevardWidth: r.boulevardWidth, sidewalkWidth: r.sidewalkWidth });
      road = { ...road, [end]: [p[0] - dir[0] * BULB_TRIM, p[1] - dir[1] * BULB_TRIM] as Point };
    }
    return road;
  });
  return { streets: out, bulbs };
}

/** A raised straight strip from `a0` to `a1` along a frame (origin c, along u, across n) between offsets o0..o1. */
function straightStrip(g: Buf, c: Point, u: Point, o0: number, o1: number, a0: number, a1: number, y0: number, y1: number) {
  const n: Point = [-u[1], u[0]];
  const P = (a: number, o: number, y: number) => [c[0] + u[0] * a + n[0] * o, y, c[1] + u[1] * a + n[1] * o];
  flatTri(g, P(a0, o0, y1), P(a1, o0, y1), P(a1, o1, y1));
  flatTri(g, P(a0, o0, y1), P(a1, o1, y1), P(a0, o1, y1));
  if (y1 > y0)
    for (const o of [o0, o1]) {
      const A = P(a0, o, y0), B = P(a1, o, y0), C = P(a1, o, y1), D = P(a0, o, y1);
      // Face away from the strip's middle.
      const out = Math.sign(o - (o0 + o1) / 2), nx = n[0] * out, nz = n[1] * out;
      const e = [B[0] - A[0], B[2] - A[2]], fx = -e[1], fz = e[0];
      if (fx * nx + fz * nz > 0) { tri(g, A, B, C); tri(g, A, C, D); } else { tri(g, A, C, B); tri(g, A, D, C); }
    }
}

/** The turning circle: asphalt bulb, curb and sidewalk round it, and straight pieces back to the trimmed street. */
function turnaround(b: Bulb, top: number, asphalt: Buf, curb: Buf, walk: Buf) {
  const hw = b.width / 2, R = bulbRadius(b.width), c = b.at, u = b.dir, back = Math.atan2(-u[1], -u[0]);
  // Asphalt: the strip from the trimmed end, and the disc.
  const n: Point = [-u[1], u[0]], P = (a: number, o: number) => [c[0] + u[0] * a + n[0] * o, top, c[1] + u[1] * a + n[1] * o];
  flatTri(asphalt, P(-BULB_TRIM, -hw), P(0, -hw), P(0, hw));
  flatTri(asphalt, P(-BULB_TRIM, -hw), P(0, hw), P(-BULB_TRIM, hw));
  const seg = 40;
  for (let i = 0; i < seg; i++) {
    const t0 = (i / seg) * Math.PI * 2, t1 = ((i + 1) / seg) * Math.PI * 2;
    flatTri(asphalt, [c[0], top, c[1]], [c[0] + Math.cos(t0) * R, top, c[1] + Math.sin(t0) * R], [c[0] + Math.cos(t1) * R, top, c[1] + Math.sin(t1) * R]);
  }
  // Curb: straight on each side to where it meets the circle, then round the far side.
  const meet = Math.sqrt(R * R - hw * hw), a0 = Math.asin(hw / R);
  for (const side of [-1, 1]) straightStrip(curb, c, u, side * hw, side * (hw + 0.18), -BULB_TRIM, -meet, 0, 0.14);
  arcStrip(curb, c, R, R + 0.18, back + a0, back + Math.PI * 2 - a0, 0, 0.14);
  // Sidewalk likewise, overlapping a little where the straight and round pieces meet.
  const s0 = hw + b.boulevardWidth, s1 = s0 + b.sidewalkWidth, r0 = R + b.boulevardWidth, r1 = r0 + b.sidewalkWidth;
  const w0 = Math.asin(Math.min(1, s0 / r0));
  for (const side of [-1, 1]) straightStrip(walk, c, u, side * s0, side * s1, -BULB_TRIM, -Math.sqrt(r0 * r0 - s0 * s0) + 0.3, 0, 0.08);
  arcStrip(walk, c, r0, r1, back + w0, back + Math.PI * 2 - w0, 0, 0.08);
}

/**
 * Pads, corner curbs and sidewalks, and tapers for every node. Heights follow
 * the site builder: asphalt top at `top`, curbs 0.14 and sidewalks 0.08 above 0.
 */
export function junctionGeometry(streets: Street[], roadEnds: RoadEnd[] = [], top = 0.0195, bulbs: Bulb[] = []) {
  const asphalt: Buf = { pos: [], uv: [] }, curb: Buf = { pos: [], uv: [] }, walk: Buf = { pos: [], uv: [] };
  for (const b of bulbs) turnaround(b, top, asphalt, curb, walk);
  for (const node of streetNodes(streets, roadEnds)) {
    const { at, arms } = node, n = arms.length;
    const r = Math.max(...arms.map((a) => a.width)) / 2;
    // Which gaps between neighbouring arms are wider than a straight line?
    const gaps = arms.map((a, i) => {
      const b = arms[(i + 1) % n];
      let span = b.ang - a.ang;
      if (span <= 0) span += Math.PI * 2;
      return { a, b, span };
    });
    const outer = gaps.some((g) => g.span > Math.PI + 0.05);
    const straightPair = arms.some((a, i) => arms.some((b, j) => j > i && Math.abs(Math.abs(Math.atan2(Math.sin(a.ang - b.ang), Math.cos(a.ang - b.ang))) - Math.PI) < 0.05));
    // A street carrying straight on, or a T made of street ends, leaves nothing to fill (bar a taper, below).
    const pad = outer || !straightPair;
    // Round pad over the node.
    const seg = pad ? 28 : 0;
    for (let i = 0; i < seg; i++) {
      const t0 = (i / seg) * Math.PI * 2, t1 = ((i + 1) / seg) * Math.PI * 2;
      flatTri(asphalt, [at[0], top, at[1]], [at[0] + Math.cos(t0) * r, top, at[1] + Math.sin(t0) * r], [at[0] + Math.cos(t1) * r, top, at[1] + Math.sin(t1) * r]);
    }
    // Curb and sidewalk round the outside of each corner (between two streets that have them).
    for (const g of gaps) {
      if (g.span <= Math.PI + 0.05 || !g.a.walk || !g.b.walk) continue;
      const a0 = g.a.ang + Math.PI / 2, a1 = a0 + (g.span - Math.PI);
      const hw = Math.min(g.a.width, g.b.width) / 2, bl = Math.min(g.a.walk.boulevard, g.b.walk.boulevard), sw = Math.min(g.a.walk.sidewalk, g.b.walk.sidewalk);
      arcStrip(curb, at, hw, hw + 0.18, a0, a1, 0, 0.14);
      arcStrip(walk, at, hw + bl, hw + bl + sw, a0, a1, 0, 0.08);
    }
    // A narrower road carrying straight on: taper the asphalt over 12 m.
    if (n === 2) {
      const [a, b] = arms, straight = Math.abs(Math.abs(a.ang - b.ang) - Math.PI) < 0.35;
      if (straight && a.width !== b.width) {
        const wide = a.width > b.width ? a : b, narrow = wide === a ? b : a, d = narrow.dir, nx = -d[1], nz = d[0], L = 12;
        const W = wide.width / 2, w = narrow.width / 2;
        const p = (s: number, o: number) => [at[0] + d[0] * s + nx * o, top, at[1] + d[1] * s + nz * o];
        flatTri(asphalt, p(0, -W), p(0, W), p(L, w));
        flatTri(asphalt, p(0, -W), p(L, w), p(L, -w));
      }
    }
  }
  const geo = (g: Buf) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(g.pos, 3));
    out.setAttribute("uv", new THREE.Float32BufferAttribute(g.uv, 2));
    out.computeVertexNormals();
    return out;
  };
  return { asphalt: geo(asphalt), curb: geo(curb), walk: geo(walk) };
}

/**
 * Dashed yellow centre lines, broken where another street meets or crosses
 * (clear: how far past the other street's edge; short of the ends too), plus a white stop bar across the near lane where a
 * street ends at another one. `y`: paint height.
 */
export function centreLines(streets: Street[], all: Street[] = streets, y = 0.028, clear = 1.5) {
  const yellow: Buf = { pos: [], uv: [] }, white: Buf = { pos: [], uv: [] };
  const rect = (g: Buf, c: Point, d: Point, len: number, w: number) => {
    const nx = -d[1] * (w / 2), nz = d[0] * (w / 2), hx = d[0] * (len / 2), hz = d[1] * (len / 2);
    const A = [c[0] - hx - nx, y, c[1] - hz - nz], B = [c[0] + hx - nx, y, c[1] + hz - nz], C = [c[0] + hx + nx, y, c[1] + hz + nz], D = [c[0] - hx + nx, y, c[1] - hz + nz];
    flatTri(g, A, B, C);
    flatTri(g, A, C, D);
  };
  for (const r of streets) {
    const dx = r.to[0] - r.from[0], dz = r.to[1] - r.from[1], L = Math.hypot(dx, dz), d: Point = [dx / L, dz / L];
    // Where other streets touch this one (along its length), and how wide they are.
    const cuts: [number, number][] = [];
    for (const o of all) {
      if (o === r || o.id === r.id) continue;
      const odx = o.to[0] - o.from[0], odz = o.to[1] - o.from[1], oL = Math.hypot(odx, odz);
      const sin = Math.abs(d[0] * (odz / oL) - d[1] * (odx / oL));
      if (sin < 0.2) continue;
      // Intersection of the two centre lines.
      const den = dx * odz - dz * odx, t = ((o.from[0] - r.from[0]) * odz - (o.from[1] - r.from[1]) * odx) / den, u = ((o.from[0] - r.from[0]) * dz - (o.from[1] - r.from[1]) * dx) / den;
      if (t < -0.01 || t > 1.01 || u < -0.02 || u > 1.02) continue;
      const half = (o.width / 2 + clear) / sin;
      cuts.push([t * L - half, t * L + half]);
    }
    for (let s = 6; s < L - 6; s += 9) {
      if (cuts.some(([a, b]) => s + 3 > a && s < b)) continue;
      rect(yellow, [r.from[0] + d[0] * (s + 1.5), r.from[1] + d[1] * (s + 1.5)], d, 3, 0.14);
    }
    // Stop bars where this street ends at another street's side.
    for (const [end, back] of [[r.to, -1], [r.from, 1]] as const) {
      const target = all.find((o) => o.id !== r.id && onInterior(end, o));
      if (!target) continue;
      const tdx = target.to[0] - target.from[0], tdz = target.to[1] - target.from[1], tL = Math.hypot(tdx, tdz);
      const sin = Math.max(0.3, Math.abs(d[0] * (tdz / tL) - d[1] * (tdx / tL))), s = (target.width / 2 + 1.2) / sin;
      // The lane arriving at this end is on the right (Canada drives on the right).
      const toward: Point = [-d[0] * back, -d[1] * back], right: Point = [-toward[1], toward[0]];
      const c: Point = [end[0] - toward[0] * s + right[0] * (r.width / 4), end[1] - toward[1] * s + right[1] * (r.width / 4)];
      rect(white, c, right, r.width / 2 - 0.3, 0.45);
    }
  }
  const geo = (g: Buf) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(g.pos, 3));
    out.setAttribute("uv", new THREE.Float32BufferAttribute(g.uv, 2));
    out.computeVertexNormals();
    return out;
  };
  return { yellow: geo(yellow), white: geo(white) };
}

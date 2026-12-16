/**
 * The campus's outdoor furniture, laid out from the campus data: patio sets
 * (Muskoka chairs round a table under a yellow umbrella) on the paved plazas,
 * black wayfinding signs with gold lettering at the main crossings,
 * round-headed lamp posts along the walks, bollards where the walks meet Ring
 * Road, and clumps of birch. Pure data (CampusPlazas.tsx draws it).
 */
import { CAMPUS_BUILDINGS, CAMPUS_WALKS, PLAZA_POLYGON, RING_RESERVE, campusBuilding, inWing, nearestOnRing } from "./campus";
import { distanceToSegment, type Point } from "./v6";

const add = (a: Point, b: Point, k = 1): Point => [a[0] + b[0] * k, a[1] + b[1] * k];
/** Unit vector to the right of a direction (the game's frame: x forward, z right, y up). */
const right = (d: Point): Point => [-d[1], d[0]];

/** Distance from a point to the nearest campus walk. */
export function walkDistance(p: Point) {
  let best = Infinity;
  for (const w of CAMPUS_WALKS) for (let i = 1; i < w.length; i++) best = Math.min(best, distanceToSegment(p[0], p[1], w[i - 1], w[i]));
  return best;
}
/** Inside (or within `pad` m of) any campus building. */
export const inBuilding = (p: Point, pad = 0) => CAMPUS_BUILDINGS.some((b) => b.wings.some((w) => inWing(p[0], p[1], w, pad)));
/** Off Ring Road's asphalt, boulevard and sidewalk (with `pad` m more). */
export const offRing = (p: Point, pad = 0) => nearestOnRing(p[0], p[1]).d > RING_RESERVE + pad;

function inPolygon(p: Point, poly: Point[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function edgeDistance(p: Point, poly: Point[]) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) best = Math.min(best, distanceToSegment(p[0], p[1], poly[i], poly[(i + 1) % poly.length]));
  return best;
}

// ── The library forecourt ───────────────────────────────────────────────

const LIB = campusBuilding("porter")!;
const LIB_OUT = LIB.doorOut;
const LIB_SIDE = right(LIB_OUT);
/** Paved forecourt in front of the library's door: 26 m across, from the steps out to 15 m (short of the Tamarack Centre). */
const FORECOURT_DEPTH = 15;
export const LIBRARY_FORECOURT: Point[] = [
  add(add(LIB.door, LIB_OUT, 1.5), LIB_SIDE, -13),
  add(add(LIB.door, LIB_OUT, 1.5), LIB_SIDE, 13),
  add(add(LIB.door, LIB_OUT, FORECOURT_DEPTH), LIB_SIDE, 13),
  add(add(LIB.door, LIB_OUT, FORECOURT_DEPTH), LIB_SIDE, -13),
];
/** The paved squares: the main plaza by the Student Life Centre, and the library forecourt. */
export const PAVED: Point[][] = [PLAZA_POLYGON, LIBRARY_FORECOURT];
export const onPavement = (p: Point, pad = 0) => PAVED.some((poly) => inPolygon(p, poly) && edgeDistance(p, poly) >= pad);

// ── Wayfinding signs ────────────────────────────────────────────────────

export interface WayLine {
  code: string;
  name: string;
  /** Which way to go, for someone reading this face: ahead, left, right or back. */
  arrow: "↑" | "←" | "→" | "↓";
}
export interface Wayfinder {
  at: Point;
  /** The way the front face looks (its normal); the back face looks the other way. */
  facing: Point;
  heading: string;
  codes: string;
  front: WayLine[];
  back: WayLine[];
}

/** "MATHEMATICS & COMPUTER" → "Mathematics & Computer" (short words stay lower case). */
export function titleCase(s: string) {
  return s
    .toLowerCase()
    .split(" ")
    .map((w, i) => (i > 0 && /^(of|and|the|at)$/.test(w) ? w : w.replace(/^[a-z]|(?<=[.-])[a-z]/g, (c) => c.toUpperCase())))
    .join(" ")
    .replace(/\bVataloo\b/i, "Vataloo");
}

/** The arrow pointing someone who reads a face looking along `look` toward `target`. */
export function arrowFor(from: Point, look: Point, target: Point): WayLine["arrow"] {
  const dx = target[0] - from[0], dz = target[1] - from[1];
  const ahead = dx * look[0] + dz * look[1];
  const r = right(look), side = dx * r[0] + dz * r[1];
  if (Math.abs(side) <= Math.abs(ahead)) return ahead >= 0 ? "↑" : "↓";
  return side > 0 ? "→" : "←";
}

function wayfinder(at: Point, facing: Point, heading: string, codes: string, ids: string[]): Wayfinder {
  // A reader stands in front of a face, looking at it: along −facing for the front, +facing for the back.
  const lines = (look: Point, stand: Point) =>
    ids.map((id) => {
      const b = campusBuilding(id)!;
      return { code: b.code, name: titleCase(b.name.replace(/^UNIVERSITY OF VATALOO - /, "")), arrow: arrowFor(stand, look, b.door) };
    });
  const len = Math.hypot(facing[0], facing[1]), f: Point = [facing[0] / len, facing[1] / len];
  return { at, facing: f, heading, codes, front: lines([-f[0], -f[1]], add(at, f, 1.5)), back: lines(f, add(at, f, -1.5)) };
}

/** The west–east walk across the main plaza, for placing beside it. */
const WE = [
  [575.26, 703.82],
  [715.65, 629.17],
] as [Point, Point];
const WE_DIR: Point = (() => {
  const dx = WE[1][0] - WE[0][0], dz = WE[1][1] - WE[0][1], l = Math.hypot(dx, dz);
  return [dx / l, dz / l];
})();
const e5 = campusBuilding("engineering-5")!, e7 = campusBuilding("engineering")!, qnc = campusBuilding("qnc")!;

export const WAYFINDERS: Wayfinder[] = [
  // On the main plaza, beside the walk, its faces along the walk.
  wayfinder(add([618, 681], right(WE_DIR), 3.2), WE_DIR, "STUDENT LIFE", "SLC · MC", ["cafeteria", "math", "davis", "gym"]),
  // On the library forecourt, by the walk that crosses it.
  wayfinder(add(add(LIB.door, LIB_OUT, 13), LIB_SIDE, -10.5), LIB_OUT, "LIBRARY", "LIB · NH · TC", ["porter", "principal", "business", "arts"]),
  // Between Engineering 5 and 7.
  wayfinder(add([(e5.door[0] + e7.door[0]) / 2, (e5.door[1] + e7.door[1]) / 2], e5.doorOut, 8), e5.doorOut, "ENGINEERING", "E5 · E7", ["engineering-5", "engineering", "e6", "e3"]),
  // Outside the Quarry Nanoscience Centre.
  wayfinder(add(add(qnc.door, qnc.doorOut, 6), right(qnc.doorOut), 4), qnc.doorOut, "SCIENCE", "QNC · STC", ["qnc", "science", "b1", "phy"]),
];

// ── Patio sets, lamps, bollards, birches ────────────────────────────────

/** Clear of the walks, the buildings, Ring Road and the signs (with these margins). */
function clear(p: Point, walk: number, building: number, others: Point[] = [], apart = 0) {
  return walkDistance(p) >= walk && !inBuilding(p, building) && offRing(p, 2) && WAYFINDERS.every((w) => Math.hypot(w.at[0] - p[0], w.at[1] - p[1]) >= 4) && others.every((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) >= apart);
}

/** Muskoka chairs round a low table under a yellow umbrella: where each set stands, and its turn. */
export const PATIO_SETS: { at: Point; turn: number }[] = (() => {
  const out: Point[] = [];
  // The main plaza: a grid of candidates, kept off the walk and away from the edges.
  const xs = PLAZA_POLYGON.map((p) => p[0]), zs = PLAZA_POLYGON.map((p) => p[1]);
  for (let z = Math.min(...zs) + 4; z < Math.max(...zs); z += 4.5)
    for (let x = Math.min(...xs) + 4; x < Math.max(...xs); x += 4.5) {
      const p: Point = [x, z];
      if (out.length < 5 && inPolygon(p, PLAZA_POLYGON) && edgeDistance(p, PLAZA_POLYGON) > 3.8 && clear(p, 5, 3, out, 7.5)) out.push(p);
    }
  // The library forecourt: up to three sets either side of the walks that cross it.
  const before = out.length;
  for (let o = 6; o <= 12.5; o += 1.5)
    for (let s = -11; s <= 11; s += 1.5) {
      const p = add(add(LIB.door, LIB_OUT, o), LIB_SIDE, s);
      if (out.length - before < 3 && clear(p, 4.5, 3, out, 7)) out.push(p);
    }
  return out.map((at, i) => ({ at, turn: (i * 0.9) % (Math.PI / 2) }));
})();

/** Round-headed lamp posts along the walks, every 22 m on alternate sides. */
export const CAMPUS_LAMPS: Point[] = (() => {
  const out: Point[] = [];
  const patios = PATIO_SETS.map((p) => p.at);
  CAMPUS_WALKS.forEach((w, wi) => {
    let carry = 11;
    for (let i = 1; i < w.length; i++) {
      const a = w[i - 1], b = w[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-6) continue;
      const d: Point = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (let s = carry; s < L; s += 22) {
        const side = (out.length + wi) % 2 ? 2.7 : -2.7;
        const p = add(add(a, d, s), right(d), side);
        if (!inBuilding(p, 1.5) && offRing(p, 1) && patios.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 3.5) && out.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 9)) out.push(p);
        carry = s + 22 - L;
      }
      if (carry < 0) carry = 0;
    }
  });
  return out;
})();

/** Bollards: three across each walk where it meets Ring Road, and a row along the library forecourt's outer edge. */
export const BOLLARDS: Point[] = (() => {
  const out: Point[] = [];
  for (const w of CAMPUS_WALKS)
    for (const [end, next] of [
      [w[0], w[1]],
      [w[w.length - 1], w[w.length - 2]],
    ] as [Point, Point][]) {
      if (nearestOnRing(end[0], end[1]).d > RING_RESERVE + 5) continue;
      const L = Math.hypot(next[0] - end[0], next[1] - end[1]), d: Point = [(next[0] - end[0]) / L, (next[1] - end[1]) / L];
      const base = add(end, d, 1.2);
      if (!offRing(base, 0.3)) continue;
      for (const k of [-1.4, 0, 1.4]) out.push(add(base, right(d), k));
    }
  const [a, b] = [LIBRARY_FORECOURT[3], LIBRARY_FORECOURT[2]];
  for (let s = 1; s < 26; s += 2) {
    const p = add(a, [(b[0] - a[0]) / 26, (b[1] - a[1]) / 26], s);
    if (walkDistance(p) > 2.6) out.push(add(p, LIB_OUT, -0.4));
  }
  return out;
})();

/** Clumps of birch (three or four slender stems each) on the plazas and by the engineering and science signs. */
export const BIRCH_CLUMPS: { at: Point; stems: number; seed: number }[] = (() => {
  const want: Point[] = [
    add(add(LIB.door, LIB_OUT, 4), LIB_SIDE, -11),
    add(add(LIB.door, LIB_OUT, 4), LIB_SIDE, 11),
    add(add(LIB.door, LIB_OUT, 13), LIB_SIDE, 11.5),
    add(add(LIB.door, LIB_OUT, 13), LIB_SIDE, -11.5),
    add(add(LIB.door, LIB_OUT, 9), LIB_SIDE, -11.5),
    [604, 672],
    [636, 703],
    [646, 676],
    [640, 662],
    add(WAYFINDERS[2].at, right(WAYFINDERS[2].facing), 5),
    add(WAYFINDERS[3].at, right(WAYFINDERS[3].facing), -4.5),
  ];
  const patios = PATIO_SETS.map((p) => p.at);
  return want.filter((p) => clear(p, 3, 2.5) && patios.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 4.5)).map((at, i) => ({ at, stems: 3 + (i % 2), seed: 11 + i * 7 }));
})();

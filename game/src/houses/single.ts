import { Acc, bodyFaces, face, lin, WHITE, type Face, type Hole, type Lin } from "./builder";
import type { Clad, SingleDesign, UpperBay } from "./designs";

/**
 * A Caivan two-storey single, built from one of the elevation descriptions in
 * designs.ts and fitted to a lot's footprint: foundation, brick or stone below
 * and siding or panels above, the garage with its door, the porch with columns
 * and steps, windows with frames, panes, sills, trim and curtains, the hip or
 * gable roof with front gables, fascia, soffits and eavestroughs.
 *
 * LOD 0 is the full model; LOD 1 keeps the silhouette, colours and window
 * pattern for houses down the street (no reveals, frames, battens or railings).
 */

export interface Fit {
  /** Body width and depth (the garage projects `gProject` beyond the body's front at z = D). */
  W: number;
  D: number;
  gW: number;
  gProject: number;
  garageSide: "left" | "right";
}

export interface BuildOptions {
  lod: 0 | 1;
  /** Per-house variation (curtains, lights). */
  seed: number;
}

const BASE = 0.45; // top of the foundation = first floor
const H1 = BASE + 3.0; // second floor
const H2 = H1 + 2.75; // wall plate
const OVERHANG = 0.45;
const REVEAL = 0.11;

/** Linear colour for a cladding: photographed textures keep their own colour. */
const TINTED = new Set(["paint", "siding-lap", "siding-vertical", "brick-buff", "stone-light", "stone-dark", "roof", "concrete", "wrap"]);
const tintOf = (c: Clad): Lin => (c.c && TINTED.has(c.m) ? lin(c.c) : WHITE);

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface Ctx {
  acc: Acc;
  d: SingleDesign;
  lod: 0 | 1;
  rand: () => number;
  trim: Lin;
  frame: Lin;
  fascia: Lin;
  roof: Lin;
}

/** Cladding over a wall region, with openings, plus battens or panel joints at LOD 0. */
function clad(c: Ctx, f: Face, cl: Clad, s0: number, s1: number, t0: number, t1: number, holes: Hole[]) {
  const col = tintOf(cl);
  c.acc.wall(cl.m, f, s0, s1, t0, t1, holes, col);
  if (c.lod > 0) return;
  if (cl.batten) {
    // Battens every 0.4 m, interrupted by openings.
    const bcol = col;
    for (let s = s0 + 0.2; s < s1 - 0.05; s += 0.4) {
      let spans: [number, number][] = [[t0, t1]];
      for (const h of holes)
        if (s > h.s0 - 0.04 && s < h.s1 + 0.04)
          spans = spans.flatMap(([a, b]) => {
            const out: [number, number][] = [];
            if (h.t0 - 0.12 > a) out.push([a, Math.min(b, h.t0 - 0.12)]);
            if (h.t1 + 0.2 < b) out.push([Math.max(a, h.t1 + 0.2), b]);
            return out;
          });
      for (const [a, b] of spans) if (b - a > 0.1) c.acc.fbox(cl.m, f, s - 0.03, s + 0.03, a, b, 0, 0.025, bcol, { back: true });
    }
  }
  if (cl.panel) {
    // Reveal joints: thin dark lines over the panels.
    const jc: Lin = [col[0] * 0.35, col[1] * 0.35, col[2] * 0.35];
    const [pw, ph] = cl.panel;
    const inHole = (s: number, t: number) => holes.some((h) => s > h.s0 - 0.08 && s < h.s1 + 0.08 && t > h.t0 - 0.08 && t < h.t1 + 0.08);
    for (let s = s0 + pw; s < s1 - 0.1; s += pw)
      for (let t = t0; t < t1 - 0.05; t += 0.25) if (!inHole(s, t + 0.12)) c.acc.rect("paint", f, s - 0.008, s + 0.008, t, Math.min(t1, t + 0.25), 0.004, jc);
    for (let t = t0 + ph; t < t1 - 0.1; t += ph)
      for (let s = s0; s < s1 - 0.05; s += 0.25) if (!inHole(s + 0.12, t)) c.acc.rect("paint", f, s, Math.min(s1, s + 0.25), t - 0.008, t + 0.008, 0.004, jc);
  }
}

/** A window in a wall: returns the opening to cut (LOD 0), and draws frame, panes, glass, sill, trim, curtains. */
function windowAt(c: Ctx, f: Face, s0: number, s1: number, t0: number, t1: number, o: { panes?: number; transom?: number; masonry: boolean; trimStyle?: SingleDesign["trim"]["windows"] }): Hole {
  const { acc, lod } = c;
  const hole = { s0, s1, t0, t1 };
  const trimStyle = o.trimStyle ?? c.d.trim.windows;
  const sillCol = o.masonry ? lin("#c9c5bc") : c.trim;
  if (lod > 0) {
    acc.rect("paint", f, s0 - 0.05, s1 + 0.05, t0 - 0.05, t1 + 0.05, 0.006, c.frame);
    acc.rect("glass", f, s0 + 0.04, s1 - 0.04, t0 + 0.04, t1 - 0.04, 0.012, WHITE);
    if (trimStyle !== "none") acc.rect("paint", f, s0 - 0.08, s1 + 0.08, t0 - 0.12, t0 - 0.05, 0.01, sillCol);
    return hole;
  }
  const r = REVEAL;
  // Reveal (jambs, head, sill board).
  acc.fbox("paint", f, s0 - 0.001, s0 + 0.001, t0, t1, -r, 0, c.frame);
  acc.fbox("paint", f, s1 - 0.001, s1 + 0.001, t0, t1, -r, 0, c.frame);
  acc.fbox("paint", f, s0, s1, t1 - 0.001, t1 + 0.001, -r, 0, c.frame, { back: true });
  acc.fbox("paint", f, s0, s1, t0 - 0.001, t0 + 0.001, -r, 0, c.frame, { back: true });
  // Glass, then frame and muntins in front of it.
  const dg = -r + 0.02;
  acc.rect("glass", f, s0, s1, t0, t1, dg, WHITE);
  const fw = 0.055;
  const fd0 = dg - 0.005, fd1 = dg + 0.05;
  acc.fbox("paint", f, s0, s1, t0, t0 + fw, fd0, fd1, c.frame, { back: true });
  acc.fbox("paint", f, s0, s1, t1 - fw, t1, fd0, fd1, c.frame, { back: true });
  acc.fbox("paint", f, s0, s0 + fw, t0, t1, fd0, fd1, c.frame, { back: true });
  acc.fbox("paint", f, s1 - fw, s1, t0, t1, fd0, fd1, c.frame, { back: true });
  const panes = Math.max(1, o.panes ?? (s1 - s0 > 1.2 ? 2 : 1));
  const top = o.transom ? t1 - o.transom : t1;
  for (let k = 1; k < panes; k++) {
    const s = s0 + ((s1 - s0) * k) / panes;
    acc.fbox("paint", f, s - 0.03, s + 0.03, t0, top, fd0, fd1, c.frame, { back: true });
  }
  if (o.transom) acc.fbox("paint", f, s0, s1, top - 0.03, top + 0.03, fd0, fd1, c.frame, { back: true });
  // Sheer curtains drawn to either side, in most windows.
  if (c.rand() < 0.75) {
    const cw = Math.min(0.32, (s1 - s0) * 0.22);
    const cc = lin(c.rand() < 0.6 ? "#e8e2d4" : "#d9d2c3");
    acc.rect("paint", f, s0 + fw, s0 + fw + cw, t0 + fw, top - 0.02, dg + 0.004, cc);
    acc.rect("paint", f, s1 - fw - cw, s1 - fw, t0 + fw, top - 0.02, dg + 0.004, cc);
  }
  // Sill: precast on masonry, a painted sill on siding.
  acc.fbox(o.masonry ? "concrete" : "paint", f, s0 - 0.07, s1 + 0.07, t0 - 0.07, t0, -0.02, 0.07, sillCol);
  // Trim.
  if (trimStyle === "full" && !o.masonry) {
    const tw = 0.12;
    acc.fbox("paint", f, s0 - tw, s0, t0, t1 + tw, 0, 0.025, c.trim, { back: true });
    acc.fbox("paint", f, s1, s1 + tw, t0, t1 + tw, 0, 0.025, c.trim, { back: true });
    acc.fbox("paint", f, s0 - tw, s1 + tw, t1, t1 + tw, 0, 0.025, c.trim, { back: true });
  } else if (trimStyle === "head-sill" && !o.masonry) {
    acc.fbox("paint", f, s0 - 0.12, s1 + 0.12, t1, t1 + 0.17, 0, 0.04, c.trim, { back: true });
  } else if (o.masonry && trimStyle !== "none") {
    // Soldier course / precast header over openings in brick and stone.
    acc.fbox("concrete", f, s0 - 0.1, s1 + 0.1, t1, t1 + 0.16, 0, 0.02, lin("#cbc7be"), { back: true });
  }
  return hole;
}

const masonry = (cl: Clad) => cl.m.startsWith("brick") || cl.m.startsWith("stone");

/** Front door with sidelights and transom; returns the opening. */
function door(c: Ctx, f: Face, sc: number, t0: number) {
  const { acc, d, lod } = c;
  const dw = 0.95, dh = 2.25;
  const sl = d.lower.door.sidelights;
  const slw = 0.35;
  const w = dw + sl * (slw + 0.06);
  const s0 = sc - (sl === 1 ? dw / 2 : w / 2), s1 = s0 + w;
  const th = d.lower.door.transom ? 0.4 : 0;
  const hole = { s0, s1, t0, t1: t0 + dh + th };
  const doorCol = lin(d.lower.door.color);
  const depth = lod > 0 ? 0.01 : -0.16;
  // Door slab and glazing.
  const ds0 = sl === 2 ? s0 + slw + 0.06 : s0;
  acc.rect("paint", f, ds0, ds0 + dw, t0, t0 + dh, depth, doorCol);
  if (d.lower.door.style === "glass") acc.rect("glass", f, ds0 + 0.22, ds0 + dw - 0.22, t0 + 0.9, t0 + dh - 0.2, depth + 0.006, WHITE);
  if (d.lower.door.style === "slim") acc.rect("glass", f, ds0 + 0.12, ds0 + 0.28, t0 + 0.2, t0 + dh - 0.2, depth + 0.006, WHITE);
  if (d.lower.door.style === "panel" && lod === 0)
    for (const [a, b] of [[0.3, 1.0], [1.2, 2.0]] as const) {
      acc.fbox("paint", f, ds0 + 0.14, ds0 + dw / 2 - 0.05, t0 + a, t0 + b, depth, depth + 0.012, doorCol, { back: true });
      acc.fbox("paint", f, ds0 + dw / 2 + 0.05, ds0 + dw - 0.14, t0 + a, t0 + b, depth, depth + 0.012, doorCol, { back: true });
    }
  if (lod === 0) acc.fbox("paint", f, ds0 + dw - 0.13, ds0 + dw - 0.1, t0 + 0.95, t0 + 1.15, depth, depth + 0.06, lin("#2a2a2a"));
  // Sidelights and transom.
  const lites: [number, number][] = [];
  if (sl >= 1) lites.push([ds0 + dw + 0.06, ds0 + dw + 0.06 + slw]);
  if (sl === 2) lites.push([s0, s0 + slw]);
  for (const [a, b] of lites) {
    acc.rect("glass", f, a, b, t0 + 0.3, t0 + dh, depth, WHITE);
    acc.rect("paint", f, a, b, t0, t0 + 0.3, depth, doorCol);
  }
  if (th) acc.rect("glass", f, s0, s1, t0 + dh + 0.05, t0 + dh + th, depth, WHITE);
  if (lod === 0) {
    // Jambs and casing.
    acc.fbox("paint", f, s0 - 0.001, s0 + 0.001, t0, hole.t1, depth, 0, c.frame);
    acc.fbox("paint", f, s1 - 0.001, s1 + 0.001, t0, hole.t1, depth, 0, c.frame);
    acc.fbox("paint", f, s0, s1, hole.t1 - 0.001, hole.t1 + 0.001, depth, 0, c.frame, { back: true });
    for (const [a] of lites) acc.fbox("paint", f, a - 0.06, a, t0, t0 + dh, depth, depth + 0.04, c.frame, { back: true });
    const tw = 0.13;
    const trimCol = c.d.trim.windows === "none" ? c.frame : c.trim;
    acc.fbox("paint", f, s0 - tw, s0, t0, hole.t1 + tw, 0, 0.03, trimCol, { back: true });
    acc.fbox("paint", f, s1, s1 + tw, t0, hole.t1 + tw, 0, 0.03, trimCol, { back: true });
    acc.fbox("paint", f, s0 - tw, s1 + tw, hole.t1, hole.t1 + tw, 0, 0.03, trimCol, { back: true });
  }
  return hole;
}

/** Garage door: sections, panels or carriage boards, and a row of lites. */
function garageDoor(c: Ctx, f: Face, s0: number, s1: number, cl: Clad) {
  const { acc, d, lod } = c;
  const h = 2.3;
  const col = lin(d.garage.color);
  const dark: Lin = [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6];
  const dd = lod > 0 ? 0.01 : -0.14;
  acc.rect("paint", f, s0, s1, 0, h, dd, col);
  const n = Math.round((s1 - s0) / 0.6);
  if (d.garage.lites) {
    const lites = s1 - s0 > 3.5 ? 4 : 2;
    const lw = (s1 - s0 - 0.3) / lites;
    for (let k = 0; k < lites; k++) acc.rect("glass", f, s0 + 0.15 + k * lw + 0.08, s0 + 0.15 + (k + 1) * lw - 0.08, h - 0.5, h - 0.18, dd + 0.004, WHITE);
  }
  if (lod === 0) {
    // Section joints.
    for (let k = 1; k < 4; k++) acc.rect("paint", f, s0, s1, (h * k) / 4 - 0.012, (h * k) / 4 + 0.012, dd + 0.002, dark);
    if (d.garage.style === "raised") {
      const rows = d.garage.lites ? 3 : 4;
      for (let r = 0; r < rows; r++)
        for (let k = 0; k < n; k++) {
          const a = s0 + 0.1 + (k * (s1 - s0 - 0.2)) / n, b = s0 + 0.1 + ((k + 1) * (s1 - s0 - 0.2)) / n;
          acc.fbox("paint", f, a + 0.05, b - 0.05, (h * r) / 4 + 0.1, (h * (r + 1)) / 4 - 0.1, dd, dd + 0.015, col, { back: true });
        }
    } else if (d.garage.style === "carriage") {
      for (let s = s0 + 0.15; s < s1 - 0.1; s += 0.15) acc.rect("paint", f, s - 0.006, s + 0.006, 0.05, h - 0.05, dd + 0.003, dark);
      for (const t of [0.35, h - 0.35]) acc.fbox("paint", f, s0 + 0.1, s1 - 0.1, t - 0.06, t + 0.06, dd, dd + 0.02, col, { back: true });
    }
    // Head jamb and casing.
    acc.fbox("paint", f, s0 - 0.001, s0 + 0.001, 0, h, dd, 0, c.frame);
    acc.fbox("paint", f, s1 - 0.001, s1 + 0.001, 0, h, dd, 0, c.frame);
    acc.fbox("paint", f, s0, s1, h - 0.001, h + 0.001, dd, 0, c.frame, { back: true });
    if (!masonry(cl)) {
      acc.fbox("paint", f, s0 - 0.13, s0, 0, h + 0.13, 0, 0.03, c.trim, { back: true });
      acc.fbox("paint", f, s1, s1 + 0.13, 0, h + 0.13, 0, 0.03, c.trim, { back: true });
      acc.fbox("paint", f, s0 - 0.13, s1 + 0.13, h, h + 0.13, 0, 0.03, c.trim, { back: true });
    } else acc.fbox("concrete", f, s0 - 0.15, s1 + 0.15, h, h + 0.2, 0, 0.02, lin("#cbc7be"), { back: true });
  }
  return { s0, s1, t0: 0, t1: h };
}

/** Coach lights either side of an opening. */
function sconces(c: Ctx, f: Face, ss: number[], t: number) {
  if (c.lod > 0) return;
  for (const s of ss) {
    c.acc.fbox("paint", f, s - 0.09, s + 0.09, t, t + 0.36, 0, 0.12, lin("#17181a"));
    c.acc.fbox("glass", f, s - 0.07, s + 0.07, t + 0.06, t + 0.3, 0.02, 0.122, WHITE, { back: true });
  }
}

// ── Roofs ────────────────────────────────────────────────────────────────

type P3 = [number, number, number];

/** Fascia, eavestrough and soffit along one eave edge (a → b, outward `out`). */
function eave(c: Ctx, a: P3, b: P3, out: P3, wallA: P3, wallB: P3) {
  const { acc, lod } = c;
  acc.beam("paint", [a[0], a[1] - 0.1, a[2]], [b[0], b[1] - 0.1, b[2]], out, 0.04, 0.22, c.fascia);
  // Soffit: from the wall to the eave edge, just under the fascia.
  acc.quadOut("paint", [wallA[0], a[1] - 0.2, wallA[2]], [wallB[0], b[1] - 0.2, wallB[2]], [b[0], b[1] - 0.2, b[2]], [a[0], a[1] - 0.2, a[2]], [[0, 0], [1, 0], [1, 1], [0, 1]], c.fascia, [0, -1, 0]);
  if (lod === 0) acc.beam("paint", [a[0] + out[0] * 0.08, a[1] - 0.06, a[2] + out[2] * 0.08], [b[0] + out[0] * 0.08, b[1] - 0.06, b[2] + out[2] * 0.08], out, 0.12, 0.12, c.fascia);
}

/** Hip roof over [x0,x1] × [z0,z1] with its plate at `ye`. */
function hipRoof(c: Ctx, x0: number, x1: number, z0: number, z1: number, ye: number, p: number) {
  const o = OVERHANG;
  const X0 = x0 - o, X1 = x1 + o, Z0 = z0 - o, Z1 = z1 + o, y0 = ye - o * p;
  const w = X1 - X0, d = Z1 - Z0;
  const { acc, roof } = c;
  if (w >= d) {
    const h = d / 2, zc = (Z0 + Z1) / 2, yr = y0 + h * p;
    acc.roofPlane("roof", [[X0, y0, Z1], [X1, y0, Z1], [X1 - h, yr, zc], [X0 + h, yr, zc]], [1, 0, 0], roof);
    acc.roofPlane("roof", [[X1, y0, Z0], [X0, y0, Z0], [X0 + h, yr, zc], [X1 - h, yr, zc]], [-1, 0, 0], roof);
    acc.roofPlane("roof", [[X0, y0, Z0], [X0, y0, Z1], [X0 + h, yr, zc]], [0, 0, 1], roof);
    acc.roofPlane("roof", [[X1, y0, Z1], [X1, y0, Z0], [X1 - h, yr, zc]], [0, 0, -1], roof);
  } else {
    const h = w / 2, xc = (X0 + X1) / 2, yr = y0 + h * p;
    acc.roofPlane("roof", [[X0, y0, Z0], [X0, y0, Z1], [xc, yr, Z1 - h], [xc, yr, Z0 + h]], [0, 0, 1], roof);
    acc.roofPlane("roof", [[X1, y0, Z1], [X1, y0, Z0], [xc, yr, Z0 + h], [xc, yr, Z1 - h]], [0, 0, -1], roof);
    acc.roofPlane("roof", [[X0, y0, Z1], [X1, y0, Z1], [xc, yr, Z1 - h]], [1, 0, 0], roof);
    acc.roofPlane("roof", [[X1, y0, Z0], [X0, y0, Z0], [xc, yr, Z0 + h]], [-1, 0, 0], roof);
  }
  eave(c, [X0, y0, Z1], [X1, y0, Z1], [0, 0, 1], [x0, 0, z1], [x1, 0, z1]);
  eave(c, [X1, y0, Z0], [X0, y0, Z0], [0, 0, -1], [x1, 0, z0], [x0, 0, z0]);
  eave(c, [X0, y0, Z0], [X0, y0, Z1], [-1, 0, 0], [x0, 0, z0], [x0, 0, z1]);
  eave(c, [X1, y0, Z1], [X1, y0, Z0], [1, 0, 0], [x1, 0, z1], [x1, 0, z0]);
}

/** Side-gabled roof over [x0,x1] × [z0,z1] (ridge along x); gable ends clad with `endClad`. */
function gableRoofX(c: Ctx, x0: number, x1: number, z0: number, z1: number, ye: number, p: number, endClad: Clad) {
  const o = OVERHANG;
  const X0 = x0 - 0.3, X1 = x1 + 0.3, Z0 = z0 - o, Z1 = z1 + o, y0 = ye - o * p;
  const zc = (z0 + z1) / 2, yr = ye + ((z1 - z0) / 2) * p;
  const { acc, roof } = c;
  acc.roofPlane("roof", [[X0, y0, Z1], [X1, y0, Z1], [X1, yr, zc], [X0, yr, zc]], [1, 0, 0], roof);
  acc.roofPlane("roof", [[X1, y0, Z0], [X0, y0, Z0], [X0, yr, zc], [X1, yr, zc]], [-1, 0, 0], roof);
  const col = tintOf(endClad);
  for (const [x, out] of [[x0, -1], [x1, 1]] as const) {
    acc.triOut(endClad.m, [x, ye, z0], [x, ye, z1], [x, yr, zc], [z0, ye], [z1, ye], [zc, yr], col, [out, 0, 0]);
    const X = out < 0 ? X0 : X1;
    acc.beam("paint", [X, y0 - 0.1, Z1], [X, yr - 0.1, zc], [out, 0, 0], 0.04, 0.22, c.fascia);
    acc.beam("paint", [X, yr - 0.1, zc], [X, y0 - 0.1, Z0], [out, 0, 0], 0.04, 0.22, c.fascia);
  }
  eave(c, [X0, y0, Z1], [X1, y0, Z1], [0, 0, 1], [x0, 0, z1], [x1, 0, z1]);
  eave(c, [X1, y0, Z0], [X0, y0, Z0], [0, 0, -1], [x1, 0, z0], [x0, 0, z0]);
}

/** Front-facing gable over a bay (ridge running back into the main roof). */
function frontGable(c: Ctx, bx0: number, bx1: number, zf: number, zb: number, ye: number, p: number, infill: Clad) {
  const o = 0.35;
  const xm = (bx0 + bx1) / 2, half = (bx1 - bx0) / 2;
  const y0 = ye - o * p, yr = ye + half * p, Zf = zf + o;
  const { acc, roof } = c;
  acc.roofPlane("roof", [[bx0 - o, y0, Zf], [bx0 - o, y0, zb], [xm, yr, zb], [xm, yr, Zf]], [0, 0, -1], roof);
  acc.roofPlane("roof", [[bx1 + o, y0, zb], [bx1 + o, y0, Zf], [xm, yr, Zf], [xm, yr, zb]], [0, 0, 1], roof);
  // Gable wall (infill triangle) and the back end where it meets the main roof.
  acc.triOut(infill.m, [bx0, ye, zf], [bx1, ye, zf], [xm, yr, zf], [bx0, ye], [bx1, ye], [xm, yr], tintOf(infill), [0, 0, 1]);
  acc.triOut("roof", [bx0 - o, y0, zb], [bx1 + o, y0, zb], [xm, yr, zb], [0, 0], [1, 0], [0.5, 1], roof, [0, 0, -1]);
  // Rake boards and the soffit under the front overhang.
  acc.beam("paint", [bx0 - o, y0 - 0.1, Zf], [xm, yr - 0.1, Zf], [0, 0, 1], 0.05, 0.24, c.fascia);
  acc.beam("paint", [xm, yr - 0.1, Zf], [bx1 + o, y0 - 0.1, Zf], [0, 0, 1], 0.05, 0.24, c.fascia);
  acc.quadOut("paint", [bx0 - o, y0 - 0.2, zf], [xm, yr - 0.2, zf], [xm, yr - 0.2, Zf], [bx0 - o, y0 - 0.2, Zf], [[0, 0], [1, 0], [1, 1], [0, 1]], c.fascia, [0.3, -1, 0]);
  acc.quadOut("paint", [xm, yr - 0.2, zf], [bx1 + o, y0 - 0.2, zf], [bx1 + o, y0 - 0.2, Zf], [xm, yr - 0.2, Zf], [[0, 0], [1, 0], [1, 1], [0, 1]], c.fascia, [-0.3, -1, 0]);
  eave(c, [bx0 - o, y0, zb], [bx0 - o, y0, Zf], [-1, 0, 0], [bx0, 0, zb], [bx0, 0, zf]);
  eave(c, [bx1 + o, y0, Zf], [bx1 + o, y0, zb], [1, 0, 0], [bx1, 0, zf], [bx1, 0, zb]);
  // Gable vent.
  if (c.lod === 0 && half > 1.6) {
    const f = face([0, 0, zf], [1, 0, 0], [0, 0, 1]);
    const t = ye + half * p * 0.55;
    c.acc.fbox("paint", f, xm - 0.12, xm + 0.12, t - 0.45, t + 0.15, 0, 0.04, c.trim);
  }
}

/** Shed roof against a wall at z = zw: high edge at `yh`, sloping down over `depth`. */
function shedRoof(c: Ctx, x0: number, x1: number, zw: number, depth: number, yh: number, p: number, flat?: string) {
  const { acc } = c;
  const pitch = flat ? 0.04 : p;
  const yl = yh - depth * pitch;
  const zl = zw + depth;
  const col = flat ? lin(flat) : c.roof;
  const edge = flat ? lin(flat) : c.fascia;
  acc.roofPlane(flat ? "paint" : "roof", [[x0, yl, zl], [x1, yl, zl], [x1, yh, zw], [x0, yh, zw]], [1, 0, 0], col);
  const fh = flat ? 0.3 : 0.22;
  acc.beam("paint", [x0, yl - fh / 2 + 0.02, zl], [x1, yl - fh / 2 + 0.02, zl], [0, 0, 1], 0.05, fh, edge);
  acc.beam("paint", [x0, yl - 0.08, zl], [x0, yh - 0.08, zw], [-1, 0, 0], 0.05, 0.2, edge);
  acc.beam("paint", [x1, yl - 0.08, zl], [x1, yh - 0.08, zw], [1, 0, 0], 0.05, 0.2, edge);
  // Porch ceiling.
  acc.quadOut("paint", [x0, yl - 0.2, zw], [x1, yl - 0.2, zw], [x1, yl - 0.2, zl], [x0, yl - 0.2, zl], [[0, 0], [1, 0], [1, 1], [0, 1]], lin("#e8e5de"), [0, -1, 0]);
  if (!flat && c.lod === 0) acc.beam("paint", [x0, yl - 0.06, zl + 0.08], [x1, yl - 0.06, zl + 0.08], [0, 0, 1], 0.12, 0.12, c.fascia);
  return yl - 0.2;
}

// ── The house ─────────────────────────────────────────────────────────────

/** Splits the upper bays across [x0, x1] (garage on the right). */
function layoutBays(bays: UpperBay[], x0: number, x1: number) {
  const fixed = bays.reduce((s, b) => s + (b.w === "rest" ? 0 : b.w), 0);
  const rest = Math.max(1.5, x1 - x0 - fixed);
  const scale = fixed + rest > x1 - x0 ? (x1 - x0) / (fixed + rest) : 1;
  let x = x0;
  return bays.map((b) => {
    const w = (b.w === "rest" ? rest : b.w) * scale;
    const r = { bay: b, x0: x, x1: x + w };
    x += w;
    return r;
  });
}

export function buildSingle(acc: Acc, d: SingleDesign, fit: Fit, opt: BuildOptions) {
  const { W, D, gW, gProject } = fit;
  const c: Ctx = { acc, d, lod: opt.lod, rand: rng(opt.seed), trim: lin(d.trim.color), frame: lin(d.frame), fascia: lin(d.fascia), roof: lin(d.roof.color) };
  const x0 = -W / 2, x1 = W / 2;
  const gx0 = x1 - gW, gx1 = x1;
  const lx0 = x0, lx1 = gx0;
  const front = D + gProject;
  const bays = layoutBays(d.upper, x0, x1);
  const flushBay = bays.find((b) => b.bay.flush);
  const upperGarageFlush = !!flushBay;
  if (flushBay) {
    flushBay.x0 = gx0;
    flushBay.x1 = gx1;
  }
  const faces = bodyFaces(x0, x1, 0, D);
  const lowerClad = d.lower.clad;
  const garageClad = d.lower.garageClad ?? d.lower.clad;
  const concrete = lin("#b9b6b0");

  // Foundation (exposed concrete above grade) round the body.
  acc.fbox("concrete", faces.front, 0, lx1 - lx0, 0, BASE, -0.02, 0.02, concrete, { back: true });
  acc.fbox("concrete", faces.rear, 0, W, 0, BASE, -0.02, 0.02, concrete, { back: true });
  acc.fbox("concrete", faces.left, 0, D, 0, BASE, -0.02, 0.02, concrete, { back: true });

  // ── Lower front (living side), at z = D ──
  const fF = faces.front; // s = x − x0
  const lw = lx1 - lx0;
  const doorS = lw * d.lower.door.at;
  const lowerHoles: Hole[] = [door(c, fF, doorS, BASE)];
  for (const w of d.lower.windows) {
    const sc = lw * w.at;
    const t0 = BASE + (w.sill ?? 0.65);
    lowerHoles.push(windowAt(c, fF, sc - w.w / 2, sc + w.w / 2, t0, t0 + w.h, { panes: w.panes, transom: w.transom, masonry: masonry(lowerClad) }));
  }
  const holesFor = (s0: number, s1: number) => (opt.lod === 0 ? lowerHoles.filter((h) => h.s1 > s0 && h.s0 < s1) : []);
  if (d.lower.accent) {
    const a0 = lw * d.lower.accent.from, a1 = lw * d.lower.accent.to;
    clad(c, fF, lowerClad, 0, a0, BASE, H1, holesFor(0, a0));
    clad(c, fF, d.lower.accent.clad, a0, a1, BASE, H1, holesFor(a0, a1));
    clad(c, fF, lowerClad, a1, lw, BASE, H1, holesFor(a1, lw));
  } else clad(c, fF, lowerClad, 0, lw, BASE, H1, holesFor(0, lw));
  sconces(c, fF, [doorS - 0.85, doorS + 0.85].filter((s) => s > 0.2 && s < lw - 0.2), BASE + 1.6);

  // ── Garage (projects to z = front) ──
  const gF = face([gx0, 0, front], [1, 0, 0], [0, 0, 1]);
  const gTop = upperGarageFlush ? H1 : H1 - 0.15;
  const dw = gW > 5 ? 4.9 : 2.75;
  const gHole = garageDoor(c, gF, (gW - dw) / 2, (gW + dw) / 2, garageClad);
  clad(c, gF, garageClad, 0, gW, 0, gTop, opt.lod === 0 ? [gHole] : []);
  sconces(c, gF, [(gW - dw) / 2 - 0.45, (gW + dw) / 2 + 0.45], 1.75);
  if (opt.lod === 0) acc.fbox("paint", gF, gW / 2 - 0.25, gW / 2 + 0.25, 2.55, 2.75, 0, 0.03, lin("#1b1c1e"));
  // Garage side returns (the projection), left side faces the living side.
  if (gProject > 0) {
    const gl = face([gx0, 0, D], [0, 0, 1], [-1, 0, 0]);
    clad(c, gl, garageClad, 0, gProject, 0, gTop, []);
  }

  // ── Upper storey, bay by bay ──
  for (const b of bays) {
    const flush = !!b.bay.flush;
    const z = flush ? front : D;
    const f = face([b.x0, 0, z], [1, 0, 0], [0, 0, 1]);
    const w = b.x1 - b.x0;
    const holes: Hole[] = [];
    for (const win of b.bay.windows) {
      const sc = w * win.at;
      const t0 = H1 + (win.sill ?? 0.75);
      holes.push(windowAt(c, f, sc - win.w / 2, sc + win.w / 2, t0, Math.min(H2 - 0.2, t0 + win.h), { panes: win.panes, transom: win.transom, masonry: masonry(b.bay.clad) }));
    }
    clad(c, f, b.bay.clad, 0, w, H1, H2, opt.lod === 0 ? holes : []);
    if (flush && gProject > 0) {
      // Side walls of the bay where it steps forward of the body.
      for (const [x, out] of [[b.x0, -1], [b.x1, 1]] as const) {
        if (out > 0 && Math.abs(x - x1) < 1e-3) continue; // coplanar with the body's side
        const sf = out < 0 ? face([x, 0, D], [0, 0, 1], [-1, 0, 0]) : face([x, 0, front], [0, 0, -1], [1, 0, 0]);
        clad(c, sf, b.bay.clad, 0, gProject, H1, H2, []);
      }
    }
    if (b.bay.balcony) {
      // Glass guard on black posts across the bay, on the garage roof.
      const bf = face([b.x0, 0, front + 0.05], [1, 0, 0], [0, 0, 1]);
      acc.rect("glass", bf, 0.1, w - 0.1, H1 + 0.08, H1 + 1.05, 0, WHITE);
      if (opt.lod === 0) {
        acc.fbox("paint", bf, 0.05, w - 0.05, H1 + 1.05, H1 + 1.1, -0.03, 0.03, lin("#18191b"));
        for (let s = 0.1; s <= w - 0.05; s += (w - 0.2) / 3) acc.fbox("paint", bf, s - 0.03, s + 0.03, H1, H1 + 1.08, -0.03, 0.03, lin("#18191b"));
      }
    }
  }
  if (d.belt) {
    acc.fbox("paint", fF, -0.02, W + 0.02, H1 - 0.05, H1 + 0.15, 0, 0.05, lin(d.belt), { back: true });
  }
  if (d.trim.corners && opt.lod === 0) {
    acc.fbox("paint", fF, -0.04, 0.1, BASE, H2, 0, 0.04, c.trim);
    if (!upperGarageFlush) acc.fbox("paint", fF, W - 0.1, W + 0.04, H1, H2, 0, 0.04, c.trim);
  }

  // ── Sides and rear (front cladding wraps 0.6 m round the corners) ──
  const side = d.side;
  const ret = 0.6;
  const upperLeft = bays[0].bay.clad;
  const upperRight = bays[bays.length - 1].bay.clad;
  const sideWin = (f: Face, s: number, t0: number, w = 1.0, h = 1.4): Hole => windowAt(c, f, s - w / 2, s + w / 2, t0, t0 + h, { masonry: masonry(side), trimStyle: d.trim.windows === "full" ? "full" : "sill" });
  // Left side (living side): s runs from the back (0) to the front (D).
  {
    const f = faces.left;
    const hl = [sideWin(f, D * 0.35, BASE + 0.8), sideWin(f, D * 0.6, BASE + 0.8)];
    const hu = [sideWin(f, D * 0.45, H1 + 0.8)];
    clad(c, f, side, 0, D - ret, BASE, H1, opt.lod === 0 ? hl : []);
    clad(c, f, lowerClad, D - ret, D, BASE, H1, []);
    clad(c, f, side, 0, D - ret, H1, H2, opt.lod === 0 ? hu : []);
    clad(c, f, upperLeft, D - ret, D, H1, H2, []);
  }
  // Right side (garage side): s runs from the garage front (0) to the back (front).
  {
    const f = face([x1, 0, front], [0, 0, -1], [1, 0, 0]);
    const hu = [sideWin(f, front - D * 0.4, H1 + 0.9, 0.8, 1.2)];
    clad(c, f, garageClad, 0, gProject + ret, 0, gTop, []);
    acc.fbox("concrete", f, gProject + ret, front, 0, BASE, -0.02, 0.02, concrete, { back: true });
    clad(c, f, side, gProject + ret, front, BASE, H1, []);
    const upFront = upperGarageFlush ? 0 : gProject;
    clad(c, f, upperRight, upFront, gProject + ret, H1, H2, []);
    clad(c, f, side, gProject + ret, front, H1, H2, opt.lod === 0 ? hu : []);
  }
  // Rear: patio door and windows below, three windows above.
  {
    const f = faces.rear; // s = x1 − x
    const patio = W * 0.62;
    const hl: Hole[] = [];
    const patioHole = { s0: patio - 1.2, s1: patio + 1.2, t0: BASE, t1: BASE + 2.1 };
    if (opt.lod === 0) {
      acc.rect("glass", f, patioHole.s0, patioHole.s1, patioHole.t0, patioHole.t1, -0.08, WHITE);
      acc.fbox("paint", f, patio - 0.04, patio + 0.04, BASE, BASE + 2.1, -0.09, -0.03, c.frame, { back: true });
      for (const [a, b] of [[patioHole.s0, patioHole.s0 + 0.06], [patioHole.s1 - 0.06, patioHole.s1]] as const) acc.fbox("paint", f, a, b, BASE, BASE + 2.1, -0.09, -0.03, c.frame, { back: true });
      acc.fbox("paint", f, patioHole.s0, patioHole.s1, BASE + 2.04, BASE + 2.1, -0.09, -0.03, c.frame, { back: true });
      hl.push(patioHole);
      hl.push(sideWin(f, W * 0.22, BASE + 0.8, 1.6, 1.4));
    } else {
      acc.rect("glass", f, patioHole.s0, patioHole.s1, patioHole.t0, patioHole.t1, 0.01, WHITE);
      sideWin(f, W * 0.22, BASE + 0.8, 1.6, 1.4);
    }
    clad(c, f, side, 0, W, BASE, H1, hl);
    const hu = [W * 0.2, W * 0.5, W * 0.8].map((s) => sideWin(f, s, H1 + 0.8, 1.1, 1.4));
    clad(c, f, side, 0, W, H1, H2, opt.lod === 0 ? hu : []);
    // A small deck off the patio door.
    acc.box("concrete", x1 - patio - 1.6, 0, -1.6, x1 - patio + 1.6, BASE - 0.05, 0, lin("#a9a59e"), { bottom: true });
  }

  // ── Porch, steps and columns ──
  let porchTop = H1;
  if (d.porch) {
    const p = d.porch;
    const px0 = lx0 + lw * p.from, px1 = lx0 + lw * p.to;
    acc.box("concrete", px0, 0, D, px1, BASE - 0.02, D + p.depth, concrete, { bottom: true });
    // Steps down to the walk, centred on the door.
    const sx = lx0 + doorS;
    for (let k = 0; k < 2; k++) {
      const h = BASE - 0.02 - (k + 1) * ((BASE - 0.02) / 3);
      acc.box("concrete", sx - 0.85, 0, D + p.depth + k * 0.3, sx + 0.85, h, D + p.depth + (k + 1) * 0.3, concrete, { bottom: true });
    }
    // Roof over the porch.
    if (d.skirt === "porch" || (d.skirt === "none" && d.canopy)) porchTop = shedRoof(c, px0 - 0.15, px1 + 0.15, D, p.depth + 0.25, H1 + 0.3, 0.32, d.canopy);
    else porchTop = H1 + 0.3 - (Math.max(p.depth, gProject) + 0.25) * 0.32 - 0.2;
    // Columns at the front corners (and the middle of wide porches).
    if (p.columns !== "none") {
      const n = px1 - px0 > 4.5 ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const x = px0 + 0.2 + ((px1 - px0 - 0.4) * k) / (n - 1);
        const z = D + p.depth - 0.2;
        if (p.columns === "brick") {
          const cc = tintOf(lowerClad);
          acc.box(lowerClad.m, x - 0.28, BASE - 0.02, z - 0.28, x + 0.28, porchTop, z + 0.28, cc);
        } else {
          acc.box("paint", x - 0.11, BASE - 0.02, z - 0.11, x + 0.11, porchTop, z + 0.11, c.trim);
          if (opt.lod === 0) {
            acc.box("paint", x - 0.16, BASE - 0.02, z - 0.16, x + 0.16, BASE + 0.35, z + 0.16, c.trim);
            acc.box("paint", x - 0.15, porchTop - 0.18, z - 0.15, x + 0.15, porchTop, z + 0.15, c.trim);
          }
        }
      }
      // Railing between the columns, leaving the steps open.
      if (p.railing && opt.lod === 0) {
        const rail = lin("#1b1c1e");
        const z = D + p.depth - 0.2;
        const spans: [number, number][] = [[px0 + 0.35, sx - 0.95], [sx + 0.95, px1 - 0.35]];
        for (const [a, b] of spans) {
          if (b - a < 0.3) continue;
          acc.box("paint", a, BASE + 0.85, z - 0.03, b, BASE + 0.9, z + 0.03, rail);
          acc.box("paint", a, BASE + 0.08, z - 0.02, b, BASE + 0.12, z + 0.02, rail);
          for (let x = a + 0.06; x < b; x += 0.12) acc.box("paint", x - 0.012, BASE + 0.12, z - 0.012, x + 0.012, BASE + 0.85, z + 0.012, rail);
        }
      }
    }
  }

  // ── Front garden beds (mulch) either side of the steps ──
  for (const [a, b, z0] of gardenBeds(d, fit)) acc.box("paint", a, 0, z0, b, 0.07, z0 + 1.15, lin("#3a2a1e"), { bottom: true });

  // ── Skirt roofs at the second-floor line ──
  const skirtDepth = Math.max(d.porch?.depth ?? 0, gProject) + 0.25;
  const skirtH = H1 + 0.3;
  if (d.skirt === "full") {
    if (upperGarageFlush) shedRoof(c, x0 - 0.2, gx0, D, skirtDepth, skirtH, 0.32);
    else shedRoof(c, x0 - 0.2, x1 + 0.2, D, skirtDepth, skirtH, 0.32);
  } else if (d.skirt === "living") {
    shedRoof(c, x0 - 0.2, gx0 - (upperGarageFlush ? 0 : 0.1), D, skirtDepth, skirtH, 0.32);
    if (!upperGarageFlush) shedRoof(c, gx0 - 0.1, x1 + 0.2, D, gProject + 0.3, gTop + 0.3, 0.32);
  } else if (!upperGarageFlush && gProject > 0) {
    // Garage roof between the body and the projecting garage front.
    shedRoof(c, gx0 - 0.1, x1 + 0.2, D, gProject + 0.3, gTop + 0.3, 0.32);
  }
  if (d.skirt === "garage" || (upperGarageFlush && d.skirt !== "none" && d.skirt !== "full")) {
    // Pent roof over the garage door.
    shedRoof(c, gx0 + (gW - dw) / 2 - 0.4, gx0 + (gW + dw) / 2 + 0.4, front, 0.55, 2.95, 0.45);
  }

  // ── Main roof and front gables ──
  const p = d.roof.pitch;
  if (d.roof.type === "hip") hipRoof(c, x0, x1, 0, D, H2, p);
  else gableRoofX(c, x0, x1, 0, D, H2, p, side);
  for (const b of bays) {
    const g = b.bay.gable;
    if (!g) continue;
    const gp = b.bay.gablePitch ?? d.gablePitch;
    const zf = b.bay.flush ? front : D;
    const rise = ((b.x1 - b.x0) / 2) * gp;
    const zb = Math.max(0.6, D - rise / Math.max(0.2, p) - 1.2);
    frontGable(c, b.x0, b.x1, zf, zb, H2, gp, g === true ? b.bay.clad : g);
  }
  if (upperGarageFlush && flushBay && !flushBay.bay.gable) {
    // A flush bay without a gable gets its own hip end over the step forward.
    hipRoof(c, flushBay.x0, flushBay.x1, D - 1.5, front, H2, p);
  }

  // Downspouts at the corners.
  if (opt.lod === 0) {
    for (const [x, z] of [[x0 - 0.12, D + 0.05], [x1 + 0.12, front + 0.05], [x0 - 0.12, -0.05], [x1 + 0.12, -0.05]] as const) acc.box("paint", x - 0.04, 0.05, z - 0.04, x + 0.04, H2 - 0.25, z + 0.04, c.fascia);
  }
  if (fit.garageSide === "left") mirrorX(acc);
}

/**
 * Mulch beds along the front (x from, x to, z where the bed starts), in the
 * canonical garage-on-the-right frame: in front of the porch where there is
 * one, against the wall elsewhere, leaving the steps and walk clear.
 */
function gardenBeds(d: SingleDesign, fit: Fit): [number, number, number][] {
  const { W, D, gW } = fit;
  const lx0 = -W / 2, lx1 = W / 2 - gW, lw = lx1 - lx0;
  const doorX = lx0 + lw * d.lower.door.at;
  const px0 = d.porch ? lx0 + lw * d.porch.from : Infinity, px1 = d.porch ? lx0 + lw * d.porch.to : -Infinity;
  const pz = D + (d.porch?.depth ?? 0) + 0.65;
  const cuts = [lx0 + 0.25, px0, px1, doorX - 1.1, doorX + 1.1, lx1 - 0.25].filter((v) => v >= lx0 + 0.25 && v <= lx1 - 0.25).sort((a, b) => a - b);
  const out: [number, number, number][] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1], m = (a + b) / 2;
    if (b - a < 0.8 || (m > doorX - 1.1 && m < doorX + 1.1)) continue;
    out.push([a, b, m > px0 && m < px1 ? pz : D + 0.05]);
  }
  return out;
}

/** Where shrubs go in the beds (plan x, z, size), garage side applied. */
export function gardenSpots(d: SingleDesign, fit: Fit, seed: number): [number, number, number][] {
  const r = rng(seed);
  const spots: [number, number, number][] = [];
  for (const [a, b, z0] of gardenBeds(d, fit)) {
    const n = Math.max(1, Math.round((b - a) / 1.25));
    for (let k = 0; k < n; k++) spots.push([a + ((b - a) * (k + 0.5)) / n + (r() - 0.5) * 0.3, z0 + 0.55 + (r() - 0.5) * 0.2, 0.7 + r() * 0.5]);
  }
  // One either side of the garage, at the corners of the house.
  spots.push([fit.W / 2 - 0.45, fit.D + fit.gProject + 0.6, 0.8 + r() * 0.3]);
  return fit.garageSide === "left" ? spots.map(([x, z, s]) => [-x, z, s]) : spots;
}

/** Every vertex mirrored left↔right (garage on the left), winding kept outward. */
export function mirrorX(acc: Acc) {
  for (const b of acc.parts.values()) {
    for (let i = 0; i < b.p.length; i += 3) {
      b.p[i] = -b.p[i];
      b.n[i] = -b.n[i];
    }
    // Swap the 2nd and 3rd vertex of every triangle.
    const swap = (arr: number[], size: number) => {
      for (let t = 0; t < arr.length; t += size * 3)
        for (let k = 0; k < size; k++) {
          const a = t + size + k, bb = t + 2 * size + k;
          [arr[a], arr[bb]] = [arr[bb], arr[a]];
        }
    };
    swap(b.p, 3);
    swap(b.n, 3);
    swap(b.uv, 2);
    swap(b.c, 3);
  }
}

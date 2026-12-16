import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Acc, bodyFaces, lin, type Face, type Hole, type Lin, type MatKey } from "../houses/builder";
import type { Point } from "./v6";
import { toWing, type CampusBuilding, type CampusWing } from "./campus";

/**
 * The campus buildings as real modernist university blocks, instead of flat
 * painted boxes: photo-scanned brick, precast concrete or curtain-wall glass,
 * windows set into the wall with reveals, sills and mullions, offices you can
 * see into, floor bands, a stone plinth, a metal-capped parapet round a flat
 * membrane roof, and the plant on top (a penthouse, air handlers, a hatch).
 *
 * Every building is one of a few facade types, loosely after what stands on
 * the real campus: brick with ribbon windows (most of the older buildings),
 * brick with punched windows, brutalist concrete with deep-set slot windows,
 * glass curtain walls (the newer engineering, science and research
 * buildings), the gym's brick-and-metal hall, and the library tower's white
 * fins. Concrete walls are smooth precast panels (not the broom-finished
 * concrete of the sidewalks). Everything merges into one mesh per material
 * for the whole campus.
 *
 * Pure geometry (three only), so tests can build and measure it.
 */

/** Window styles. */
type Win = "ribbon" | "punched" | "slots" | "curtain" | "fins" | "hall";
/** A material bucket: the houses' shared materials, plus office glazing. */
export type FacadeMat = MatKey | "office" | "precast";

interface Style {
  win: Win;
  /** Wall cladding and its tint. */
  clad: MatKey;
  tint: string;
  /** Mullions, transoms and window frames. */
  frame: string;
  /** Opaque panels between the floors of a curtain wall. */
  spandrel?: string;
  /** Vertical fins in front of the glass (and their colour). */
  fins?: string;
  /** A glazed ground floor all round (cafés, atria). */
  storefront?: boolean;
}

const BUFF = "#cbb894", TAN = "#b8a07c", RED = "#b5715a", DARK = "#8f7a68", CONC = "#c4c0b6", CONC2 = "#b3afa5";
const ALU = "#4a5157", BRONZE = "#4f4538", WHITE_ALU = "#d9dad5";

/** Each building's facade (unlisted buildings get buff brick with ribbon windows). */
const STYLE: Record<string, Style> = {
  ahs: { win: "ribbon", clad: "brick-buff", tint: BUFF, frame: BRONZE },
  bmh: { win: "ribbon", clad: "brick-buff", tint: TAN, frame: BRONZE },
  lhi: { win: "punched", clad: "brick-buff", tint: BUFF, frame: BRONZE },
  gym: { win: "hall", clad: "brick-buff", tint: TAN, frame: ALU },
  uc: { win: "punched", clad: "brick-red", tint: RED, frame: WHITE_ALU },
  cafeteria: { win: "ribbon", clad: "brick-buff", tint: BUFF, frame: ALU, storefront: true },
  erc: { win: "curtain", clad: "concrete", tint: CONC, frame: ALU, spandrel: "#3f5f63" },
  csb: { win: "ribbon", clad: "concrete", tint: CONC2, frame: ALU },
  com: { win: "ribbon", clad: "concrete", tint: CONC2, frame: ALU },
  gsc: { win: "ribbon", clad: "concrete", tint: CONC, frame: ALU },
  m3: { win: "curtain", clad: "concrete", tint: CONC, frame: "#5a5560", spandrel: "#6d5f6a" },
  math: { win: "slots", clad: "concrete", tint: "#c9c4b8", frame: BRONZE },
  davis: { win: "ribbon", clad: "brick-dark", tint: DARK, frame: BRONZE, storefront: true },
  c2: { win: "ribbon", clad: "concrete", tint: CONC, frame: "#3d4f6e" },
  eit: { win: "curtain", clad: "concrete", tint: CONC, frame: ALU, spandrel: "#56657a" },
  esc: { win: "ribbon", clad: "brick-buff", tint: TAN, frame: BRONZE },
  e3: { win: "curtain", clad: "concrete", tint: CONC, frame: ALU, spandrel: "#35525a", fins: "#d3d4ce" },
  e2: { win: "ribbon", clad: "brick-dark", tint: DARK, frame: BRONZE },
  phy: { win: "slots", clad: "brick-dark", tint: DARK, frame: BRONZE },
  cph: { win: "ribbon", clad: "brick-buff", tint: TAN, frame: BRONZE },
  rch: { win: "punched", clad: "brick-buff", tint: BUFF, frame: BRONZE },
  dwe: { win: "ribbon", clad: "brick-dark", tint: DARK, frame: ALU },
  gh: { win: "punched", clad: "brick-red", tint: "#a8644e", frame: WHITE_ALU },
  porter: { win: "fins", clad: "concrete", tint: "#e4e1d6", frame: ALU, spandrel: "#9fa7a8" },
  sch: { win: "ribbon", clad: "brick-buff", tint: BUFF, frame: BRONZE, storefront: true },
  business: { win: "curtain", clad: "concrete", tint: CONC, frame: ALU, spandrel: "#4d5d68" },
  al: { win: "punched", clad: "brick-red", tint: RED, frame: BRONZE },
  ml: { win: "slots", clad: "brick-buff", tint: TAN, frame: BRONZE },
  ev1: { win: "ribbon", clad: "brick-buff", tint: BUFF, frame: BRONZE },
  environment: { win: "curtain", clad: "concrete", tint: CONC, frame: "#3c4a3a", spandrel: "#4b5b45", fins: "#a5794c" },
  ev2: { win: "ribbon", clad: "brick-buff", tint: BUFF, frame: BRONZE },
  arts: { win: "ribbon", clad: "brick-red", tint: "#a96a52", frame: BRONZE },
  pas: { win: "slots", clad: "brick-red", tint: RED, frame: BRONZE },
  principal: { win: "ribbon", clad: "concrete", tint: CONC, frame: BRONZE },
  science: { win: "curtain", clad: "concrete", tint: CONC, frame: ALU, spandrel: "#5f7685" },
  b2: { win: "ribbon", clad: "concrete", tint: CONC2, frame: ALU },
  b1: { win: "slots", clad: "concrete", tint: CONC, frame: ALU },
  qnc: { win: "curtain", clad: "concrete", tint: CONC, frame: "#3e3a4c", spandrel: "#4a4560", fins: "#a98e63" },
  ec2: { win: "ribbon", clad: "concrete", tint: CONC2, frame: ALU },
  ec4: { win: "ribbon", clad: "concrete", tint: CONC, frame: ALU },
  ech: { win: "ribbon", clad: "brick-buff", tint: TAN, frame: ALU },
  "engineering-5": { win: "curtain", clad: "concrete", tint: CONC, frame: ALU, spandrel: "#33494f" },
  engineering: { win: "curtain", clad: "concrete", tint: CONC, frame: ALU, spandrel: "#2f4650", fins: "#c9ccc6" },
  e6: { win: "curtain", clad: "concrete", tint: CONC, frame: ALU, spandrel: "#3d5860" },
};
export const facadeStyle = (id: string): Style => STYLE[id] ?? { win: "ribbon", clad: "brick-buff", tint: BUFF, frame: BRONZE };
/** Does the building read as dark (light lettering over its door)? */
export const darkFacade = (id: string) => {
  const s = facadeStyle(id);
  return s.win === "curtain" || s.clad === "brick-red" || s.clad === "brick-dark";
};

const PLINTH = 0.6;
const PARAPET = 0.9;
const GROUND = 4.5;

/** Floor lines (top of each floor slab) for a wall of height h: a taller ground floor, the rest even. */
export function floorLines(h: number) {
  const top = h - PARAPET;
  let upper = Math.max(0, Math.round((top - GROUND) / 3.9));
  if (upper && (top - GROUND) / upper < 3.3) upper--;
  const fh = upper ? (top - GROUND) / upper : 0;
  return { lines: [0, ...Array.from({ length: upper }, (_, i) => GROUND + i * fh)], fh, top };
}

/** A small deterministic hash (window blinds, roof plant). */
function hash(s: string, i = 0) {
  let x = 2166136261 ^ i;
  for (let k = 0; k < s.length; k++) x = Math.imul(x ^ s.charCodeAt(k), 16777619);
  x ^= x >>> 13;
  x = Math.imul(x, 0x5bd1e995);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}

/** Which office a pane looks into (atlas column / 4): mostly lit or dim rooms, some dark, a few with the blinds down. */
const office = (r: number) => (r < 0.4 ? 0 : r < 0.66 ? 0.25 : r < 0.9 ? 0.5 : 0.75);
/** Concrete walls, sills and bands are precast panels. */
const PRECAST = "precast" as MatKey;
const surface = (m: MatKey): MatKey => (m === "concrete" ? PRECAST : m);

const P = (f: Face, s: number, t: number, d: number): [number, number, number] => [f.o[0] + f.u[0] * s + f.n[0] * d, t, f.o[2] + f.u[2] * s + f.n[2] * d];
const neg = (v: [number, number, number]): [number, number, number] => [-v[0], -v[1], -v[2]];

/** Wall-local placement of the door: which face and how far along it (from the face's left end). */
function doorOnFace(w: CampusWing, door: Point) {
  const [lx, lz] = toWing(door[0], door[1], w), ex = Math.abs(lx) - w.w / 2, ez = Math.abs(lz) - w.d / 2;
  if (ez >= ex) return lz > 0 ? { face: "front", s: lx + w.w / 2 } : { face: "rear", s: w.w / 2 - lx };
  return lx > 0 ? { face: "right", s: w.d / 2 - lz } : { face: "left", s: lz + w.d / 2 };
}

class Builder {
  readonly acc = new Acc();
  constructor(private readonly id: string) {}
  private pane = 0;

  /**
   * One window opening already cut in the wall: reveals back to the glass,
   * the glass (an office behind it, blinds up or down), mullions, and a sill.
   */
  window(f: Face, h: Hole, depth: number, st: Style, mullions: number, sill: boolean, clad: MatKey, tint: Lin, rows: number[] = []) {
    const { s0, s1, t0, t1 } = h, a = this.acc, d = -depth;
    // Reveals, facing into the opening.
    a.quadOut(clad, P(f, s0, t0, 0), P(f, s1, t0, 0), P(f, s1, t0, d), P(f, s0, t0, d), [[s0, 0], [s1, 0], [s1, depth], [s0, depth]], tint, [0, 1, 0]);
    a.quadOut(clad, P(f, s0, t1, d), P(f, s1, t1, d), P(f, s1, t1, 0), P(f, s0, t1, 0), [[s0, depth], [s1, depth], [s1, 0], [s0, 0]], tint, [0, -1, 0]);
    a.quadOut(clad, P(f, s0, t0, d), P(f, s0, t1, d), P(f, s0, t1, 0), P(f, s0, t0, 0), [[depth, t0], [depth, t1], [0, t1], [0, t0]], tint, f.u);
    a.quadOut(clad, P(f, s1, t0, 0), P(f, s1, t1, 0), P(f, s1, t1, d), P(f, s1, t0, d), [[0, t0], [0, t1], [depth, t1], [depth, t0]], tint, neg(f.u));
    // Glass, pane by pane and floor by floor (each its own office: a hash picks lit, dim, dark or blinds down).
    const n = Math.max(1, mullions), pw = (s1 - s0) / n, frame = lin(st.frame);
    const ts = [t0, ...rows.filter((r) => r > t0 + 0.5 && r < t1 - 0.5), t1];
    for (let i = 0; i < n; i++) {
      const a0 = s0 + i * pw, a1 = a0 + pw;
      for (let j = 0; j < ts.length - 1; j++) {
        const v = office(hash(this.id, this.pane++)), b0 = ts[j], b1 = ts[j + 1];
        a.quadOut("office" as MatKey, P(f, a0, b0, d), P(f, a1, b0, d), P(f, a1, b1, d), P(f, a0, b1, d), [[v + 0.01, 0], [v + 0.24, 0], [v + 0.24, 1], [v + 0.01, 1]], [1, 1, 1], f.n);
      }
      if (i) a.fbox("paint", f, a0 - 0.04, a0 + 0.04, t0, t1, d, d + 0.07, frame, { back: true, top: true, bottom: true });
    }
    // Frame round the opening, and a transom on tall glass.
    a.fbox("paint", f, s0, s1, t0, t0 + 0.07, d, d + 0.07, frame, { back: true });
    a.fbox("paint", f, s0, s1, t1 - 0.07, t1, d, d + 0.07, frame, { back: true });
    if (t1 - t0 > 2.6 && st.win !== "curtain") a.fbox("paint", f, s0, s1, t1 - 0.7, t1 - 0.63, d, d + 0.06, frame, { back: true });
    if (sill) a.fbox(PRECAST, f, s0 - 0.08, s1 + 0.08, t0 - 0.09, t0, -0.02, 0.07, lin("#d6d2c8"), { back: true });
  }

  /** A wall face of length L with its windows (by style), plinth and floor bands. */
  face(f: Face, L: number, h: number, style: Style, door: number | null) {
    const st: Style = { ...style, clad: surface(style.clad) };
    const a = this.acc, tint = lin(st.tint), { lines, fh, top } = floorLines(h);
    const holes: (Hole & { depth: number; mull: number; sill: boolean })[] = [];
    const clearOfDoor = (s0: number, s1: number, t0: number) => door === null || t0 > 3.5 || s1 < door - 3.4 || s0 > door + 3.4;
    /** A run of windows from s0 to s1, split around the door. */
    const run = (s0: number, s1: number, t0: number, t1: number, depth: number, paneW: number, sill: boolean) => {
      const parts: [number, number][] = door !== null && t0 < 3.5 && door + 3.4 > s0 && door - 3.4 < s1 ? [[s0, door - 3.4], [door + 3.4, s1]] : [[s0, s1]];
      for (const [p0, p1] of parts) if (p1 - p0 > 1.2) holes.push({ s0: p0, s1: p1, t0, t1, depth, mull: Math.max(1, Math.round((p1 - p0) / paneW)), sill });
    };
    const margin = Math.min(1.4, L * 0.08);

    if (st.win === "ribbon") {
      lines.forEach((y, k) => {
        if (k === 0 && st.storefront) run(margin, L - margin, PLINTH, GROUND - 0.6, 0.14, 1.8, false);
        else run(margin, L - margin, y + (k ? 0.95 : 1.05), y + (k ? fh : GROUND) - 0.75, 0.16, 1.6, true);
      });
    } else if (st.win === "punched") {
      const n = Math.max(1, Math.floor((L - 2) / 3.1)), step = L / n;
      lines.forEach((y, k) => {
        for (let i = 0; i < n; i++) {
          const c = step * (i + 0.5), s0 = c - 0.8, s1 = c + 0.8, t0 = y + (k ? 0.9 : 1.0);
          if (clearOfDoor(s0, s1, t0)) holes.push({ s0, s1, t0, t1: t0 + 2.0, depth: 0.2, mull: 2, sill: true });
        }
      });
    } else if (st.win === "slots") {
      const n = Math.max(1, Math.floor((L - 2) / 2.4)), step = L / n;
      lines.forEach((y, k) => {
        for (let i = 0; i < n; i++) {
          const c = step * (i + 0.5), s0 = c - 0.6, s1 = c + 0.6, t0 = y + (k ? 0.45 : 0.9);
          if (clearOfDoor(s0, s1, t0)) holes.push({ s0, s1, t0, t1: y + (k ? fh : GROUND) - 0.45, depth: 0.45, mull: 1, sill: false });
        }
      });
    } else if (st.win === "curtain") {
      // Glass between corner piers: the ground floor (opened round the door), then one opening from the
      // first floor slab to the parapet.
      if (lines.length > 1) {
        run(0.5, L - 0.5, PLINTH, lines[1] - 0.55, 0.1, 1.5, false);
        holes.push({ s0: 0.5, s1: L - 0.5, t0: lines[1] + 0.35, t1: top - 0.15, depth: 0.1, mull: Math.max(1, Math.round((L - 1) / 1.5)), sill: false });
      } else run(0.5, L - 0.5, PLINTH, top - 0.15, 0.1, 1.5, false);
    } else if (st.win === "fins") {
      const n = Math.max(1, Math.floor(L / 3.2)), step = L / n;
      lines.forEach((y, k) => {
        for (let i = 0; i < n; i++) {
          const s0 = step * i + 0.35, s1 = step * (i + 1) - 0.35, t0 = y + (k ? 0.6 : 0.9);
          if (clearOfDoor(s0, s1, t0)) holes.push({ s0, s1, t0, t1: y + (k ? fh : GROUND) - 0.35, depth: 0.12, mull: 1, sill: false });
        }
      });
    } else if (st.win === "hall") {
      // Brick to 5 m with tall windows, ribbed metal above, a clerestory under the eaves.
      const n = Math.max(1, Math.floor((L - 4) / 6)), step = L / n;
      for (let i = 0; i < n; i++) {
        const c = step * (i + 0.5), s0 = c - 1.4, s1 = c + 1.4;
        if (clearOfDoor(s0, s1, 0.9)) holes.push({ s0, s1, t0: 0.9, t1: 3.9, depth: 0.18, mull: 2, sill: true });
      }
      run(1.5, L - 1.5, top - 3.1, top - 1.0, 0.12, 2.0, false);
    }

    // The wall itself, with the openings cut out (the hall: brick below, metal above).
    if (st.win === "hall") {
      a.wall(st.clad, f, 0, L, PLINTH, 5, holes, tint);
      a.wall("paint", f, 0, L, 5, h, holes, lin("#9aa2a5"));
      for (let s = 0.6; s < L; s += 0.6) a.fbox("paint", f, s - 0.05, s + 0.05, 5.15, top - 3.2, 0, 0.05, lin("#8d9598"), { back: true, bottom: true, top: true });
      a.fbox("paint", f, 0, L, 4.9, 5.15, 0, 0.12, lin("#7c8487"), { back: true });
    } else a.wall(st.clad, f, 0, L, PLINTH, h, holes, tint);
    const rows = st.win === "curtain" ? lines.slice(1).flatMap((y) => [y - 0.55, y + 0.35]) : [];
    for (const hl of holes) this.window(f, hl, hl.depth, st, hl.mull, hl.sill, st.win === "hall" && hl.t0 > 5 ? "paint" : st.clad, st.win === "hall" && hl.t0 > 5 ? lin("#9aa2a5") : tint, rows);

    // Plinth: a band of dark stone round the foot of the wall.
    a.wall("stone-dark", f, 0, L, 0, PLINTH, holes, lin("#9b968c"), 0.03);
    a.fbox(PRECAST, f, 0, L, PLINTH - 0.04, PLINTH + 0.04, 0, 0.06, lin("#cfcbc1"), { back: true });

    // Floor bands where the slab meets the wall (not across a curtain wall's glass: its transoms do that).
    if (st.win === "ribbon" || st.win === "punched" || st.win === "slots")
      for (let k = 1; k < lines.length; k++) a.fbox(PRECAST, f, 0, L, lines[k] - 0.18, lines[k] + 0.14, 0, st.win === "slots" ? 0.14 : 0.05, lin(st.clad === PRECAST ? "#d8d4ca" : "#cdc8bd"), { back: true });

    if (st.win === "curtain") {
      const frame = lin(st.frame), sp = lin(st.spandrel ?? "#4a5a62");
      // Spandrel panels and transoms at every floor, in front of the glass.
      for (let k = 1; k < lines.length; k++) {
        a.fbox("paint", f, 0.5, L - 0.5, lines[k] - 0.55, lines[k] + 0.35, -0.1, -0.07, sp, { back: true });
        a.fbox("paint", f, 0.5, L - 0.5, lines[k] - 0.6, lines[k] - 0.52, -0.1, 0.02, frame, { back: true });
        a.fbox("paint", f, 0.5, L - 0.5, lines[k] + 0.33, lines[k] + 0.41, -0.1, 0.02, frame, { back: true });
      }
      // Sun fins on some buildings.
      if (st.fins) for (let s = 1.6; s < L - 1; s += 3) a.fbox("paint", f, s - 0.12, s + 0.12, PLINTH + 0.4, top - 0.3, 0, 0.55, lin(st.fins), { back: true });
    }
    if (st.win === "fins")
      for (let i = 0; i <= Math.floor(L / 3.2); i++) {
        const s = Math.min(L - 0.22, Math.max(0.22, (L / Math.max(1, Math.floor(L / 3.2))) * i));
        a.fbox(st.clad, f, s - 0.22, s + 0.22, PLINTH, h - 0.2, 0, 0.5, tint, { back: true });
      }

    // Parapet: inner face, and a metal coping along the top.
    const inner: Face = { o: P(f, L - 0.3, 0, -0.3), u: neg(f.u), v: [0, 1, 0], n: neg(f.n) };
    a.rect(st.win === "hall" ? "paint" : st.clad, inner, 0, L - 0.6, h - PARAPET, h, 0, st.win === "hall" ? lin("#9aa2a5") : tint);
    a.fbox("paint", f, -0.06, L + 0.06, h, h + 0.12, -0.36, 0.06, lin("#b5b8b4"));
  }

  /** The roof: membrane inside the parapet, a penthouse, air handlers and a hatch. */
  roof(w: number, d: number, h: number, wingIndex: number) {
    const a = this.acc, y = h - PARAPET, x0 = -w / 2 + 0.3, x1 = w / 2 - 0.3, z0 = -d / 2 + 0.3, z1 = d / 2 - 0.3;
    a.floor("concrete", [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], y, lin("#8d8f8c"));
    const r = (k: number) => hash(this.id + wingIndex, 1000 + k);
    const taken: [number, number, number, number][] = [[w * 0.3 - 1.5, -d * 0.3 - 1.5, w * 0.3 + 1.5, -d * 0.3 + 1.5]];
    const free = (ax: number, az: number, bx: number, bz: number) => !taken.some(([cx, cz, dx, dz]) => ax < dx && bx > cx && az < dz && bz > cz);
    if (w * d > 380) {
      const pw = Math.min(16, w * 0.32), pd = Math.min(11, d * 0.28), px = (r(0) - 0.5) * Math.max(0, w - pw - 4), pz = (r(1) - 0.5) * Math.max(0, d - pd - 4);
      taken.push([px - pw / 2 - 1, pz - pd / 2 - 1, px + pw / 2 + 1, pz + pd / 2 + 1]);
      a.box("paint", px - pw / 2, y, pz - pd / 2, px + pw / 2, y + 3.4, pz + pd / 2, lin("#a7aba5"), { bottom: true });
      a.box("paint", px - pw / 2 - 0.15, y + 3.4, pz - pd / 2 - 0.15, px + pw / 2 + 0.15, y + 3.6, pz + pd / 2 + 0.15, lin("#8f938e"), { bottom: true });
      // Louvres on the long sides.
      for (let k = 0; k < 6; k++) {
        const ly = y + 0.8 + k * 0.38;
        a.box("paint", px - pw * 0.35, ly, pz + pd / 2, px + pw * 0.35, ly + 0.14, pz + pd / 2 + 0.06, lin("#5c615f"), { bottom: true });
        a.box("paint", px - pw * 0.35, ly, pz - pd / 2 - 0.06, px + pw * 0.35, ly + 0.14, pz - pd / 2, lin("#5c615f"), { bottom: true });
      }
    }
    // Air handlers: boxes with a dark fan grille on top.
    const units = Math.min(4, Math.floor((w * d) / 220));
    for (let k = 0; k < units; k++) {
      const ux = (r(10 + k) - 0.5) * (w - 6), uz = (r(20 + k) - 0.5) * (d - 6), sx = 1.8 + r(30 + k) * 1.4, sz = 1.4 + r(40 + k);
      if (!free(ux - sx / 2 - 0.5, uz - sz / 2 - 0.5, ux + sx / 2 + 0.5, uz + sz / 2 + 0.5)) continue;
      taken.push([ux - sx / 2, uz - sz / 2, ux + sx / 2, uz + sz / 2]);
      a.box("paint", ux - sx / 2, y, uz - sz / 2, ux + sx / 2, y + 1.5, uz + sz / 2, lin("#c9ccc6"), { bottom: true });
      a.floor("paint", [[ux - sx * 0.3, uz + sz * 0.3], [ux + sx * 0.3, uz + sz * 0.3], [ux + sx * 0.3, uz - sz * 0.3], [ux - sx * 0.3, uz - sz * 0.3]], y + 1.52, lin("#30353a"));
    }
    if (w * d > 150) a.box("paint", w * 0.3 - 0.6, y, -d * 0.3 - 0.6, w * 0.3 + 0.6, y + 0.7, -d * 0.3 + 0.6, lin("#9a9e99"), { bottom: true });
  }
}

/** One wing, in its own frame (centred, +z its "front"). */
function buildWing(b: CampusBuilding, w: CampusWing, wingIndex: number) {
  const st = facadeStyle(b.id), bld = new Builder(b.id + wingIndex);
  const faces = bodyFaces(-w.w / 2, w.w / 2, -w.d / 2, w.d / 2);
  const door = wingIndex === 0 ? doorOnFace(w, b.door) : null;
  for (const [name, f] of Object.entries(faces)) bld.face(f, name === "front" || name === "rear" ? w.w : w.d, w.h, st, door && door.face === name ? door.s : null);
  bld.roof(w.w, w.d, w.h, wingIndex);
  const m = new THREE.Matrix4().makeRotationY(-w.rot).setPosition(w.c[0], 0, w.c[1]);
  return bld.acc.toGeometries(m) as Map<FacadeMat, THREE.BufferGeometry>;
}

/** Every campus building's facades, roofs and roof plant: one geometry per material. */
export function buildCampusFacades(buildings: CampusBuilding[]): Map<FacadeMat, THREE.BufferGeometry> {
  const parts = new Map<FacadeMat, THREE.BufferGeometry[]>();
  for (const b of buildings)
    b.wings.forEach((w, i) => {
      for (const [k, g] of buildWing(b, w, i)) {
        if (!parts.has(k)) parts.set(k, []);
        parts.get(k)!.push(g);
      }
    });
  const out = new Map<FacadeMat, THREE.BufferGeometry>();
  for (const [k, gs] of parts) {
    const g = mergeGeometries(gs, false);
    for (const x of gs) x.dispose();
    if (g) {
      g.computeBoundingSphere();
      out.set(k, g);
    }
  }
  return out;
}

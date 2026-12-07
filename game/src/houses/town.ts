import { Acc, face, lin, WHITE, type Face, type Hole, type Lin } from "./builder";
import type { Clad, TownDesign } from "./designs";
import { mirrorX } from "./single";

/**
 * One unit of a Perfect Townhome block (freehold, two storeys): brick or
 * siding below with a single garage and the entry under a porch roof that
 * runs the length of the block, siding above in colours that alternate unit
 * by unit, front gables on the end units (and every third one between), and
 * a ridge parallel to the street. Units are drawn one per lot so each can be
 * at its own construction stage; party walls are only drawn at block ends.
 */

export interface TownFit {
  W: number;
  D: number;
  gW: number;
  garageSide: "left" | "right";
  /** Position in the block, left to right as seen from the street. */
  index: number;
  count: number;
}

const BASE = 0.45;
const H1 = BASE + 2.95;
const H2 = H1 + 2.7;
const PITCH = 0.5;

const tint = (c: Clad): Lin => (c.c ? lin(c.c) : WHITE);

function win(acc: Acc, f: Face, s0: number, s1: number, t0: number, t1: number, frame: Lin, trim: Lin, lod: 0 | 1, panes = 1): Hole {
  if (lod > 0) {
    acc.rect("paint", f, s0 - 0.05, s1 + 0.05, t0 - 0.05, t1 + 0.05, 0.006, frame);
    acc.rect("glass", f, s0 + 0.04, s1 - 0.04, t0 + 0.04, t1 - 0.04, 0.012, WHITE);
    return { s0, s1, t0, t1 };
  }
  const r = 0.1;
  acc.fbox("paint", f, s0 - 0.001, s0 + 0.001, t0, t1, -r, 0, frame);
  acc.fbox("paint", f, s1 - 0.001, s1 + 0.001, t0, t1, -r, 0, frame);
  acc.fbox("paint", f, s0, s1, t1 - 0.001, t1 + 0.001, -r, 0, frame, { back: true });
  acc.rect("glass", f, s0, s1, t0, t1, -r + 0.02, WHITE);
  const fd0 = -r + 0.015, fd1 = -r + 0.07, fw = 0.055;
  acc.fbox("paint", f, s0, s1, t0, t0 + fw, fd0, fd1, frame, { back: true });
  acc.fbox("paint", f, s0, s1, t1 - fw, t1, fd0, fd1, frame, { back: true });
  acc.fbox("paint", f, s0, s0 + fw, t0, t1, fd0, fd1, frame, { back: true });
  acc.fbox("paint", f, s1 - fw, s1, t0, t1, fd0, fd1, frame, { back: true });
  for (let k = 1; k < panes; k++) {
    const s = s0 + ((s1 - s0) * k) / panes;
    acc.fbox("paint", f, s - 0.03, s + 0.03, t0, t1, fd0, fd1, frame, { back: true });
  }
  const cc = lin("#e6e0d3");
  acc.rect("paint", f, s0 + fw, s0 + fw + (s1 - s0) * 0.2, t0 + fw, t1 - fw, -r + 0.024, cc);
  acc.rect("paint", f, s1 - fw - (s1 - s0) * 0.2, s1 - fw, t0 + fw, t1 - fw, -r + 0.024, cc);
  acc.fbox("paint", f, s0 - 0.12, s1 + 0.12, t1, t1 + 0.16, 0, 0.04, trim, { back: true });
  acc.fbox("paint", f, s0 - 0.07, s1 + 0.07, t0 - 0.07, t0, -0.02, 0.07, trim);
  return { s0, s1, t0, t1 };
}

export function buildTownUnit(acc: Acc, d: TownDesign, fit: TownFit, opt: { lod: 0 | 1; seed: number }) {
  const { W, D, gW, lod } = { ...fit, lod: opt.lod };
  const mirror = fit.garageSide === "left";
  // Block ends, in this unit's canonical frame (garage on the right).
  const endL = mirror ? fit.index === fit.count - 1 : fit.index === 0;
  const endR = mirror ? fit.index === 0 : fit.index === fit.count - 1;
  const x0 = -W / 2, x1 = W / 2;
  const frame = lin(d.frame), trim = lin(d.trim), roof = lin(d.roof);
  const upper = d.uppers[fit.index % d.uppers.length];
  const lower = d.lower;
  const concrete = lin("#b9b6b0");
  const front = face([x0, 0, D], [1, 0, 0], [0, 0, 1]);

  // Lower: garage on the right, entry and a slim window on the left.
  const dw = Math.min(2.75, gW - 0.5);
  const gs0 = W - gW + (gW - dw) / 2, gs1 = gs0 + dw;
  const gCol = lin(d.garage.color);
  const gdd = lod > 0 ? 0.01 : -0.14;
  acc.rect("paint", front, gs0, gs1, 0, 2.3, gdd, gCol);
  for (let k = 0; k < 4; k++) acc.rect("glass", front, gs0 + 0.12 + (k * (dw - 0.24)) / 4 + 0.05, gs0 + 0.12 + ((k + 1) * (dw - 0.24)) / 4 - 0.05, 1.85, 2.12, gdd + 0.004, WHITE);
  if (lod === 0) {
    const dark: Lin = [gCol[0] * 0.65, gCol[1] * 0.65, gCol[2] * 0.65];
    for (let k = 1; k < 4; k++) acc.rect("paint", front, gs0, gs1, (2.3 * k) / 4 - 0.012, (2.3 * k) / 4 + 0.012, gdd + 0.002, dark);
    if (d.garage.style === "raised")
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) acc.fbox("paint", front, gs0 + 0.1 + (k * (dw - 0.2)) / 4 + 0.05, gs0 + 0.1 + ((k + 1) * (dw - 0.2)) / 4 - 0.05, (2.3 * r) / 4 + 0.1, (2.3 * (r + 1)) / 4 - 0.1, gdd, gdd + 0.015, gCol, { back: true });
    acc.fbox("paint", front, gs0 - 0.001, gs0 + 0.001, 0, 2.3, gdd, 0, frame);
    acc.fbox("paint", front, gs1 - 0.001, gs1 + 0.001, 0, 2.3, gdd, 0, frame);
    acc.fbox("paint", front, gs0, gs1, 2.3 - 0.001, 2.3 + 0.001, gdd, 0, frame, { back: true });
    acc.fbox("paint", front, gs0 - 0.12, gs1 + 0.12, 2.3, 2.45, 0, 0.03, trim, { back: true });
  }
  const doorS = 0.75;
  const doorCol = lin(d.door);
  const ddd = lod > 0 ? 0.01 : -0.15;
  acc.rect("paint", front, doorS, doorS + 0.95, BASE, BASE + 2.2, ddd, doorCol);
  acc.rect("glass", front, doorS + 0.2, doorS + 0.75, BASE + 1.0, BASE + 2.0, ddd + 0.005, WHITE);
  const holes: Hole[] = [{ s0: gs0, s1: gs1, t0: 0, t1: 2.3 }, { s0: doorS, s1: doorS + 0.95, t0: BASE, t1: BASE + 2.2 }];
  if (lod === 0) {
    acc.fbox("paint", front, doorS - 0.001, doorS + 0.001, BASE, BASE + 2.2, ddd, 0, frame);
    acc.fbox("paint", front, doorS + 0.949, doorS + 0.951, BASE, BASE + 2.2, ddd, 0, frame);
    acc.fbox("paint", front, doorS, doorS + 0.95, BASE + 2.199, BASE + 2.201, ddd, 0, frame, { back: true });
    acc.fbox("paint", front, doorS - 0.12, doorS + 1.07, BASE + 2.2, BASE + 2.34, 0, 0.03, trim, { back: true });
  }
  holes.push(win(acc, front, doorS + 1.3, doorS + 1.85, BASE + 0.7, BASE + 2.2, frame, trim, lod));
  acc.wall(lower.m, front, 0, W, 0, H1, lod === 0 ? holes : [], tint(lower));
  acc.fbox("concrete", front, 0, gs0 - 0.2, 0, BASE, -0.02, 0.02, concrete, { back: true });

  // Upper: two windows, siding in this unit's colour.
  const uh: Hole[] = [win(acc, front, 0.9, 2.5, H1 + 0.75, H1 + 2.2, frame, trim, lod, 2), win(acc, front, W - 2.6, W - 1.0, H1 + 0.75, H1 + 2.2, frame, trim, lod, 2)];
  acc.wall(upper.m, front, 0, W, H1, H2, lod === 0 ? uh : [], tint(upper));
  if (lod === 0 && upper.batten) for (let s = 0.2; s < W; s += 0.4) {
    if (uh.some((h) => s > h.s0 - 0.05 && s < h.s1 + 0.05)) {
      for (const h of uh.filter((h) => s > h.s0 - 0.05 && s < h.s1 + 0.05)) {
        acc.fbox(upper.m, front, s - 0.03, s + 0.03, H1, h.t0 - 0.1, 0, 0.025, tint(upper), { back: true });
        acc.fbox(upper.m, front, s - 0.03, s + 0.03, h.t1 + 0.2, H2, 0, 0.025, tint(upper), { back: true });
      }
    } else acc.fbox(upper.m, front, s - 0.03, s + 0.03, H1, H2, 0, 0.025, tint(upper), { back: true });
  }
  // Coach light and porch: a shed roof the length of the block, a white column on the entry side.
  if (lod === 0) {
    acc.fbox("paint", front, gs0 - 0.4, gs0 - 0.22, 1.7, 2.06, 0, 0.12, lin("#17181a"));
    acc.fbox("glass", front, gs0 - 0.38, gs0 - 0.24, 1.76, 2.0, 0.02, 0.122, WHITE, { back: true });
  }
  const pd = 1.45;
  const yh = H1 + 0.25, yl = yh - pd * 0.35;
  acc.roofPlane("roof", [[x0, yl, D + pd], [x1, yl, D + pd], [x1, yh, D], [x0, yh, D]], [1, 0, 0], roof);
  acc.beam("paint", [x0, yl - 0.1, D + pd], [x1, yl - 0.1, D + pd], [0, 0, 1], 0.05, 0.22, trim);
  acc.quadOut("paint", [x0, yl - 0.2, D], [x1, yl - 0.2, D], [x1, yl - 0.2, D + pd], [x0, yl - 0.2, D + pd], [[0, 0], [1, 0], [1, 1], [0, 1]], lin("#e8e5de"), [0, -1, 0]);
  acc.box("concrete", x0 + 0.2, 0, D, x0 + 2.6, BASE - 0.02, D + pd, concrete, { bottom: true });
  acc.box("concrete", x0 + 0.65, 0, D + pd, x0 + 2.15, (BASE - 0.02) / 2, D + pd + 0.32, concrete, { bottom: true });
  acc.box("paint", x0 + 0.06, BASE - 0.02, D + pd - 0.3, x0 + 0.26, yl - 0.2, D + pd - 0.1, trim);
  if (endR) acc.box("paint", x1 - 0.26, 0, D + pd - 0.3, x1 - 0.06, yl - 0.2, D + pd - 0.1, trim);

  // Main roof: ridge along the street; front gable on end units and every third one.
  const o = 0.4;
  const y0 = H2 - o * PITCH, zc = D / 2, yr = H2 + (D / 2) * PITCH;
  const X0 = endL ? x0 - 0.3 : x0, X1 = endR ? x1 + 0.3 : x1;
  acc.roofPlane("roof", [[X0, y0, D + o], [X1, y0, D + o], [X1, yr, zc], [X0, yr, zc]], [1, 0, 0], roof);
  acc.roofPlane("roof", [[X1, y0, -o], [X0, y0, -o], [X0, yr, zc], [X1, yr, zc]], [-1, 0, 0], roof);
  acc.beam("paint", [X0, y0 - 0.1, D + o], [X1, y0 - 0.1, D + o], [0, 0, 1], 0.04, 0.22, trim);
  acc.beam("paint", [X0, y0 - 0.1, -o], [X1, y0 - 0.1, -o], [0, 0, -1], 0.04, 0.22, trim);
  acc.quadOut("paint", [X0, y0 - 0.2, D], [X1, y0 - 0.2, D], [X1, y0 - 0.2, D + o], [X0, y0 - 0.2, D + o], [[0, 0], [1, 0], [1, 1], [0, 1]], trim, [0, -1, 0]);
  if (lod === 0) acc.beam("paint", [X0, y0 - 0.06, D + o + 0.08], [X1, y0 - 0.06, D + o + 0.08], [0, 0, 1], 0.12, 0.12, trim);
  const gable = fit.index === 0 || fit.index === fit.count - 1 || fit.index % 3 === 1;
  if (gable) {
    // At most about 6.5 m across, so its ridge never rises above the main roof's.
    const gp = 0.95, half = Math.min(W / 2 - 0.3, ((D / 2) * PITCH) / gp), xm = 0;
    const gy0 = H2 - 0.3 * gp, gyr = H2 + half * gp, Zf = D + 0.3;
    const zb = Math.max(1, D - (half * gp) / PITCH - 1);
    acc.roofPlane("roof", [[-half - 0.3, gy0, Zf], [-half - 0.3, gy0, zb], [xm, gyr, zb], [xm, gyr, Zf]], [0, 0, -1], roof);
    acc.roofPlane("roof", [[half + 0.3, gy0, zb], [half + 0.3, gy0, Zf], [xm, gyr, Zf], [xm, gyr, zb]], [0, 0, 1], roof);
    acc.triOut(d.gable.m, [-half, H2, D], [half, H2, D], [xm, gyr, D], [-half, H2], [half, H2], [xm, gyr], tint(d.gable), [0, 0, 1]);
    acc.beam("paint", [-half - 0.3, gy0 - 0.1, Zf], [xm, gyr - 0.1, Zf], [0, 0, 1], 0.05, 0.24, trim);
    acc.beam("paint", [xm, gyr - 0.1, Zf], [half + 0.3, gy0 - 0.1, Zf], [0, 0, 1], 0.05, 0.24, trim);
  }

  // Rear wall, and side walls at the ends of the block.
  const rear = face([x1, 0, 0], [-1, 0, 0], [0, 0, -1]);
  const rh = [win(acc, rear, 1.0, 2.4, H1 + 0.8, H1 + 2.2, frame, trim, lod, 2), win(acc, rear, W - 2.4, W - 1.0, H1 + 0.8, H1 + 2.2, frame, trim, lod, 2)];
  acc.rect("glass", rear, W - 3.4, W - 1.2, BASE, BASE + 2.1, lod > 0 ? 0.01 : -0.08, WHITE);
  acc.wall(upper.m, rear, 0, W, BASE, H2, lod === 0 ? [...rh, { s0: W - 3.4, s1: W - 1.2, t0: BASE, t1: BASE + 2.1 }] : [], tint(upper));
  acc.fbox("concrete", rear, 0, W, 0, BASE, -0.02, 0.02, concrete, { back: true });
  for (const [isEnd, x, out] of [[endL, x0, -1], [endR, x1, 1]] as const) {
    if (!isEnd) continue;
    const f = out < 0 ? face([x, 0, 0], [0, 0, 1], [-1, 0, 0]) : face([x, 0, D], [0, 0, -1], [1, 0, 0]);
    // End units get side windows: two upstairs, one down (s runs back to front on the left, front to back on the right).
    const at = (k: number) => (out < 0 ? D * k : D * (1 - k));
    const side = [at(0.3), at(0.62)].map((c) => win(acc, f, c - 0.55, c + 0.55, H1 + 0.8, H1 + 2.2, frame, trim, lod));
    side.push(win(acc, f, at(0.45) - 0.55, at(0.45) + 0.55, BASE + 0.9, BASE + 2.3, frame, trim, lod));
    // The distant version paints the windows on (no holes), like the other walls.
    acc.wall(upper.m, f, 0, D, BASE, H2, lod === 0 ? side : [], tint(upper));
    acc.fbox("concrete", f, 0, D, 0, BASE, -0.02, 0.02, concrete, { back: true });
    const sF: [number, number] = out < 0 ? [D - 0.6, D] : [0, 0.6];
    acc.wall(lower.m, f, sF[0], sF[1], 0.3, H1, [], tint(lower));
    // Gable end of the main roof.
    acc.triOut(upper.m, [x, H2, 0], [x, H2, D], [x, yr, zc], [0, H2], [D, H2], [zc, yr], tint(upper), [out, 0, 0]);
    const X = out < 0 ? X0 : X1;
    acc.beam("paint", [X, y0 - 0.1, D + o], [X, yr - 0.1, zc], [out, 0, 0], 0.04, 0.22, trim);
    acc.beam("paint", [X, yr - 0.1, zc], [X, y0 - 0.1, -o], [out, 0, 0], 0.04, 0.22, trim);
  }
  if (mirror) mirrorX(acc);
}

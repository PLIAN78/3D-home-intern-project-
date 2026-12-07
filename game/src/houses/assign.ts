import * as THREE from "three";
import type { Lot } from "@/lib/models/community";
import { placeholderFor } from "@/lib/geometry/placeholderHouse";
import { productSpec } from "@/lib/geometry/productMassing";
import { placeholderScale } from "@/lib/geometry/siteGeometry";
import { SINGLES, TOWNS, type SingleDesign, type TownDesign } from "./designs";
import type { Fit } from "./single";
import type { TownFit } from "./town";

/**
 * Which Caivan home stands on each lot, fitted to the lot's footprint and
 * placed exactly where the old massing model stood (so driveways, collision
 * and the construction stages still line up).
 *
 * Singles cycle through The Conservancy's elevations so that no two houses
 * within two lots of each other on a street side share one (builders' "no
 * repeats" rule). Townhome lots are grouped into blocks of up to six along the
 * street, garages paired the way the Perfect Townhome blocks are.
 */

export type HousePlan =
  | { kind: "single"; lot: Lot; design: SingleDesign; fit: Fit; matrix: THREE.Matrix4 }
  | { kind: "town"; lot: Lot; design: TownDesign; fit: TownFit; matrix: THREE.Matrix4 };

const hash = (s: string) => {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
};

/** Plan space → world for a lot (Home Studio's lot transform, with the house's front on the setback line). */
function lotMatrix(lot: Lot, keepWidth: boolean) {
  const g = placeholderFor(lot);
  const [sx, , sz] = placeholderScale(lot);
  const frontLocalZ = lot.depth / 2 - lot.frontSetback;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...lot.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...lot.rotation)), new THREE.Vector3(1, 1, 1));
  const off = new THREE.Matrix4().makeTranslation(keepWidth ? 0 : -g.planCentre.x * sx, 0, frontLocalZ - g.frontY * sz);
  return m.multiply(off).multiply(new THREE.Matrix4().makeScale(keepWidth ? 1 : sx, 1, sz));
}

/** Rows of lots along a street side, ordered left to right as seen from the street. */
function rows(lots: Lot[]) {
  const byRow = new Map<string, Lot[]>();
  // A lot faces local +z: lots on one street side share the rotation and the distance along that facing.
  const depth = (l: Lot) => l.position[0] * Math.sin(l.rotation[1]) + l.position[2] * Math.cos(l.rotation[1]);
  const along = (l: Lot) => l.position[0] * Math.cos(l.rotation[1]) - l.position[2] * Math.sin(l.rotation[1]);
  for (const l of lots) {
    const k = `${Math.round(l.rotation[1] * 100)}:${Math.round(depth(l))}`;
    let r = byRow.get(k);
    if (!r) byRow.set(k, (r = []));
    r.push(l);
  }
  for (const r of byRow.values()) r.sort((a, b) => along(a) - along(b));
  return [...byRow.values()];
}

const planCache = new Map<string, HousePlan>();

/**
 * Townhome lots that are one unit wide, so the units stand wall to wall across
 * them (Caivan Ridge's townhome streets). The V6 suburbs instead put a single
 * 9 m townhome on a 20 m lot: that one is drawn at its own width, standing on
 * its own, where the old massing model stood.
 */
export function attachedTown(lot: Lot) {
  const spec = productSpec(lot);
  return (spec?.kind === "town" || spec?.kind === "stacked") && lot.width <= spec.width + 1;
}

export function housePlans(lots: Lot[]): Map<string, HousePlan> {
  const out = new Map<string, HousePlan>();
  const singles: Lot[] = [];
  const towns: Lot[] = [];
  const standalone: Lot[] = [];
  for (const l of lots) {
    const kind = productSpec(l)?.kind;
    (kind === "town" || kind === "stacked" ? (attachedTown(l) ? towns : standalone) : singles).push(l);
  }

  // A townhome alone on a wide lot: its product's width, garage on the driveway's side.
  for (const lot of standalone) {
    let plan = planCache.get(lot.id);
    if (!plan) {
      const spec = productSpec(lot)!;
      const fit: TownFit = { W: spec.width, D: spec.depth, gW: 3.6, garageSide: lot.placeholder.garageSide, index: 0, count: 1 };
      plan = { kind: "town", lot, design: TOWNS[hash(lot.id) % TOWNS.length], fit, matrix: lotMatrix(lot, true) };
      planCache.set(lot.id, plan);
    }
    out.set(lot.id, plan);
  }

  for (const row of rows(singles)) {
    const recent: number[] = [];
    for (const lot of row) {
      let plan = planCache.get(lot.id);
      if (!plan) {
        const spec = productSpec(lot);
        const g = placeholderFor(lot);
        let k = hash(lot.id) % SINGLES.length;
        while (recent.includes(k)) k = (k + 1) % SINGLES.length;
        const fit: Fit = {
          W: spec?.width ?? g.planSize.width,
          D: spec ? spec.depth : g.planSize.depth - 1.2,
          gW: spec?.garageCars === 1 ? 3.6 : 6.1,
          gProject: 1.2,
          garageSide: lot.placeholder.garageSide,
        };
        plan = { kind: "single", lot, design: SINGLES[k], fit, matrix: lotMatrix(lot, false) };
        planCache.set(lot.id, plan);
      }
      if (plan.kind === "single") {
        recent.push(SINGLES.indexOf(plan.design));
        if (recent.length > 2) recent.shift();
      }
      out.set(lot.id, plan);
    }
  }

  for (const row of rows(towns)) {
    // Split the row into blocks: at gaps, and every six units.
    const blocks: Lot[][] = [];
    let cur: Lot[] = [];
    for (const lot of row) {
      const prev = cur[cur.length - 1];
      const gap = prev ? Math.hypot(lot.position[0] - prev.position[0], lot.position[2] - prev.position[2]) : 0;
      if (prev && (gap > lot.width * 1.3 || cur.length >= 6)) {
        blocks.push(cur);
        cur = [];
      }
      cur.push(lot);
    }
    if (cur.length) blocks.push(cur);
    for (const block of blocks) {
      const design = TOWNS[hash(block[0].id) % TOWNS.length];
      block.forEach((lot, index) => {
        let plan = planCache.get(lot.id);
        if (!plan) {
          const spec = productSpec(lot);
          const fit: TownFit = { W: lot.width, D: spec?.depth ?? 12.5, gW: 3.6, garageSide: index % 2 ? "left" : "right", index, count: block.length };
          plan = { kind: "town", lot, design, fit, matrix: lotMatrix(lot, true) };
          planCache.set(lot.id, plan);
        }
        out.set(lot.id, plan);
      });
    }
  }
  return out;
}

/** Variant key: houses with the same key have identical geometry (before placement). */
export function variantKey(p: HousePlan, state: string, lod: number) {
  return p.kind === "single"
    ? `s:${p.design.id}:${p.fit.W}:${p.fit.D}:${p.fit.gW}:${p.fit.garageSide}:${state}:${lod}`
    : `t:${p.design.id}:${p.fit.W}:${p.fit.D}:${p.fit.index}:${p.fit.count}:${p.fit.garageSide}:${state}:${lod}`;
}

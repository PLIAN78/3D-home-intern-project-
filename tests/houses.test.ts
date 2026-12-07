import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Acc } from "../game/src/houses/builder";
import { SINGLES, TOWNS } from "../game/src/houses/designs";
import { buildSingle, gardenSpots } from "../game/src/houses/single";
import { buildTownUnit } from "../game/src/houses/town";
import { attachedTown, housePlans } from "../game/src/houses/assign";
import { productSpec } from "../lib/geometry/productMassing";
import { CAIVAN_RIDGE, houseBox } from "../game/src/world/map";
import textures from "../game/src/render/textures.json";

const FIT = { W: 15.25, D: 15, gW: 6.1, gProject: 1.2, garageSide: "right" as const };

/** Triangles whose stored normal disagrees with their winding. */
function badNormals(a: Acc) {
  let bad = 0;
  for (const b of a.parts.values())
    for (let t = 0; t < b.p.length; t += 9) {
      const p = b.p;
      const e1 = [p[t + 3] - p[t], p[t + 4] - p[t + 1], p[t + 5] - p[t + 2]];
      const e2 = [p[t + 6] - p[t], p[t + 7] - p[t + 1], p[t + 8] - p[t + 2]];
      const g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const l = Math.hypot(g[0], g[1], g[2]);
      if (l < 1e-9) continue;
      if ((g[0] * b.n[t] + g[1] * b.n[t + 1] + g[2] * b.n[t + 2]) / l < 0.5) bad++;
    }
  return bad;
}
const tris = (a: Acc) => [...a.parts.values()].reduce((s, b) => s + b.p.length / 9, 0);

describe("Caivan elevations", () => {
  it("covers The Conservancy's 42′ and 50′ singles and the Perfect Townhome", () => {
    expect(SINGLES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(SINGLES.map((d) => d.name))).toEqual(new Set(["The Chesley", "The Newbury", "The Paisley", "The Copperstone", "The Ironridge", "The Stonehaven"]));
    expect(TOWNS.map((t) => t.elevation)).toEqual(["A", "B"]);
  });

  it("builds every elevation, both garage sides, near and far, with outward faces", () => {
    for (const side of ["right", "left"] as const)
      for (const d of SINGLES) {
        const near = new Acc(), far = new Acc();
        buildSingle(near, d, { ...FIT, garageSide: side }, { lod: 0, seed: 1 });
        buildSingle(far, d, { ...FIT, garageSide: side }, { lod: 1, seed: 1 });
        expect(badNormals(near), `${d.id} ${side}`).toBe(0);
        expect(badNormals(far), `${d.id} ${side} far`).toBe(0);
        expect(tris(near), d.id).toBeGreaterThan(1500);
        expect(tris(near), d.id).toBeLessThan(6000);
        expect(tris(far), d.id).toBeLessThan(800);
        expect(near.parts.has("glass") && near.parts.has("roof") && near.parts.has("paint"), d.id).toBe(true);
      }
    for (let u = 0; u < 4; u++) {
      const a = new Acc();
      buildTownUnit(a, TOWNS[u % 2], { W: 7.2, D: 12.5, gW: 3.6, garageSide: u % 2 ? "left" : "right", index: u, count: 4 }, { lod: 0, seed: u });
      expect(badNormals(a)).toBe(0);
    }
  });

  it("keeps the walls inside the old footprint, so collisions are unchanged", () => {
    for (const d of SINGLES) {
      const a = new Acc();
      buildSingle(a, d, FIT, { lod: 1, seed: 1 });
      for (const [k, b] of a.parts) {
        if (k === "roof" || k === "concrete" || k === "paint") continue; // eaves, steps and trim may project
        for (let i = 0; i < b.p.length; i += 3) {
          expect(Math.abs(b.p[i]), `${d.id} ${k} x`).toBeLessThanOrEqual(FIT.W / 2 + 0.6);
          expect(b.p[i + 2], `${d.id} ${k} z`).toBeLessThanOrEqual(FIT.D + FIT.gProject + 0.6);
          expect(b.p[i + 2], `${d.id} ${k} z`).toBeGreaterThanOrEqual(-0.6);
        }
      }
      expect(gardenSpots(d, FIT, 1).length).toBeGreaterThan(1);
    }
  });
});

describe("Caivan streets", () => {
  const plans = housePlans(CAIVAN_RIDGE.lots);

  it("gives every lot a home", () => {
    expect(plans.size).toBe(CAIVAN_RIDGE.lots.length);
  });

  it("never repeats an elevation within two lots along a street", () => {
    const byRow = new Map<string, { along: number; id: string }[]>();
    for (const p of plans.values()) {
      if (p.kind !== "single") continue;
      const l = p.lot;
      const depth = l.position[0] * Math.sin(l.rotation[1]) + l.position[2] * Math.cos(l.rotation[1]);
      const along = l.position[0] * Math.cos(l.rotation[1]) - l.position[2] * Math.sin(l.rotation[1]);
      const key = `${Math.round(l.rotation[1] * 100)}:${Math.round(depth)}`;
      byRow.set(key, [...(byRow.get(key) ?? []), { along, id: p.design.id }]);
    }
    for (const row of byRow.values()) {
      row.sort((a, b) => a.along - b.along);
      for (let i = 1; i < row.length; i++) {
        expect(row[i].id).not.toBe(row[i - 1].id);
        if (i > 1) expect(row[i].id).not.toBe(row[i - 2].id);
      }
    }
  });

  it("groups townhomes into blocks of up to six, garages paired, wall to wall", () => {
    // Unit-wide townhome lots (a lone townhome on a wide lot is checked below).
    const towns = [...plans.values()].filter((p) => p.kind === "town" && attachedTown(p.lot));
    expect(towns.length).toBeGreaterThan(50);
    for (const t of towns) {
      if (t.kind !== "town") continue;
      expect(t.fit.count).toBeLessThanOrEqual(6);
      expect(t.fit.garageSide).toBe(t.fit.index % 2 ? "left" : "right");
      // The collision box spans the whole lot width, like the attached units.
      const box = houseBox(t.lot, "ready")!;
      const w = Math.abs(Math.sin(t.lot.rotation[1])) > 0.5 ? box.z1 - box.z0 : box.x1 - box.x0;
      expect(w).toBeCloseTo(t.lot.width, 3);
    }
  });

  it("places each home on its lot (front on the setback line)", () => {
    for (const p of [...plans.values()].slice(0, 40)) {
      const front = new THREE.Vector3(0, 0, p.kind === "single" ? p.fit.D + p.fit.gProject : p.fit.D).applyMatrix4(p.matrix);
      const l = p.lot;
      expect(Math.hypot(front.x - l.position[0], front.z - l.position[2])).toBeLessThan(l.depth / 2);
    }
  });
});

describe("surface textures", () => {
  it("has every scanned texture on disk, CC0 and credited", () => {
    const t = (textures as unknown as { textures: Record<string, { path: string; source: { license: string; authors: string[]; page: string } }> }).textures;
    for (const id of ["brick-red", "brick-dark", "brick-buff", "stone-light", "stone-dark", "siding-lap", "siding-vertical", "roof-shingle", "concrete", "asphalt", "lawn", "dirt"]) {
      expect(t[id], id).toBeTruthy();
      for (const f of ["color", "normal", "arm"]) expect(existsSync(join(__dirname, "../game/public", t[id].path, `${f}.ktx2`)), `${id} ${f}`).toBe(true);
      expect(t[id].source.license).toBe("CC0");
      expect(t[id].source.authors.length).toBeGreaterThan(0);
      expect(t[id].source.page).toMatch(/^https:\/\/polyhaven\.com\//);
    }
  });
});

describe("every house on the map", () => {
  it("stays on its footprint, with no roof rising out of proportion", () => {
    const seen = new Set<string>();
    for (const p of housePlans(CAIVAN_RIDGE.lots).values()) {
      const key = `${p.kind}:${p.design.id}:${JSON.stringify(p.fit)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const acc = new Acc();
      if (p.kind === "single") buildSingle(acc, p.design, p.fit, { lod: 0, seed: 7 });
      else buildTownUnit(acc, p.design, p.fit, { lod: 0, seed: 7 });
      const box = new THREE.Box3();
      for (const b of acc.parts.values()) for (let i = 0; i < b.p.length; i += 3) box.expandByPoint(new THREE.Vector3(b.p[i], b.p[i + 1], b.p[i + 2]));
      const where = `${p.lot.id} ${p.design.id} W=${p.fit.W}`;
      expect(box.max.y, where).toBeLessThan(11);
      expect(box.min.x, where).toBeGreaterThan(-p.fit.W / 2 - 2);
      expect(box.max.x, where).toBeLessThan(p.fit.W / 2 + 2);
      expect(box.max.z, where).toBeLessThan(p.fit.D + 4.5);
    }
  });

  it("draws a townhome alone on a wide lot at its own width, where the old model stood", () => {
    const plans = housePlans(CAIVAN_RIDGE.lots);
    const lone = CAIVAN_RIDGE.lots.filter((l) => productSpec(l)?.kind === "town" && !attachedTown(l));
    expect(lone.length).toBeGreaterThan(0);
    for (const lot of lone) {
      const p = plans.get(lot.id)!;
      expect(p.kind).toBe("town");
      if (p.kind !== "town") continue;
      expect(p.fit.W).toBe(productSpec(lot)!.width);
      expect(p.fit.count).toBe(1);
      expect(p.fit.garageSide).toBe(lot.placeholder.garageSide);
      // The collision box is the house, not the whole lot.
      const b = houseBox(lot, "ready")!;
      expect(Math.min(b.x1 - b.x0, b.z1 - b.z0)).toBeLessThan(lot.width - 5);
    }
  });
});

import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { atlasCell, boulderGeometry, shrubGeometry, woodsDensity } from "../game/src/world/natureGeometry";
import { SKY_SUN, skyUv, skyYaw } from "../game/src/render/sky";
import textures from "../game/src/render/textures.json";

const PUBLIC = join(__dirname, "../game/public");
const catalog = textures as unknown as {
  textures: Record<string, { path: string; metres: number }>;
  foliage: Record<string, { path: string; cells: number; bytes: { color: number; normal: number }; source: { name: string; license: string } }>;
};

describe("scanned nature surfaces", () => {
  it("ships every new ground and bark set with all three maps", () => {
    for (const id of ["bark-broadleaf", "bark-conifer", "forest-floor", "concrete-worn", "fields", "rock-ground", "sidewalk", "dirt", "lawn", "asphalt"]) {
      const t = catalog.textures[id];
      expect(t, id).toBeDefined();
      expect(t.metres).toBeGreaterThan(0);
      for (const f of ["color", "normal", "arm"]) expect(existsSync(join(PUBLIC, t.path, `${f}.ktx2`)), `${id}/${f}`).toBe(true);
    }
  });

  it("ships the baked foliage atlases (CC0 sources), each small enough to stream", () => {
    for (const kind of ["broadleaf", "conifer"]) {
      const f = catalog.foliage[kind];
      expect(f.cells).toBe(2);
      expect(f.source.license).toBe("CC0");
      for (const pass of ["color", "normal"] as const) {
        const file = join(PUBLIC, f.path, `${pass}.ktx2`);
        expect(existsSync(file)).toBe(true);
        expect(statSync(file).size).toBe(f.bytes[pass]);
        expect(f.bytes[pass]).toBeLessThan(3_000_000);
      }
    }
  });

  it("ships the photographed sky at two sizes", () => {
    for (const f of ["sky-4k.jpg", "sky-2k.jpg"]) {
      const p = join(PUBLIC, "textures/sky", f);
      expect(existsSync(p)).toBe(true);
      expect(statSync(p).size).toBeLessThan(1_000_000);
    }
  });
});

describe("leaf cards", () => {
  it("maps a card onto one quadrant of the atlas, flipped for KTX2", () => {
    for (let cell = 0; cell < 4; cell++) {
      const g = new THREE.PlaneGeometry(1, 1);
      atlasCell(g, cell);
      const uv = g.getAttribute("uv");
      const us = Array.from({ length: uv.count }, (_, k) => uv.getX(k)), vs = Array.from({ length: uv.count }, (_, k) => uv.getY(k));
      const col = cell % 2, row = Math.floor(cell / 2);
      expect(Math.min(...us)).toBeCloseTo(col * 0.5);
      expect(Math.max(...us)).toBeCloseTo(col * 0.5 + 0.5);
      expect(Math.min(...vs)).toBeCloseTo(row * 0.5);
      expect(Math.max(...vs)).toBeCloseTo(row * 0.5 + 0.5);
      // The card's top edge (plane v = 1) lands on the top of its cell in the image (smaller v).
      const top = Array.from({ length: uv.count }, (_, k) => k).filter((k) => g.getAttribute("position").getY(k) > 0);
      for (const k of top) expect(uv.getY(k)).toBeCloseTo(row * 0.5);
    }
  });

  it("builds shrubs whose cards all sample the atlas", () => {
    const g = shrubGeometry();
    const uv = g.getAttribute("uv");
    for (let k = 0; k < uv.count; k++) {
      expect(uv.getX(k)).toBeGreaterThanOrEqual(-1e-6);
      expect(uv.getX(k)).toBeLessThanOrEqual(1 + 1e-6);
    }
    g.computeBoundingBox();
    const size = g.boundingBox!.getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(1);
    expect(size.x).toBeLessThan(2.5);
  });
});

describe("boulders", () => {
  it("are lumpy, closed and settled on a flattish base", () => {
    const g = boulderGeometry();
    expect(g.index).not.toBeNull();
    const pos = g.getAttribute("position");
    let minY = Infinity, maxR = 0, minR = Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      minY = Math.min(minY, v.y);
      maxR = Math.max(maxR, v.length());
      minR = Math.min(minR, v.length());
    }
    expect(minY).toBeGreaterThan(-0.5);
    expect(maxR).toBeLessThan(1.5);
    // Not a sphere: the radius varies by a good margin.
    expect(maxR - minR).toBeGreaterThan(0.2);
    const n = g.getAttribute("normal");
    for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 3);
  });
});

describe("forest floor", () => {
  it("is dense under a stand of trees and absent in the open", () => {
    const trees: { position: [number, number]; scale: number }[] = [];
    for (let x = 0; x < 100; x += 14) for (let z = 0; z < 100; z += 14) trees.push({ position: [x, z], scale: 1 });
    const half = 200, res = 200, map = woodsDensity(trees, half, res);
    const at = (x: number, z: number) => map[(Math.floor(((z + half) / (2 * half)) * res) * res + Math.floor(((x + half) / (2 * half)) * res)) * 4] / 255;
    // Full under a canopy, thinner in the gaps between trees (grass comes through there).
    expect(at(42, 42)).toBeGreaterThan(0.8);
    expect(at(49, 49)).toBeGreaterThan(0.5);
    expect(at(-150, -150)).toBe(0);
    expect(at(180, 40)).toBe(0);
  });
});

describe("photographed sky", () => {
  it("puts the photo's sun where the game's sun is", () => {
    const sun = new THREE.Vector3(-0.5, 0.7, -0.52).normalize();
    const { u, v } = skyUv(sun, skyYaw(sun));
    expect(u).toBeCloseTo(SKY_SUN.u, 5);
    // The photo's sun is a few degrees higher than the game's (48° against 44°): close enough to read as the same sun.
    const vPhoto = 1 - (Math.PI / 2 - SKY_SUN.elevation) / (Math.PI / 2 + (4 * Math.PI) / 180);
    expect(Math.abs(v - vPhoto)).toBeLessThan(0.06);
  });

  it("covers the whole upper hemisphere, the zenith at the top", () => {
    expect(skyUv({ x: 0, y: 1, z: 0 }, 0).v).toBeCloseTo(1);
    const h = skyUv({ x: 1, y: 0, z: 0 }, 0).v;
    expect(h).toBeGreaterThan(0);
    expect(h).toBeLessThan(0.1);
  });
});

import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AUDIO, soundCredits, type BankId } from "../game/src/audio/catalog";
import { audibleSpan } from "../game/src/audio/sounds";
import { shuffled } from "../game/src/audio/music";
import { STEP_BANK, stepRate, strokeRate } from "../game/src/audio/WorldSounds";
import { surfaceAt } from "../game/src/world/surfaces";
import { CAIVAN_RIDGE, PAVED } from "../game/src/world/map";
import { JETTIES } from "../game/src/world/lake";
import { OFFICE } from "../game/src/world/office";
import { CAMPGROUND } from "../game/src/world/wilds";
import { BEACH } from "../game/src/world/shoreline";
import { CITY_PAVING } from "../game/src/world/owawa";
import { LAKE, LAKE_Y, terrainHeight } from "../game/src/world/terrain";
import { riverWidth, riverZ } from "../game/src/world/v6";
import { FOOT } from "../game/src/sim/character";

const pub = join(__dirname, "../game/public");

describe("audio catalog", () => {
  it("has calm music, ambience loops and every effect bank, all on disk", () => {
    expect(AUDIO.music.length).toBeGreaterThanOrEqual(6);
    for (const t of AUDIO.music) expect(t.seconds, t.id).toBeGreaterThan(60);
    const files = [...AUDIO.music.map((t) => t.file), ...Object.values(AUDIO.loops).map((l) => l.file), ...Object.values(AUDIO.banks).flatMap((b) => b.files.map((f) => f.file))];
    for (const f of files) {
      expect(existsSync(join(pub, f)), f).toBe(true);
      expect(statSync(join(pub, f)).size, f).toBeGreaterThan(1000);
    }
    const wanted: BankId[] = [...Object.values(STEP_BANK), "jump", "land", "land-hard", "swim", "splash", "drip", "shore-wave", "bird"];
    for (const id of wanted) expect(AUDIO.banks[id]?.files.length, id).toBeGreaterThan(0);
    for (const id of ["forest", "wind", "water", "traffic"] as const) expect(AUDIO.loops[id], id).toBeTruthy();
  });

  it("credits every recording, all CC0 with a source page", () => {
    const used = new Set([...AUDIO.music.map((t) => t.source), ...Object.values(AUDIO.loops).map((l) => l.source), ...Object.values(AUDIO.banks).map((b) => b.source)]);
    for (const sid of used) {
      const s = AUDIO.sources[sid];
      expect(s, sid).toBeTruthy();
      expect(s.license, sid).toBe("CC0");
      expect(s.page, sid).toMatch(/^https:\/\//);
      expect(s.author.length, sid).toBeGreaterThan(2);
    }
    expect(soundCredits().length).toBe(used.size);
  });
});

describe("audio runtime helpers", () => {
  it("finds the audible part of a decoded file, past encoder padding", () => {
    const x = new Float32Array(1000);
    for (let i = 300; i < 700; i++) x[i] = Math.sin(i) * 0.3;
    const span = audibleSpan([x], 1000);
    expect(span.start).toBeCloseTo(0.3, 2);
    expect(span.end).toBeCloseTo(0.7, 2);
    expect(audibleSpan([new Float32Array(10)], 10)).toEqual({ start: 0, end: 1 });
  });

  it("shuffles the playlist without starting on the track that just played", () => {
    for (let k = 0; k < 50; k++) {
      const order = shuffled(8, 3);
      expect([...order].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      expect(order[0]).not.toBe(3);
    }
  });

  it("times footsteps to the walk and run animations", () => {
    expect(stepRate(0)).toBe(0);
    expect(stepRate(1.4)).toBeGreaterThan(1.6);
    expect(stepRate(1.4)).toBeLessThan(2.3);
    // The game's walk (4.6 m/s) is the run clip played a little fast; sprinting is faster still.
    expect(stepRate(FOOT.walk)).toBeGreaterThan(2.8);
    expect(stepRate(FOOT.walk)).toBeLessThan(3.6);
    expect(stepRate(FOOT.run)).toBeGreaterThan(stepRate(FOOT.walk));
    expect(stepRate(FOOT.run)).toBeLessThan(6);
    expect(strokeRate(0)).toBeGreaterThan(0.3);
    expect(strokeRate(2.4)).toBeGreaterThan(strokeRate(0));
  });
});

describe("surfaces underfoot", () => {
  const ground = (x: number, z: number) => surfaceAt(x, z, terrainHeight(x, z));

  it("tells road, boulevard and sidewalk apart across a street", () => {
    const r = CAIVAN_RIDGE.roads[0];
    const [x0, z0] = r.from, [x1, z1] = r.to;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, nx = -(z1 - z0) / len, nz = (x1 - x0) / len;
    const at = (d: number) => ground(mx + nx * d, mz + nz * d);
    expect(at(0)).toBe("concrete");
    expect(at(r.width / 2 + r.boulevardWidth / 2)).toBe("grass");
    expect(at(r.width / 2 + r.boulevardWidth + r.sidewalkWidth / 2)).toBe("concrete");
  });

  it("knows the jetties, the office, the campground, the beach, the shallows and downtown", () => {
    const j = JETTIES[0];
    expect(surfaceAt((j.x0 + j.x1) / 2, (j.z0 + j.z1) / 2, -0.2 + 0)).toMatch(/boards|water/);
    const deckY = [-1, -0.5, 0, 0.5].find((y) => surfaceAt((j.x0 + j.x1) / 2, (j.z0 + j.z1) / 2, y) === "boards");
    expect(deckY).not.toBeUndefined();
    expect(surfaceAt(OFFICE.centre[0], OFFICE.centre[1], 0)).toBe("carpet");
    expect(ground(CAMPGROUND.at[0], CAMPGROUND.at[1])).toBe("dirt");
    const bx = (BEACH.x0 + BEACH.x1) / 2;
    expect(ground(bx, riverZ(bx) + riverWidth(bx) / 2 + 10)).toBe("sand");
    expect(surfaceAt(LAKE.centre[0], LAKE.centre[1], LAKE_Y - 0.4)).toBe("water");
    expect(ground(CITY_PAVING.x0 + 30, CITY_PAVING.z0 + 30)).toBe("concrete");
    const field = PAVED.find((p) => p.kind === "field")!;
    expect(ground((field.x0 + field.x1) / 2, (field.z0 + field.z1) / 2)).toBe("grass");
  });
});

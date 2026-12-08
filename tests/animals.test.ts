import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../game/src/assets/catalog";
import { ANIMAL_FOR, saddleOf, type AnimalEntry, type AnimalRole } from "../game/src/models/animalModels";

const PUBLIC = join(import.meta.dirname, "../game/public");
const source = JSON.parse(readFileSync(join(import.meta.dirname, "../game/assets-src/animals.source.json"), "utf8")) as {
  animals: { id: string; roles: string[]; source: { license: string; url: string; creator: string } }[];
};
const ROLES: AnimalRole[] = ["horse", "elephant", "goat", "deer", "stag", "bear", "fox", "rabbit"];
const ANIMALS = (Object.values(CATALOG) as AnimalEntry[]).filter((e) => e.kind === "animal");

describe("realistic animals", () => {
  it("are CC0 or CC BY, each credited to its creator and its model's own page", () => {
    expect(source.animals.length).toBe(ANIMALS.length);
    for (const a of source.animals) {
      expect(a.source.license, a.id).toMatch(/^(CC0|CC-BY-4\.0)/);
      expect(a.source.url, a.id).toMatch(/^https:\/\//);
      if (a.source.url.includes("sketchfab.com")) expect(a.source.url, a.id).toMatch(/-[0-9a-f]{32}$/);
      expect(a.source.creator, a.id).toBeTruthy();
    }
  });

  it("give every animal in the game one model", () => {
    for (const r of ROLES) expect(ANIMAL_FOR[r], r).toBeTruthy();
    const roles = ANIMALS.flatMap((e) => e.animal.roles);
    expect(new Set(roles).size).toBe(roles.length);
  });

  for (const e of ANIMALS) {
    it(`${e.id}: ships its file, an idle and a way to walk, sized to its species`, () => {
      const lod = e.lods[0];
      const file = join(PUBLIC, lod.file);
      expect(existsSync(file), lod.file).toBe(true);
      expect(statSync(file).size).toBe(lod.bytes);
      const clips = Object.keys(e.animal.clips);
      expect(clips).toContain("idle");
      expect(clips.includes("walk") || !!e.animal.gait, "a walk clip or a procedural gait").toBe(true);
      expect(e.animations).toEqual(clips);
      for (const c of Object.values(e.animal.clips)) expect(c!.duration).toBeGreaterThan(0.2);
      // Its size in metres is the species': length nose to tail or height to the top.
      const [length, height, width] = e.dimensions!;
      const { size } = e.animal;
      if (size.length) expect(length).toBeCloseTo(size.length, 1);
      else expect(height).toBeCloseTo(size.height!, 1);
      expect(width).toBeLessThan(length);
      expect(height).toBeGreaterThan(0.2);
    });
  }

  it("seat riders on the horse and Peanut's back", () => {
    for (const id of ["horse", "elephant"] as const) {
      const e = ANIMAL_FOR[id]!;
      const seat = e.animal.seat!;
      expect(seat, id).toBeTruthy();
      const [length, height] = e.dimensions!;
      expect(seat[1], `${id}: on the back`).toBeGreaterThan(height * 0.55);
      expect(seat[1], `${id}: on the back`).toBeLessThan(height);
      expect(Math.abs(seat[0]), `${id}: between the shoulders and the hips`).toBeLessThan(length * 0.25);
      expect(Math.abs(seat[2]), `${id}: centred`).toBeLessThan(0.05);
      // A rider's hips sit `hips` above their origin.
      expect(saddleOf(e, 0.92)).toEqual([seat[0], seat[1] - 0.92, seat[2]]);
    }
  });
});

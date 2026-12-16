import { describe, expect, test } from "vitest";
import { DECK_Y, JETTIES } from "@/game/src/world/jetties";
import { LAKE_Y, terrainHeight } from "@/game/src/world/terrain";
import { BRIDGES } from "@/game/src/world/v6";
import { railPostFooting, railPosts, RAIL_FOOTING_SIZE } from "@/game/src/world/railPosts";
import { v6Boxes } from "@/game/src/world/v6Geometry";

/** The steepest ground the player can walk up (character.ts: 50°), less a margin for the terrain grid. */
const CLIMBABLE = 46;

describe("where the river and lake meet the land", () => {
  test("the fill beside each bridge abutment is a bank you can walk up, not a wall", () => {
    for (const b of BRIDGES) for (const end of [-1, 1]) for (let into = 0.5; into <= 11.5; into += 1) for (const side of [-1, 1]) {
      const z = b.z + end * (b.length / 2 - into);
      let steepest = 0;
      for (let o = b.width / 2; o <= b.width / 2 + 14; o += 0.25) {
        const x = b.x + side * o;
        steepest = Math.max(steepest, Math.abs(terrainHeight(x + side * 0.25, z) - terrainHeight(x, z)) / 0.25);
      }
      expect((Math.atan(steepest) * 180) / Math.PI, `bridge at x ${b.x}, ${into} m in from the ${end < 0 ? "south" : "north"} end`).toBeLessThan(CLIMBABLE);
    }
  });

  test("where a jetty or pier starts on dry land, the ground is level with the planks", () => {
    let landings = 0;
    for (const j of JETTIES) {
      const long = j.z1 - j.z0 > j.x1 - j.x0;
      const ends: [number, number][] = long
        ? [[(j.x0 + j.x1) / 2, j.z0 - 0.4], [(j.x0 + j.x1) / 2, j.z1 + 0.4]]
        : [[j.x0 - 0.4, (j.z0 + j.z1) / 2], [j.x1 + 0.4, (j.z0 + j.z1) / 2]];
      for (const [x, z] of ends) {
        const h = terrainHeight(x, z);
        if (h <= LAKE_Y + 0.05) continue;
        landings++;
        expect(Math.abs(DECK_Y - h), `step onto the jetty at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(0.1);
      }
    }
    expect(landings).toBeGreaterThanOrEqual(4);
  });

  test("express columns standing in the river rise from a footing that breaks the surface", () => {
    const wet = railPosts().filter((p) => p.ground < LAKE_Y);
    expect(wet.length).toBeGreaterThan(0);
    const boxes = v6Boxes().filter((b) => b.id === "rail-post");
    for (const p of wet) {
      const f = railPostFooting(p);
      expect(f, `column at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).not.toBeNull();
      expect(f!.y).toBeLessThanOrEqual(p.ground);
      expect(f!.y + f!.height).toBeGreaterThan(LAKE_Y + 0.2);
      // ...and it is solid: you swim into the footing, not through it.
      expect(boxes.some((b) => Math.abs(b.x1 - b.x0 - RAIL_FOOTING_SIZE) < 1e-6 && b.x0 < p.x && b.x1 > p.x && b.z0 < p.z && b.z1 > p.z)).toBe(true);
    }
    for (const p of railPosts().filter((q) => q.ground > LAKE_Y + 0.5)) expect(railPostFooting(p)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { gridHeight, horizonHeight } from "../game/src/world/horizon";
import { mountainHeight } from "../game/src/world/wilds";
import { naturalHeight, PLAY_HALF, TERRAIN_STEP } from "../game/src/world/terrain";

describe("the edge of the playable area", () => {
  const edge: [number, number][] = [];
  for (let t = -PLAY_HALF; t <= PLAY_HALF; t += TERRAIN_STEP) edge.push([t, -PLAY_HALF], [PLAY_HALF, t], [t, PLAY_HALF], [-PLAY_HALF, t]);

  it("meets the playable ground exactly, all the way round", () => {
    for (const [x, z] of edge) expect(horizonHeight(x, z)).toBe(gridHeight(x, z));
  });

  it("has no step just outside it (the campus edge used to drop 4 m)", () => {
    let worst = 0;
    for (const [x, z] of edge) {
      const ox = Math.sign(x) * (Math.abs(x) === PLAY_HALF ? 1 : 0), oz = Math.sign(z) * (Math.abs(z) === PLAY_HALF ? 1 : 0);
      worst = Math.max(worst, Math.abs(horizonHeight(x + ox * TERRAIN_STEP, z + oz * TERRAIN_STEP) - gridHeight(x, z)));
    }
    expect(worst).toBeLessThan(0.6);
  });

  it("becomes the natural hills further out", () => {
    for (const [x, z] of [[600, 1600], [-1700, 200], [1500, -1500]] as [number, number][]) expect(horizonHeight(x, z)).toBeCloseTo(naturalHeight(x, z) + mountainHeight(x, z), 6);
  });
});

import { describe, expect, it } from "vitest";
import { ISLAND_WALKS, PORTS, portSignBase } from "../game/src/world/v6";
import { JETTIES } from "../game/src/world/lake";
import { groundAt, LAKE_Y, nearestCountryRoad } from "../game/src/world/terrain";

/** Distance from a point to a polyline path's edge. */
function pathGap(x: number, z: number, points: [number, number][], width: number) {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i];
    const L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L2));
    best = Math.min(best, Math.hypot(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t)) - width / 2);
  }
  return best;
}

describe("harbour signs", () => {
  for (const port of PORTS) {
    it(`${port.name}: on dry ground, clear of the piers, paths and roads`, () => {
      for (const [x, z] of portSignBase(port.sign)) {
        expect(groundAt(x, z), `${x.toFixed(1)},${z.toFixed(1)} above the water`).toBeGreaterThan(LAKE_Y + 0.3);
        for (const j of JETTIES) expect(Math.max(j.x0 - x, x - j.x1, j.z0 - z, z - j.z1), "clear of the pier decks").toBeGreaterThan(2);
        for (const w of ISLAND_WALKS) expect(pathGap(x, z, w.points, w.width), `clear of ${w.id}`).toBeGreaterThan(1.5);
        const road = nearestCountryRoad(x, z);
        expect(road.d - road.road.width / 2, "clear of the road").toBeGreaterThan(1.5);
      }
    });
  }

  it("each stands near its own piers (within 18 m of where they meet the shore)", () => {
    for (const p of PORTS) expect(Math.hypot(p.sign.at[0] - p.shore[0], p.sign.at[1] - p.shore[1])).toBeLessThan(18);
  });
});

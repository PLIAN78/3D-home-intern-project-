import { describe, expect, it } from "vitest";
import { STOCK } from "../game/src/ui/CheatStock";
import { canBuy, GEAR, STARTING_OWNED } from "../game/src/story/economy";
import { DIALOGS } from "../game/src/story/dialogs";
import { GIGS, gigById } from "../game/src/story/gigs";
import { LOCALS } from "../game/src/story/locals";
import { collisionBoxes, STARTING_STAGES, type V2 } from "../game/src/world/map";
import { lakeRadius, LAKE_Y, terrainHeight } from "../game/src/world/terrain";
import { WATER_LEVEL } from "../game/src/world/v6";

// The mall's roof is over a walk-in interior (the laptop waits at Mall Security inside).
const boxes = collisionBoxes(STARTING_STAGES as never).filter((b) => !b.rot && b.id !== "mall-roof");
const inside = ([x, z]: V2) => boxes.filter((b) => x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.z0 - 0.3 && z < b.z1 + 0.3).map((b) => b.id ?? b.kind);
const dry = ([x, z]: V2) => terrainHeight(x, z) > WATER_LEVEL + 0.4 && !(terrainHeight(x, z) < LAKE_Y && lakeRadius(x, z) < 1.1);

describe("locals around the map", () => {
  it("each have a side job of their own, and something to say", () => {
    const gigs = LOCALS.map((l) => l.gig);
    expect(new Set(gigs).size).toBe(gigs.length);
    expect(new Set(GIGS.map((g) => g.id)).size).toBe(GIGS.length);
    for (const l of LOCALS) {
      const g = gigById(l.gig);
      expect(g, l.id).toBeTruthy();
      expect(g!.giver).toBe(l.id);
      expect(g!.reward).toBeGreaterThan(0);
      expect(g!.steps.length).toBeGreaterThan(0);
      expect(DIALOGS[l.ask].length, l.ask).toBeGreaterThan(0);
      expect(DIALOGS[l.thanks].length, l.thanks).toBeGreaterThan(0);
    }
  });

  it("stand, and send you, on dry ground outside buildings", () => {
    for (const l of LOCALS) {
      expect(dry(l.at), `${l.id} stands in water`).toBe(true);
      expect(inside(l.at), `${l.id} stands inside`).toEqual([]);
      for (const [i, st] of gigById(l.gig)!.steps.entries()) {
        expect(dry(st.at), `${l.gig} step ${i} is in water`).toBe(true);
        expect(inside(st.at), `${l.gig} step ${i} is inside`).toEqual([]);
      }
    }
  });

  it("are spread over the whole region, one in each corner at least", () => {
    const corners = new Set(LOCALS.map((l) => `${l.at[0] < 0 ? "W" : "E"}${l.at[1] < 0 ? "N" : "S"}`));
    expect([...corners].sort()).toEqual(["EN", "ES", "WN", "WS"]);
    expect(LOCALS.length).toBeGreaterThanOrEqual(8);
  });
});

describe("unlimited money", () => {
  it("lets any shop hand over every ride and piece of gear, the horse and the jetpack included", () => {
    expect(STOCK).toEqual(expect.arrayContaining(["horse", "jetpack", "heli", "sedan", "super"]));
    expect(STOCK).not.toContain("elephant");
    expect(STOCK).not.toContain("truck");
    for (const id of STOCK) {
      expect(GEAR[id].price).toBeGreaterThan(0);
      expect(canBuy(0, STARTING_OWNED, id, true).ok).toBe(true);
      expect(canBuy(0, STARTING_OWNED, id, false).ok).toBe(false);
    }
  });
});

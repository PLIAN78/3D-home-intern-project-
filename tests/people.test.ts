import { describe, expect, test } from "vitest";
import { loadRapier } from "@/game/src/sim/rapier";
import { Town, type Obstacle } from "@/game/src/sim/town";
import { BUMP_LINES, DODGE_LINES, REACT, newReaction, react, reactionPose, threatSize, type Threat } from "@/game/src/sim/people";

const DT = 1 / 60;
const PERSON = 0.3;

function car(x: number, z: number, vx: number, vz: number, id: "sedan" | "truck" | "super" = "sedan", y = 0): Threat {
  return { x, y, z, vx, vz, ...threatSize({ kind: "vehicle", id }), onFoot: false };
}
const you = (x: number, z: number, vx = 0, vz = 0): Threat => ({ x, y: 0, z, vx, vz, half: 0.34, long: 0.34, onFoot: true });

/** Drives a car past a person standing at the origin; returns whether it ever touched them and how they reacted. */
function driveBy(start: [number, number], v: [number, number], id: "sedan" | "truck" | "super" = "sedan", y = 0) {
  const r = newReaction();
  const c = car(start[0], start[1], v[0], v[1], id, y);
  let touched = false, dodged = false, said: string | null = null;
  const sp = Math.hypot(v[0], v[1]);
  for (let i = 0; i < 60 * 12; i++) {
    c.x += c.vx * DT;
    c.z += c.vz * DT;
    if (react(r, 0, 0, 0, [c], DT) === "dodge") dodged = true;
    said ??= r.say;
    // In the car's own frame: along its travel and across it.
    const px = r.dx - c.x, pz = r.dz - c.z;
    const along = (px * c.vx + pz * c.vz) / sp, across = (-px * c.vz + pz * c.vx) / sp;
    if (Math.abs(along) < c.long + PERSON && Math.abs(across) < c.half + PERSON && r.hop < 0.3) touched = true;
  }
  return { touched, dodged, said, r };
}

describe("people react when something reaches them", () => {
  test("walk into someone: they stumble back, turn to you and grumble, then go back to their spot", () => {
    const r = newReaction();
    // You walk east into a person standing at the origin, then stop.
    let me = -2;
    let bumped = 0, said: string | null = null, talked = false, leaned = 0, farthest = 0;
    for (let i = 0; i < 60 * 8; i++) {
      const walking = me < -0.5;
      if (walking) me += 4.6 * DT;
      if (react(r, 0, 0, 0, [you(me, 0.05, walking ? 4.6 : 0, 0)], DT) === "bump") bumped++;
      said ??= r.say;
      talked ||= reactionPose(r) === "talk";
      leaned = Math.max(leaned, r.lean);
      farthest = Math.max(farthest, Math.hypot(r.dx, r.dz));
      // Never inside you.
      expect(Math.hypot(r.dx - me, r.dz - 0.05)).toBeGreaterThan(REACT.contact - 0.05);
      // Grumbling, they look at you.
      if (r.phase === "grumble" && r.t < REACT.grumble - 0.5) expect(Math.cos((r.face ?? 0) - Math.atan2(0.05 - r.dz, me - r.dx))).toBeGreaterThan(0.9);
    }
    expect(bumped).toBeGreaterThanOrEqual(1);
    expect(BUMP_LINES).toContain(said);
    expect(talked).toBe(true);
    expect(leaned).toBeGreaterThan(0.15);
    expect(farthest).toBeGreaterThan(0.3);
    expect(farthest).toBeLessThanOrEqual(REACT.maxPush + 1e-6);
    // You stopped right by their spot: they wait beside it rather than walk into you.
    expect(r.phase === "return" || r.phase === "none").toBe(true);
    expect(Math.hypot(r.dx - me, r.dz - 0.05)).toBeGreaterThan(REACT.contact);
  });

  test("after a bump, once you've gone, they walk back to their spot", () => {
    const r = newReaction();
    react(r, 0, 0, 0, [you(-0.6, 0, 4.6, 0)], DT);
    expect(r.kind).toBe("bump");
    for (let i = 0; i < 60 * 10; i++) react(r, 0, 0, 0, [you(-30, 0)], DT);
    expect(r.phase).toBe("none");
    expect(Math.hypot(r.dx, r.dz)).toBeLessThan(0.06);
  });

  test("standing still while someone steps into you isn't a bump: they just step back out", () => {
    const r = newReaction();
    expect(react(r, 0, 0, 0, [you(0.3, 0)], DT)).toBeNull();
    expect(r.phase).toBe("none");
    expect(Math.hypot(r.dx - 0.3, r.dz)).toBeGreaterThanOrEqual(REACT.contact - 1e-6);
  });

  test.each([
    ["a car at town speed", [-60, 0], [12, 0], "sedan"],
    ["a sports car flat out", [-120, 0.4], [45, 0], "super"],
    ["a truck, slightly off-centre", [0, -60], [0.3, 14], "truck"],
    ["a car creeping up", [-12, -0.2], [2, 0], "sedan"],
    ["a car brushing past", [-60, 1.3], [16, 0], "sedan"],
  ] as const)("%s: they dive out of the way before it gets there", (_, start, v, id) => {
    const { touched, dodged, said } = driveBy(start as [number, number], v as [number, number], id);
    expect(dodged).toBe(true);
    expect(touched).toBe(false);
    expect(DODGE_LINES).toContain(said);
  });

  test("they dive away from the car's side, not across its path", () => {
    // A car passing with its centre line 1.3 m to the +z side of them.
    const r = newReaction();
    const c = car(-40, 1.3, 15, 0);
    for (let i = 0; i < 60 * 3 && r.kind === null; i++) {
      c.x += c.vx * DT;
      react(r, 0, 0, 0, [c], DT);
    }
    expect(r.kind).toBe("dodge");
    expect(r.vz).toBeLessThan(0); // away from the car, which is on the +z side
  });

  test.each([
    ["passing well clear", [-60, 6], [15, 0], 0],
    ["driving away", [3, 0], [15, 0], 0],
    ["parked", [-3, 0], [0, 0], 0],
    ["on the bridge overhead", [-60, 0], [15, 0], 6],
  ] as const)("a car %s: no reaction", (_, start, v, y) => {
    const { dodged, r } = driveBy(start as [number, number], v as [number, number], "sedan", y);
    expect(dodged).toBe(false);
    expect(r.phase).toBe("none");
  });

  test("after diving aside they shout, glare, and walk back", () => {
    const { r } = driveBy([-60, 0], [14, 0]);
    expect(r.kind).toBe("dodge");
    expect(r.phase).toBe("none");
    expect(Math.hypot(r.dx, r.dz)).toBeLessThan(0.06);
    expect(r.hop).toBe(0);
  });
});

describe("people on the sidewalks", () => {
  // A square block, walked clockwise; no traffic of its own.
  const block: [number, number][] = [[0, 0], [40, 0], [40, 40], [0, 40]];
  async function town() {
    const R = await loadRapier();
    const t = new Town(R, new R.World({ x: 0, y: -9.81, z: 0 }), [], [block], { carsPerLoop: [], walkersPerLoop: 1, laneOffset: 3 });
    return t;
  }
  const obstacle = (th: Threat): Obstacle => ({ x: th.x, z: th.z, radius: th.onFoot ? 0.6 : 2.5, speed: Math.hypot(th.vx, th.vz), threat: th });

  test("walk into a walker: they stumble, stop and grumble, then carry on along their walk", async () => {
    const t = await town();
    const w = t.walkers[0];
    t.step(DT, []);
    // You come at them from the side of the sidewalk, at a walk.
    const h = w.heading + Math.PI / 2;
    let x = w.x - Math.cos(h) * 2, z = w.z - Math.sin(h) * 2;
    let bumped = false, said: string | null = null;
    for (let i = 0; i < 60 * 1.2; i++) {
      x += Math.cos(h) * 4.6 * DT;
      z += Math.sin(h) * 4.6 * DT;
      t.step(DT, [obstacle(you(x, z, Math.cos(h) * 4.6, Math.sin(h) * 4.6))]);
      bumped ||= w.react.kind === "bump";
      said ??= w.react.say;
      expect(Math.hypot(w.x - x, w.z - z)).toBeGreaterThan(REACT.contact - 0.05);
    }
    expect(bumped).toBe(true);
    expect(BUMP_LINES).toContain(said);
    // You walk off; they recover and walk on.
    const s0 = w.s;
    for (let i = 0; i < 60 * 8; i++) t.step(DT, [obstacle(you(-50, -50))]);
    expect(w.react.phase).toBe("none");
    expect(Math.abs(w.s - s0)).toBeGreaterThan(3);
  });

  test("drive at a walker: they dive clear of the car", async () => {
    const t = await town();
    const w = t.walkers[0];
    t.step(DT, []);
    const c = car(w.x - 50, w.z, 18, 0);
    let touched = false;
    for (let i = 0; i < 60 * 5; i++) {
      c.x += c.vx * DT;
      t.step(DT, [obstacle(c)]);
      if (Math.abs(w.x - c.x) < c.long + PERSON && Math.abs(w.z - c.z) < c.half + PERSON && w.react.hop < 0.3) touched = true;
    }
    expect(w.react.kind).toBe("dodge");
    expect(touched).toBe(false);
  });
});

test("they don't walk back into the path of a car that's still rolling", () => {
  const r = newReaction();
  const c = car(-30, 0, 12, 0);
  // Dive aside, then the car crawls on past their spot.
  for (let i = 0; i < 60 * 2.5; i++) {
    c.x += c.vx * DT;
    react(r, 0, 0, 0, [c], DT);
  }
  expect(r.kind).toBe("dodge");
  const aside = Math.hypot(r.dx, r.dz);
  c.x = -8;
  c.vx = 2;
  for (let i = 0; i < 60 * 3; i++) {
    c.x += c.vx * DT;
    react(r, 0, 0, 0, [c], DT);
    expect(Math.hypot(r.dx, r.dz)).toBeGreaterThan(aside - 0.05);
  }
});

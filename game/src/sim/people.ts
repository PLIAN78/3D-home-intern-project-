import type { Focus } from "./simulation";
import { VEHICLES } from "./vehicle";
import { ANIMALS } from "./animal";
import { angleDelta } from "./math";

/**
 * How people react when something reaches them. Walk into someone and they
 * stumble back a step, turn to you and grumble, then go back to what they were
 * doing. Drive (or ride, or taxi) at someone and they dive out of the way
 * before you get there, then shout after you. Used by the sidewalk walkers
 * (sim/town.ts) and by everyone standing around the map (world/Bumpable.tsx).
 * Pure: no physics, no drawing.
 */

export const REACT = {
  /** Centre-to-centre distance (m) at which you're touching someone (your capsule plus theirs). */
  contact: 0.72,
  /** Seconds of stumbling back after a bump. */
  stagger: 0.55,
  /** How hard a bump pushes them (m/s), plus this much for every m/s you were walking. */
  shove: 1.3,
  shovePerSpeed: 0.3,
  /** Their stumble slows at this rate (per second). */
  slow: 6,
  /** How far a bump can move them from where they belong (m). */
  maxPush: 2.5,
  /** Seconds in the air diving aside, and the height of the dive (m). */
  leap: 0.42,
  hop: 0.45,
  /** How far ahead (s) people watch something coming at them, and the room (m) they leave beside it. */
  horizon: 1.6,
  clear: 1.1,
  /** Slower than this (m/s), a vehicle isn't a danger. */
  moving: 0.8,
  /** Higher or lower than this (m), it can't reach them (a bridge overhead, a jetpack over the roofs). */
  reach: 2.2,
  /** Seconds of grumbling at whoever it was, facing them. */
  grumble: 1.7,
  /** Walking pace (m/s) back to their spot. */
  back: 1.1,
  /** Seconds a line stays over their head, and the least time between two lines. */
  line: 1.9,
  quiet: 1.2,
  /** Body lean (rad) while stumbling back and while diving. */
  staggerLean: 0.3,
  diveLean: 0.55,
};

/** Something that can reach a person: you on foot (a bump) or anything you drive or ride (a dodge). */
export interface Threat {
  x: number;
  y: number;
  z: number;
  /** Velocity (m/s). */
  vx: number;
  vz: number;
  /** Half its width and half its length (m), along its direction of travel. */
  half: number;
  long: number;
  onFoot: boolean;
}

export type Phase = "none" | "stagger" | "leap" | "grumble" | "return";

export interface Reaction {
  phase: Phase;
  /** Seconds left in this phase (and how long the leap lasts, for its arc). */
  t: number;
  span: number;
  /** Where they are (m) relative to where they belong, and how fast that is changing. */
  dx: number;
  dz: number;
  vx: number;
  vz: number;
  /** Height off the ground (m), while diving. */
  hop: number;
  /** Body lean (rad) toward (lx, lz). */
  lean: number;
  lx: number;
  lz: number;
  /** Heading to face (toward whoever it was, or the way back), or null to go on as before. */
  face: number | null;
  /** Ground speed of their feet (m/s) and whether they're stepping backwards. */
  walk: number;
  backward: boolean;
  /** The last reaction: what it was and a count (a new reaction bumps it, for sounds and lines). */
  kind: "bump" | "dodge" | null;
  seq: number;
  /** The line over their head, and seconds left showing it. */
  say: string | null;
  sayFor: number;
  /** Seconds until they'll say something again. */
  quiet: number;
  /** Where whoever did it is (to keep facing them while they grumble). */
  ax: number;
  az: number;
}

export function newReaction(): Reaction {
  return { phase: "none", t: 0, span: 0, dx: 0, dz: 0, vx: 0, vz: 0, hop: 0, lean: 0, lx: 1, lz: 0, face: null, walk: 0, backward: false, kind: null, seq: 0, say: null, sayFor: 0, quiet: 0, ax: 0, az: 0 };
}

/** What people say (made up, everyday lines). Chosen in turn by a person's own count, so neighbours differ. */
export const BUMP_LINES = ["Oh! Sorry!", "Hey, watch it!", "Whoa, easy!", "Excuse me!", "Oof!", "Pardon me!", "Careful!"];
export const DODGE_LINES = ["Whoa!", "Hey! Slow down!", "Watch the road!", "Yikes!", "Are you kidding?!", "Look where you're going!"];

/** Seed for choosing lines, so two people bumped together don't say the same thing. */
let lineSeed = 0;

function speak(r: Reaction, lines: string[]) {
  if (r.quiet > 0) return;
  r.say = lines[(r.seq + lineSeed++) % lines.length];
  r.sayFor = REACT.line;
  r.quiet = REACT.quiet + REACT.line;
}

function toGrumble(r: Reaction) {
  r.phase = "grumble";
  r.t = REACT.grumble;
  r.vx = r.vz = 0;
  r.walk = 0;
  r.backward = false;
}

/** How big, along and across its travel, whatever you're controlling is (m). */
export function threatSize(control: Focus["control"]): { half: number; long: number } {
  switch (control.kind) {
    case "foot":
      return { half: 0.34, long: 0.34 };
    case "vehicle": {
      const h = VEHICLES[control.id].half;
      return { half: h[2], long: h[0] };
    }
    case "animal": {
      const a = ANIMALS[control.id];
      return { half: a.radius, long: a.radius * 2 };
    }
    case "plane":
      return { half: 6, long: 6 };
    case "heli":
      return { half: 5, long: 5 };
    default:
      return { half: 1.4, long: 3.2 };
  }
}

/** You (or what you're driving) as a threat to the people around you. */
export function focusThreat(f: Focus): Threat {
  const size = threatSize(f.control);
  return { x: f.x, y: f.y, z: f.z, vx: Math.cos(f.heading) * f.speed, vz: Math.sin(f.heading) * f.speed, half: size.half, long: size.long, onFoot: f.control.kind === "foot" };
}

/**
 * One step of a person's reaction. (x, y, z) is where they belong this frame
 * (their spot, or where their walk has got to); the reaction moves them away
 * from it and back. Returns "bump" or "dodge" on the step a new reaction
 * starts, so the caller can play a sound.
 */
export function react(r: Reaction, x: number, y: number, z: number, threats: readonly Threat[], dt: number, maxPush = REACT.maxPush): "bump" | "dodge" | null {
  let started: "bump" | "dodge" | null = null;
  r.sayFor = Math.max(0, r.sayFor - dt);
  if (r.sayFor === 0) r.say = null;
  r.quiet = Math.max(0, r.quiet - dt);

  for (const th of threats) {
    if (Math.abs(th.y - y) > REACT.reach) continue;
    const px = x + r.dx - th.x;
    const pz = z + r.dz - th.z;
    if (th.onFoot) {
      const d = Math.hypot(px, pz);
      if (d >= REACT.contact || r.phase === "leap") continue;
      // You walked into them. They give way: pushed out to arm's length, sliding off the side of your path.
      // (Touching someone who stepped into you while you stood still just moves them back out: no stumble.)
      const sp = Math.hypot(th.vx, th.vz);
      const into = sp > 0.5 && th.vx * px + th.vz * pz > 0;
      let nx = d > 1e-3 ? px / d : sp > 0.1 ? th.vx / sp : 1;
      let nz = d > 1e-3 ? pz / d : sp > 0.1 ? th.vz / sp : 0;
      if (sp > 0.3) {
        // Off the side of your path, so they step out of your way rather than ahead of you.
        const side = (-th.vz * nx + th.vx * nz) >= 0 ? 1 : -1;
        nx += (-th.vz / sp) * side * 0.6;
        nz += (th.vx / sp) * side * 0.6;
        const l = Math.hypot(nx, nz);
        nx /= l;
        nz /= l;
      }
      r.dx = th.x + nx * REACT.contact - x;
      r.dz = th.z + nz * REACT.contact - z;
      if (into && (r.phase !== "stagger" || r.t < REACT.stagger * 0.5)) {
        const push = Math.min(4, REACT.shove + REACT.shovePerSpeed * sp);
        r.phase = "stagger";
        r.t = r.span = REACT.stagger;
        r.vx = nx * push;
        r.vz = nz * push;
        r.lx = nx;
        r.lz = nz;
        r.kind = "bump";
        r.seq++;
        r.ax = th.x;
        r.az = th.z;
        speak(r, BUMP_LINES);
        started = "bump";
      }
      continue;
    }
    // Something driving at them: will it pass close enough to hit them, and soon?
    const vv = th.vx * th.vx + th.vz * th.vz;
    if (vv < REACT.moving * REACT.moving || r.phase === "leap") continue;
    const sp = Math.sqrt(vv);
    const along = (px * th.vx + pz * th.vz) / sp; // how far ahead of its centre they are
    const reachIn = (along - th.long) / sp; // seconds until its front gets to them
    if (along < -th.long || reachIn > REACT.horizon) continue;
    // Across its path: positive to its right.
    const across = (-px * th.vz + pz * th.vx) / sp;
    const need = th.half + REACT.clear;
    if (Math.abs(across) >= need) continue;
    // Dive to whichever side they're already on (or the right, dead ahead), clear of its side.
    const side = across > 0.05 ? 1 : across < -0.05 ? -1 : r.seq % 2 ? -1 : 1;
    const sx = (-th.vz / sp) * side, sz = (th.vx / sp) * side;
    const dist = need - Math.abs(across) + 0.5;
    const time = Math.max(0.08, Math.min(REACT.leap, reachIn * 0.85));
    r.phase = "leap";
    r.t = r.span = time;
    r.vx = (sx * dist) / time;
    r.vz = (sz * dist) / time;
    r.lx = sx;
    r.lz = sz;
    r.kind = "dodge";
    r.seq++;
    r.ax = th.x;
    r.az = th.z;
    r.face = Math.atan2(-pz, -px);
    speak(r, DODGE_LINES);
    started = "dodge";
  }

  // Keep facing whoever did it while they're still close.
  const near = threats.find((th) => Math.abs(th.y - y) <= REACT.reach && Math.hypot(th.x - x - r.dx, th.z - z - r.dz) < 15);
  if (near && (r.phase === "stagger" || r.phase === "grumble")) {
    r.ax = near.x;
    r.az = near.z;
  }

  switch (r.phase) {
    case "stagger": {
      r.dx += r.vx * dt;
      r.dz += r.vz * dt;
      const k = Math.exp(-REACT.slow * dt);
      r.vx *= k;
      r.vz *= k;
      r.t -= dt;
      const u = 1 - r.t / r.span;
      r.lean = REACT.staggerLean * Math.sin(Math.PI * Math.min(1, u * 1.4));
      r.walk = Math.hypot(r.vx, r.vz);
      r.backward = true;
      r.face = Math.atan2(r.az - z - r.dz, r.ax - x - r.dx);
      if (r.t <= 0) toGrumble(r);
      break;
    }
    case "leap": {
      r.dx += r.vx * dt;
      r.dz += r.vz * dt;
      r.t -= dt;
      const u = Math.min(1, 1 - r.t / r.span);
      r.hop = Math.sin(Math.PI * u) * REACT.hop;
      r.lean = REACT.diveLean * Math.sin(Math.PI * Math.min(1, u * 1.2));
      r.walk = 0;
      r.backward = false;
      if (r.t <= 0) {
        r.hop = 0;
        toGrumble(r);
        r.t += 0.3;
      }
      break;
    }
    case "grumble": {
      r.t -= dt;
      r.lean *= Math.exp(-8 * dt);
      r.walk = 0;
      const want = Math.atan2(r.az - z - r.dz, r.ax - x - r.dx);
      r.face = r.face === null ? want : r.face + angleDelta(r.face, want) * Math.min(1, dt * 6);
      if (r.t <= 0) r.phase = "return";
      break;
    }
    case "return": {
      const d = Math.hypot(r.dx, r.dz);
      r.lean = 0;
      if (d < 0.05) {
        r.phase = "none";
        r.dx = r.dz = 0;
        r.walk = 0;
        r.face = null;
        break;
      }
      const step = Math.min(d, REACT.back * dt);
      const nx = r.dx - (r.dx / d) * step, nz = r.dz - (r.dz / d) * step;
      // Wait rather than walk back into you, or back into the path of a car that's still rolling.
      const wait = threats.find(
        (th) =>
          Math.abs(th.y - y) <= REACT.reach &&
          (th.onFoot ? Math.hypot(x + nx - th.x, z + nz - th.z) < REACT.contact + 0.25 : Math.hypot(th.vx, th.vz) > REACT.moving && Math.hypot(x + r.dx - th.x, z + r.dz - th.z) < 15),
      );
      if (wait) {
        r.walk = 0;
        if (!wait.onFoot) r.face = Math.atan2(wait.z - z - r.dz, wait.x - x - r.dx);
        break;
      }
      r.dx = nx;
      r.dz = nz;
      r.walk = REACT.back;
      r.backward = false;
      r.face = Math.atan2(-r.dz, -r.dx);
      break;
    }
    default:
      r.walk = 0;
  }

  // Never shoved further than maxPush (a dive goes as far as it must to get clear).
  const d = Math.hypot(r.dx, r.dz);
  const cap = r.kind === "dodge" ? maxPush + 4 : maxPush;
  if (d > cap) {
    r.dx *= cap / d;
    r.dz *= cap / d;
  }
  return started;
}

/** Is anything going on (so a far-off person can skip the work)? */
export const reacting = (r: Reaction) => r.phase !== "none" || r.sayFor > 0;

/** The pose a reaction asks for, if any: talking with their hands while they grumble. */
export const reactionPose = (r: Reaction): "talk" | null => (r.phase === "grumble" ? "talk" : null);

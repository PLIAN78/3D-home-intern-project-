import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { runtime } from "../core/runtime";
import { host } from "../core/simHost";
import { useAudio } from "../core/audio";
import { useGame } from "../story/store";
import { inLake, LAKE_Y, terrainHeight } from "../world/terrain";
import { CITY_PAVING } from "../world/owawa";
import { MALL } from "../world/mall";
import { OFFICE } from "../world/office";
import { inNorthCity, inRect } from "../world/v6";
import { WORLD_HALF } from "../world/map";
import { surfaceAt, treesNear, type Surface } from "../world/surfaces";
import { CLIP_SPEED } from "../assets/people";
import { FOOT, JETPACK } from "../sim/character";
import type { BankId } from "./catalog";
import { LoopVoice, playSound, preloadSounds } from "./sounds";
import { music } from "./music";

/** Footstep bank for each surface. */
export const STEP_BANK: Record<Surface, BankId> = {
  grass: "step-grass",
  leaves: "step-leaves",
  concrete: "step-concrete",
  stone: "step-stone",
  sand: "step-sand",
  dirt: "step-dirt",
  boards: "step-boards",
  floor: "step-floor",
  carpet: "step-carpet",
  water: "step-water",
};

/** How loud each surface's steps are relative to the others (soft ground is quieter). */
const STEP_LEVEL: Record<Surface, number> = { grass: 0.55, leaves: 0.7, concrete: 0.5, stone: 0.5, sand: 0.6, dirt: 0.6, boards: 0.75, floor: 0.55, carpet: 0.5, water: 0.55 };

/** The clips' cycle lengths (s): a walk or run cycle is two steps, a crawl cycle two strokes. */
const WALK_CYCLE = 1.067, RUN_CYCLE = 0.733, SWIM_CYCLE = 1.4;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Steps per second at a ground speed, matching how fast the character's walk
 * or run animation plays (models/PersonModel picks the clip and its speed the
 * same way), so each footstep lands with a foot.
 */
export function stepRate(speed: number) {
  if (speed < 0.15) return 0;
  if (speed < 2.6) return (2 * clamp(speed / CLIP_SPEED.walk, 0.55, 1.9)) / WALK_CYCLE;
  return (2 * clamp(speed / CLIP_SPEED.run, 0.7, 2)) / RUN_CYCLE;
}

/** Arm strokes per second while swimming (the crawl is played at this speed). */
export const strokeRate = (speed: number) => (2 * clamp(0.35 + speed * 0.4, 0.35, 1.6)) / SWIM_CYCLE;

const ALL_BANKS: BankId[] = [...Object.values(STEP_BANK), "jump", "land", "land-hard", "swim", "splash", "drip", "shore-wave", "bird"];

/**
 * Starts the music when the game starts (and stops it when it's switched off),
 * and loads the sound banks.
 */
export function SoundDirector() {
  const phase = useGame((s) => s.phase);
  const musicOn = useAudio((s) => s.music);
  const playing = phase !== "title";
  useEffect(() => {
    music.setWanted(playing && musicOn);
  }, [playing, musicOn]);
  useEffect(() => {
    if (playing) preloadSounds(ALL_BANKS);
  }, [playing]);
  return null;
}

/** The player's footsteps (by surface), jumps, landings, swimming strokes and splashes. */
export function PlayerSounds() {
  const st = useRef({ grounded: true, swimming: false, airborne: 0, vy: 0, step: 0, stroke: 0, onFoot: true });
  useFrame((_, rawDt) => {
    const s = host.sim;
    if (!s) return;
    const dt = Math.min(rawDt, 0.1);
    const m = st.current;
    const p = s.player;
    const onFoot = s.control.kind === "foot";
    if (!onFoot || !m.onFoot) {
      // Getting in or out of something: start afresh, no landing or splash.
      Object.assign(m, { grounded: p.grounded, swimming: p.swimming, airborne: 0, vy: 0, step: 0.5, stroke: 0.5, onFoot });
      return;
    }
    const speed = p.speed;
    const surface = () => surfaceAt(p.x, p.z, p.y);
    const step = (volume: number, delay = 0) => {
      const sf = surface();
      playSound(STEP_BANK[sf], { volume: volume * STEP_LEVEL[sf], delay, jitter: 0.07 });
    };

    // Into and out of deep water.
    if (p.swimming && !m.swimming) {
      const fall = Math.max(0, -m.vy);
      if (m.airborne > 0.2 || fall > 3) playSound("splash", { volume: clamp(0.35 + fall / 14, 0.35, 1), rate: fall > 10 ? 0.9 : 1 });
      else playSound("swim", { volume: 0.5 });
      m.stroke = 0.4;
    } else if (!p.swimming && m.swimming) playSound("drip", { volume: 0.4 });

    if (p.swimming) {
      m.stroke += dt * strokeRate(speed);
      if (m.stroke >= 1) {
        m.stroke -= 1;
        playSound("swim", { volume: clamp(0.22 + speed * 0.12, 0.22, 0.65), jitter: 0.08 });
      }
    } else if (p.grounded) {
      // Landing: both feet, plus a thud for anything more than a hop.
      if (!m.grounded && m.airborne > 0.12) {
        const fall = Math.max(0, -m.vy);
        step(clamp(0.45 + fall / 12, 0.45, 1));
        step(clamp(0.35 + fall / 14, 0.35, 0.9), 0.05 + Math.random() * 0.03);
        if (fall > JETPACK.hardLanding) playSound("land-hard", { volume: clamp(fall / 22, 0.6, 1) });
        else if (fall > 4.5) playSound("land", { volume: clamp((fall - 3) / 10, 0.2, 0.7) });
        m.step = 0.15;
      }
      // Walking and running: a step each time a foot comes down.
      const rate = stepRate(speed);
      if (rate > 0) {
        m.step += dt * rate;
        if (m.step >= 1) {
          m.step -= 1;
          step(clamp(0.35 + speed / (FOOT.run * 1.6), 0.35, 0.95));
        }
      } else m.step = 0.55; // the first step from standing comes quickly
    }
    // Jumping off the ground: a push-off step and the rustle of clothes.
    // (Leaving the ground going up is a jump or a jetpack lift-off; walking off a ledge starts downward.)
    if (m.grounded && !p.grounded && !p.swimming && !m.swimming && p.vel.y > 0.5) {
      step(0.45);
      playSound("jump", { volume: 0.32, jitter: 0.1 });
    }

    m.airborne = p.grounded || p.swimming ? 0 : m.airborne + dt;
    m.vy = p.vel.y;
    m.grounded = p.grounded;
    m.swimming = p.swimming;
    m.onFoot = onFoot;
  }, -5);
  return null;
}

/** Nearest water within reach, as a closeness weight 0..1 (rings of samples around the point). */
function waterNear(x: number, z: number) {
  const rings: [number, number][] = [[8, 1], [22, 0.75], [45, 0.45], [80, 0.2]];
  for (const [r, w] of rings)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + r;
      if (inLake(x + Math.cos(a) * r, z + Math.sin(a) * r)) return w;
    }
  return 0;
}

/** How much a point is in the city (0..1), easing off over 120 m outside it. */
function cityness(x: number, z: number) {
  for (const [pad, w] of [[0, 1], [40, 0.7], [80, 0.4], [120, 0.15]] as const) if (inRect(x, z, CITY_PAVING, pad) || inNorthCity(x, z, pad)) return w;
  return 0;
}

let voices: Record<"forest" | "water" | "wind" | "traffic", LoopVoice> | null = null;
function silenceAmbience() {
  if (voices) for (const x of Object.values(voices)) x.setLevel(0, 0.5);
}

/**
 * Where you are, as sound: birds and leaves in the country and the woods,
 * water near the river and lakes (with waves on the beaches), wind up high,
 * traffic downtown. Quieter inside buildings and vehicles.
 */
export function Ambience() {
  const t = useRef({ acc: 1, bird: 6, wave: 3 });
  useEffect(() => silenceAmbience, []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.25);
    const m = t.current;
    m.acc += dt;
    m.bird -= dt;
    m.wave -= dt;
    if (m.acc < 0.25) return;
    m.acc = 0;
    voices ??= { forest: new LoopVoice("forest"), water: new LoopVoice("water"), wind: new LoopVoice("wind"), traffic: new LoopVoice("traffic") };
    const v = voices;
    const f = runtime.body;
    const kind = f.control.kind;
    const indoors = inRect(f.x, f.z, MALL) || inRect(f.x, f.z, { x0: OFFICE.centre[0] - OFFICE.w / 2, z0: OFFICE.centre[1] - OFFICE.d / 2, x1: OFFICE.centre[0] + OFFICE.w / 2, z1: OFFICE.centre[1] + OFFICE.d / 2 });
    // In a car, a plane or a helicopter the engine covers most of it; on a horse, a boat or a jet ski you hear it all.
    const shut = indoors ? 0.2 : kind === "vehicle" || kind === "plane" || kind === "heli" ? 0.4 : 1;
    const ground = terrainHeight(f.x, f.z);
    const up = clamp((f.y - Math.max(ground, LAKE_Y) - 8) / 45, 0, 1);
    const city = cityness(f.x, f.z);
    const suburb = Math.abs(f.x) < WORLD_HALF && Math.abs(f.z) < WORLD_HALF ? 1 : 0;
    const water = Math.max(waterNear(f.x, f.z), host.sim?.player.swimming && kind === "foot" ? 1 : 0) * (1 - up * 0.6);
    const woods = clamp(treesNear(f.x, f.z) / 14, 0, 1);
    const nature = (1 - city) * (0.55 + 0.45 * woods) * (1 - up * 0.8);
    const wind = Math.max(up, clamp((ground - 18) / 35, 0, 1) * 0.7, water * 0.15);
    const traffic = Math.max(city, suburb * 0.15) * (1 - up);
    v.forest.setLevel(0.55 * nature * shut);
    v.water.setLevel(0.6 * water * shut);
    v.wind.setLevel(0.42 * wind * shut);
    v.traffic.setLevel(0.32 * traffic * shut, 2.5);
    // A songbird now and then, somewhere in the trees.
    if (m.bird <= 0) {
      m.bird = 7 + Math.random() * 16;
      if (nature > 0.35 && shut === 1) playSound("bird", { volume: (0.12 + Math.random() * 0.2) * nature, rate: 0.85 + Math.random() * 0.3, pan: Math.random() * 1.6 - 0.8, jitter: 0, bus: "ambience" });
    }
    // Small waves on the shore.
    if (m.wave <= 0) {
      m.wave = 3.5 + Math.random() * 4;
      if (water >= 0.75 && kind === "foot" && !host.sim?.player.swimming) playSound("shore-wave", { volume: 0.4 * water, pan: Math.random() * 1.2 - 0.6, jitter: 0.05, bus: "ambience" });
    }
  });
  return null;
}

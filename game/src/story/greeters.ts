import type { Outfit } from "../models/human";
import { TOWNSFOLK } from "../models/human";
import { CAMPUS_BUILDINGS } from "../world/campus";
import { MALL_STORES } from "../world/mall";
import { LANDMARKS, type LandmarkId, type V2 } from "../world/map";
import { BUSINESSES, STATION_ACCESS, V6_BUILDINGS } from "../world/v6";
import { GEAR_GARAGE } from "./missions";
import { PLACES, type PlaceId } from "./places";

/**
 * Someone at the front of every place you can buy from or get a side job at:
 * the shops and services in town, Owawa's businesses, the strip malls, the
 * airport, the campus gym and student centre, the express stations (an
 * attendant on the forecourt) and the mall's shops (a clerk behind each
 * counter). They stand beside the door, facing the street, with a sign over
 * their head (a coin where you can buy things, a "!" where there's work),
 * so you can see from down the street where to go and who to talk to.
 *
 * Talking to them is the same as using the door: the prompt names them
 * ("Talk to Amara at Ridge Motors").
 */
export type GreeterKind = "shop" | "job" | "travel";
export interface Greeter {
  /** "place:dealer", "garage", "biz:travel", "v6:terminal", "station:ridge", "mall:mall-books". */
  id: string;
  name: string;
  /** The establishment, as the prompt names it. */
  place: string;
  at: V2;
  /** The way they face: +x is 0 (as for the locals). */
  facing: number;
  outfit: Outfit;
  kind: GreeterKind;
  /** Inside the mall (no sign over their head: the shopfronts say it). */
  indoors?: boolean;
}

/** How close you need to be to a greeter to talk to them (m). */
export const GREETER_REACH = 2.6;

const NAMES = [
  "Amara", "Ben", "Carmen", "Dmitri", "Esi", "Farah", "Gus", "Hana", "Ivan", "Jasmine", "Kofi", "Lena", "Mateo",
  "Nadia", "Omar", "Paige", "Quinn", "Rafael", "Saanvi", "Theo", "Uma", "Victor", "Wren", "Xavier", "Yara", "Zane",
  "Aiko", "Bruno", "Clara", "Diego", "Elena", "Felix", "Grace", "Hugo", "Isla", "Jamal", "Kira", "Luis", "Mira",
  "Nico", "Olivia", "Pablo", "Rania", "Simone", "Tomas", "Ines", "Kenji", "Lucia", "Moses", "Nora", "Oscar", "Pria",
];

/** "MAPLE TRAVEL AGENCY" → "Maple Travel Agency". */
export const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s+·-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());

/** Outward along the street (unit), and a sideways direction along the frontage. */
const unit = (v: V2): V2 => {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
};
const angle = (v: V2) => Math.atan2(v[1], v[0]);

type Draft = Omit<Greeter, "name" | "outfit"> & { uniform: string };
const drafts: Draft[] = [];

/**
 * Stand `side` metres along the frontage from a door (`door` on the pavement,
 * `out` the way the building faces), `back` metres nearer the wall.
 */
function beside(door: V2, out: V2, side = 2.2, back = 0): V2 {
  const [nx, nz] = unit(out);
  return [door[0] - nz * side - nx * back, door[1] + nx * side - nz * back];
}

// Ridge's shops and services (story/places.ts): the door is on the pavement, the building faces north or south.
for (const id of Object.keys(PLACES) as PlaceId[]) {
  const p = PLACES[id], m = LANDMARKS[id as LandmarkId];
  const centre: V2 = m ? [m.position[0], m.position[1]] : [p.door[0], p.door[1] - 1];
  const out: V2 = [0, Math.sign(p.door[1] - centre[1]) || 1];
  drafts.push({ id: `place:${id}`, place: p.name, at: beside(p.door, out, 2.3, id === "bank" ? 2 : 0.8), facing: angle(out), kind: "shop", uniform: ["#1d3b6a", "#2f5e3f", "#7a2e2e", "#2f8f9d", "#b5553c", "#3c6e6e", "#495a6e"][drafts.length % 7] });
}

// The Gear Garage kiosk by the sales centre (its counter faces north).
drafts.push({ id: "garage", place: "the Gear Garage", at: [GEAR_GARAGE[0] - 1.2, GEAR_GARAGE[1] + 0.3], facing: -Math.PI / 2, kind: "shop", uniform: "#e3a01b" });

// Owawa's businesses (police and the job centre hand out work).
for (const b of BUSINESSES) {
  const work = b.services.some((s) => s.kind === "gig");
  drafts.push({ id: `biz:${b.id}`, place: titleCase(b.name), at: beside(b.door, b.facing, 2.2), facing: angle(b.facing), kind: work ? "job" : "shop", uniform: b.colour });
}

// Shops in buildings without a business of their own: strip malls, markets, the island, the airport, campus.
const business = new Set(BUSINESSES.map((b) => b.name));
for (const x of V6_BUILDINGS) {
  if (!(x.kind === "shop" || x.id === "terminal" || x.id === "gym") || business.has(x.name)) continue;
  const campus = CAMPUS_BUILDINGS.find((c) => c.id === x.id);
  const door: V2 = x.door ?? [x.at[0], x.at[1] + x.size[1] / 2 + 3];
  const out: V2 = campus ? campus.doorOut : [0, 1];
  // Campus doors are just outside the wall (under the canopy): stand a little further out and along.
  drafts.push({ id: `v6:${x.id}`, place: titleCase(x.name), at: beside(door, out, campus ? 3.2 : 2.4, campus ? -0.7 : 1.5), facing: angle(out), kind: x.id === "terminal" ? "travel" : "shop", uniform: x.id === "terminal" ? "#1f4f8a" : ["#2f5e3f", "#8c3b5e", "#c94a3c", "#5c6066"][drafts.length % 4] });
}

// Express stations: an attendant on the forecourt, beside the lift.
for (const a of STATION_ACCESS) {
  const mid: V2 = [(a.door[0] + a.exit[0]) / 2, (a.door[1] + a.exit[1]) / 2];
  drafts.push({ id: `station:${a.id}`, place: `${a.name} station`, at: beside(mid, a.face, 2.8), facing: angle(a.face), kind: "travel", uniform: "#1f4f8a" });
}

// The mall: a clerk behind every counter, facing the concourse.
for (const s of MALL_STORES) {
  const toSpot = unit([s.spot[0] - s.counter[0], s.spot[1] - s.counter[1]]);
  drafts.push({ id: `mall:${s.id}`, place: titleCase(s.name), at: [s.counter[0] - toSpot[0] * 1.0, s.counter[1] - toSpot[1] * 1.0], facing: angle(toSpot), kind: s.id === "mall-desk" ? "job" : "shop", uniform: s.colour, indoors: true });
}

/** Everyone, with a name and a uniform in the place's colour. */
export const GREETERS: Greeter[] = drafts.map(({ uniform, ...d }, i) => {
  const base = TOWNSFOLK[(i * 7) % 9];
  return { ...d, name: NAMES[i % NAMES.length], outfit: { ...base, shirt: uniform, hat: undefined, vest: d.kind === "travel" ? "#f2b707" : undefined, scale: undefined } };
});

const byId = new Map(GREETERS.map((g) => [g.id, g]));
export const greeter = (id: string) => byId.get(id);

/** The prompt for a place with someone at it ("Talk to Amara at Ridge Motors"), or the place's own wording. */
export function greet(id: string, fallback: string) {
  const g = byId.get(id);
  return g ? `Talk to ${g.name} at ${g.place}` : fallback;
}

/** Within reach of the place's greeter (in addition to its door). */
export function nearGreeter(id: string, x: number, z: number) {
  const g = byId.get(id);
  return !!g && Math.hypot(x - g.at[0], z - g.at[1]) < GREETER_REACH;
}

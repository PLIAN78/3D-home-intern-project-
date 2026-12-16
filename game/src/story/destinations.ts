import { runtime } from "../core/runtime";
import { host } from "../core/simHost";
import { CAMPUS_BUILDINGS } from "../world/campus";
import { LANDMARKS, PEN, type V2 } from "../world/map";
import { OFFICE } from "../world/office";
import { CITY_HALL_DOOR, SQUARE } from "../world/owawa";
import { COTTAGE, DOCK_LAND, LAKE_Y, PLAY_HALF, terrainHeight } from "../world/terrain";
import { ISLANDS, NORTH_BEACH, riverWidth, riverZ } from "../world/v6";
import { CAMP_HOST, MOUNTAIN } from "../world/wilds";
import { GREETERS, titleCase } from "./greeters";
import { useGame } from "./store";
import { useV6 } from "./v6Store";

/**
 * Places you can find on the map and fast travel to: the neighbourhoods and
 * landmarks, every shop, service, job and station with someone at the door
 * (story/greeters.ts), and the university's buildings.
 */
export type DestinationGroup = "Places" | "Shops & services" | "Work" | "Travel" | "University of Vataloo";
export interface Destination {
  id: string;
  name: string;
  group: DestinationGroup;
  /** Where to arrive (fast travel finds free ground near it). */
  at: V2;
  /** Extra words it can be found by. */
  also?: string;
}

const P = (m: { position: [number, number] | number[] }): V2 => [m.position[0], m.position[1]];
const beachX = (NORTH_BEACH.x0 + NORTH_BEACH.x1) / 2;

const PLACES: Destination[] = [
  { id: "sales", name: "Caivan Sales Centre", group: "Places", at: P(LANDMARKS.sales), also: "caivan ridge home start" },
  { id: "factory", name: "Panel Factory", group: "Places", at: P(LANDMARKS.factory), also: "raj" },
  { id: "mall", name: "Ridge Centre Mall", group: "Places", at: P(LANDMARKS.mall), also: "shopping" },
  { id: "school", name: "Public School", group: "Places", at: P(LANDMARKS.school) },
  { id: "office", name: "Caivan Office", group: "Places", at: [OFFICE.centre[0], OFFICE.centre[1]], also: "work career" },
  { id: "park", name: "Ridge Park", group: "Places", at: P(LANDMARKS.park) },
  { id: "tower", name: "Water Tower", group: "Places", at: P(LANDMARKS.tower) },
  { id: "farm", name: "Goat Farm", group: "Places", at: [PEN.centre[0], PEN.centre[1]], also: "gail goats pen" },
  { id: "cottage", name: "Rosa's Cottage", group: "Places", at: [COTTAGE.position[0], COTTAGE.position[1]], also: "rosa" },
  { id: "campground", name: "Pine Hollow Campground", group: "Places", at: CAMP_HOST, also: "camp camping" },
  { id: "mountain", name: "Mount Tamarack", group: "Places", at: [MOUNTAIN.at[0], MOUNTAIN.at[1]], also: "summit hike" },
  { id: "meadows-beach", name: "Meadows Beach", group: "Places", at: [245, -440], also: "north meadows swim" },
  { id: "riverside-beach", name: "Riverside Beach", group: "Places", at: [beachX, riverZ(beachX) - riverWidth(beachX) / 2 - 12], also: "swim river" },
  { id: "dock", name: "Heron Lake boat dock", group: "Places", at: DOCK_LAND, also: "boat lake" },
  { id: "island", name: "Heron Gardens Island", group: "Places", at: [ISLANDS[0].at[0], ISLANDS[0].at[1]], also: "river island gardens" },
  { id: "cityhall", name: "Owawa City Hall", group: "Places", at: CITY_HALL_DOOR, also: "downtown" },
  { id: "square", name: "Owawa Square", group: "Places", at: [(SQUARE.x0 + SQUARE.x1) / 2, SQUARE.z1 + 4], also: "downtown" },
  { id: "airport", name: "Owawa Regional Airport", group: "Places", at: [-760, -150], also: "planes helicopter training terminal" },
];

const GROUP_OF = { shop: "Shops & services", job: "Work", travel: "Travel" } as const;
/** Someone at the door of every shop, service, job and station (not the mall's counters: the mall is one place). */
const AT_DOORS: Destination[] = (() => {
  const seen = new Set<string>();
  const out: Destination[] = [];
  for (const g of GREETERS) {
    if (g.indoors) continue;
    const name = g.place.replace(/^the /, "");
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: g.id, name: name[0].toUpperCase() + name.slice(1), group: GROUP_OF[g.kind], at: g.at });
  }
  return out;
})();

const CAMPUS: Destination[] = CAMPUS_BUILDINGS.map((b) => ({
  id: `campus:${b.id}`,
  name: titleCase(b.name.replace(/^UNIVERSITY OF VATALOO - /, "")),
  group: "University of Vataloo" as const,
  at: [b.door[0] + b.doorOut[0] * 3, b.door[1] + b.doorOut[1] * 3] as V2,
  also: `${b.code} vataloo campus university`,
}));

export const DESTINATIONS: Destination[] = [...PLACES, ...AT_DOORS, ...CAMPUS];
export const DESTINATION_GROUPS: DestinationGroup[] = ["Places", "Shops & services", "Work", "Travel", "University of Vataloo"];

/** Destinations matching a search: every word must appear in the name, group or extra words. */
export function findDestinations(query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return DESTINATIONS;
  return DESTINATIONS.filter((d) => {
    const text = `${d.name} ${d.group} ${d.also ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  }).sort((a, b) => Number(!a.name.toLowerCase().startsWith(words[0])) - Number(!b.name.toLowerCase().startsWith(words[0])));
}

/** Free ground near `to`: on land, inside the play area, with room to stand (and to park, in a vehicle). */
export function landingSpot(to: V2, room: (x: number, z: number) => boolean): V2 | null {
  for (let r = 0; r <= 60; r += 3) {
    const n = r === 0 ? 1 : Math.max(8, Math.round((Math.PI * 2 * r) / 3));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = to[0] + Math.cos(a) * r, z = to[1] + Math.sin(a) * r;
      if (Math.abs(x) > PLAY_HALF - 12 || Math.abs(z) > PLAY_HALF - 12) continue;
      if (terrainHeight(x, z) < LAKE_Y + 0.3) continue;
      if (room(x, z)) return [x, z];
    }
  }
  return null;
}

/**
 * Takes you (and whatever you're driving or riding) to `to`. Not while flying
 * or sailing, on the express or inside a building: it says why instead.
 * Returns whether you went.
 */
export function fastTravel(to: V2, name: string): boolean {
  const s = host.sim, g = useGame.getState(), v = useV6.getState();
  if (!s || g.phase !== "playing") return false;
  const kind = s.control.kind;
  const no = (why: string) => (g.toast(why), false);
  if (kind === "heli" || kind === "plane") return no("Land first, then fast travel.");
  if (kind === "boat") return no("Bring the boat in to the dock first.");
  if (v.ride !== null) return no("Get off the train first.");
  if (v.interior) return no("Step outside first.");
  const vehicle = kind === "vehicle" || kind === "animal";
  const spot = landingSpot(to, (x, z) => s.isFree(x, z) && (!vehicle || (s.isFree(x + 2.4, z) && s.isFree(x - 2.4, z) && s.isFree(x, z + 2.4) && s.isFree(x, z - 2.4))));
  if (!spot) return no(`There's no room to arrive at ${name}.`);
  // Arrive facing the place (or the way you were going, if you're right on it).
  const dx = to[0] - spot[0], dz = to[1] - spot[1];
  const heading = Math.hypot(dx, dz) > 0.5 ? Math.atan2(dz, dx) : runtime.body.heading;
  s.teleport(spot[0], spot[1], 0, heading);
  runtime.cameraYaw = heading;
  g.toast(`Fast travelled to ${name}`);
  return true;
}

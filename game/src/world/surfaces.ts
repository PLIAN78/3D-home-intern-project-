import { CAIVAN_RIDGE, PAVED, type V2 } from "./map";
import { COTTAGE, COUNTRY_ROADS, inLake, LAKE_Y, terrainHeight } from "./terrain";
import { CITY_PAVING, OWAWA_ROADS, SQUARE } from "./owawa";
import { BEACH } from "./shoreline";
import { MALL } from "./mall";
import { OFFICE } from "./office";
import { deckAt } from "./lake";
import { isPaved } from "./paving";
import { MEADOW_PAVING } from "./meadows";
import { PLAZA_POLYGON, CAMPUS_WALKWAYS } from "./campus";
import { distanceToSegment, inNorthCity, inRect, NORTH_ROADS, onIslandWalk, onNorthBeach, onStationAccess, riverWidth, riverZ, type V6Road } from "./v6";
import { CAMP_TRAIL, CAMPGROUND, mountainHeight } from "./wilds";
import { TREES } from "../core/simHost";

/**
 * What the ground underfoot is made of, for footsteps: worked out from the
 * same layout the ground is drawn from (roads and sidewalks, paving, beaches,
 * trails, jetties, the woods, the buildings you can walk into).
 */
export type Surface = "grass" | "leaves" | "concrete" | "stone" | "sand" | "dirt" | "boards" | "floor" | "carpet" | "water";

const STREETS: V6Road[] = [...CAIVAN_RIDGE.roads, ...OWAWA_ROADS, ...NORTH_ROADS];

/** Road, boulevard (grass) or sidewalk at (x, z), from the nearest street's cross-section. */
function street(x: number, z: number): Surface | null {
  for (const r of STREETS) {
    const d = distanceToSegment(x, z, r.from, r.to);
    if (d > r.width / 2 + r.boulevardWidth + r.sidewalkWidth) continue;
    return d < r.width / 2 ? "concrete" : d < r.width / 2 + r.boulevardWidth ? "grass" : "concrete";
  }
  for (const r of COUNTRY_ROADS) if (r.nearest(x, z).d < r.width / 2 + 0.6) return "concrete";
  return null;
}

function inPolygon(x: number, z: number, poly: V2[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

const lineDist = (x: number, z: number, pts: V2[]) => pts.slice(1).reduce((m, p, i) => Math.min(m, distanceToSegment(x, z, pts[i], p)), Infinity);

/** Trees per 16 m cell, for the forest floor. */
const CELL = 16;
let woods: Map<number, number> | null = null;
const cellKey = (cx: number, cz: number) => cx * 4096 + cz;
/** Trees within about 24 m (for the forest floor, and the birdsong). */
export function treesNear(x: number, z: number) {
  if (!woods) {
    woods = new Map();
    for (const t of TREES) {
      const k = cellKey(Math.floor(t.position[0] / CELL), Math.floor(t.position[1] / CELL));
      woods.set(k, (woods.get(k) ?? 0) + 1);
    }
  }
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  let n = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) n += woods.get(cellKey(cx + i, cz + j)) ?? 0;
  return n;
}

/** The surface at a point; `y` is the feet's height (to tell decks, bridges and floors from the ground below). */
export function surfaceAt(x: number, z: number, y = terrainHeight(x, z)): Surface {
  // Standing in the shallows.
  if (y < LAKE_Y - 0.02 && inLake(x, z)) return "water";
  // Jetties and piers.
  const deck = deckAt(x, z);
  if (deck !== null && Math.abs(y - deck) < 0.6) return "boards";
  // Indoors: the office's carpet, the mall's hard floor, the cottage's boards.
  if (inRect(x, z, { x0: OFFICE.centre[0] - OFFICE.w / 2, z0: OFFICE.centre[1] - OFFICE.d / 2, x1: OFFICE.centre[0] + OFFICE.w / 2, z1: OFFICE.centre[1] + OFFICE.d / 2 })) return "carpet";
  if (inRect(x, z, MALL)) return "concrete";
  if (Math.hypot(x - COTTAGE.position[0], z - COTTAGE.position[1]) < 6) return "floor";
  // Up on something (a bridge deck, a platform, a roof): hard surface.
  const ground = terrainHeight(x, z);
  if (y > ground + 1.2) return "concrete";
  // Streets, then everything paved.
  const s = street(x, z);
  if (s) return s;
  if (inRect(x, z, SQUARE)) return "grass";
  if (inRect(x, z, CITY_PAVING) || MEADOW_PAVING.some((p) => inRect(x, z, p))) return "concrete";
  for (const p of PAVED) if (inRect(x, z, p)) return p.kind === "parking" ? "concrete" : "grass";
  if (isPaved(x, z, y) || inNorthCity(x, z)) return "concrete";
  if (inPolygon(x, z, PLAZA_POLYGON) || onStationAccess(x, z) || onIslandWalk(x, z) || CAMPUS_WALKWAYS.some((w) => lineDist(x, z, w.points) < w.width / 2)) return "stone";
  // Beaches: sand from the water's edge to the beach's depth.
  if (x > BEACH.x0 && x < BEACH.x1) {
    const edge = riverZ(x) + riverWidth(x) / 2;
    if (z > edge - 6 && z < edge + BEACH.depth) return "sand";
  }
  if (onNorthBeach(x, z)) return "sand";
  // The woods: the camp trail and clearing, the mountain's upper slopes, the forest floor.
  if (lineDist(x, z, CAMP_TRAIL) < 2 || Math.hypot(x - CAMPGROUND.at[0], z - CAMPGROUND.at[1]) < 12) return "dirt";
  if (mountainHeight(x, z) > 28) return "dirt";
  if (treesNear(x, z) >= 6) return "leaves";
  return "grass";
}

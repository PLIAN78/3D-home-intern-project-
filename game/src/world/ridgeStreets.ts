import { RING_JUNCTIONS, siteRoads } from "./campus";
import { CAIVAN_RIDGE, collisionBoxes } from "./map";
import { culDeSacs, streetNodes, type RoadEnd } from "./streetJunctions";
import { COUNTRY_ROADS } from "./terrain";

/**
 * The town's streets as the site builder draws them: Ring Road left out (it
 * has its own mesh), its side streets stopped at its edge, and streets that
 * end in a field trimmed back for a turning circle. Shared by the ground
 * (World), its corner and paint details (StreetDetails) and the grass mask.
 */

/** The country roads' ends, where they meet the town's streets. */
export const COUNTRY_ENDS: RoadEnd[] = COUNTRY_ROADS.flatMap((r) => [
  { id: r.name, at: r.points[0], toward: r.points[1], width: r.width },
  { id: r.name + " end", at: r.points[r.points.length - 1], toward: r.points[r.points.length - 2], width: r.width },
]);

/** Streets that end in a field (not at Ring Road, a country road, a lot or a building) get a turning circle. */
const STATIC_BOXES = collisionBoxes({});
export const { streets: RIDGE_STREETS, bulbs: RIDGE_BULBS } = culDeSacs(siteRoads(CAIVAN_RIDGE.roads), ([x, z]) => {
  const near = (p: readonly number[], r: number) => Math.hypot(p[0] - x, p[1] - z) < r;
  return (
    !RING_JUNCTIONS.some((j) => near(j.cut, 2)) &&
    !COUNTRY_ENDS.some((e) => near(e.at, 2)) &&
    !CAIVAN_RIDGE.lots.some((l) => near([l.position[0], l.position[2]], 15 + Math.max(l.width, l.depth) / 2)) &&
    !STATIC_BOXES.some((b) => x > b.x0 - 15 && x < b.x1 + 15 && z > b.z0 - 15 && z < b.z1 + 15)
  );
});

/** Where street ends meet (corners, Ys, tapers). */
export const RIDGE_NODES = streetNodes(RIDGE_STREETS, COUNTRY_ENDS);

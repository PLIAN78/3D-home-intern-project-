import { OWAWA_ROADS } from "./owawa";
import { ribbonJunctions, trimToRibbons } from "./streetRibbon";
import { NORTH_ROADS, RIVER_WALK, riverfrontZ, type V6Road } from "./v6";

/**
 * The riverfront street along the north shore, drawn as one bending ribbon
 * (streetRibbon.ts) instead of 24 straight pieces, with a junction wherever a
 * street meets it: Owawa's north-south streets and Downtown's Lyon, Elgin and
 * Kent from the north, the two bridge stubs and Owawa Road from the south.
 */
export const RIVERFRONT_DIMS = { width: 9, boulevardWidth: 2, sidewalkWidth: 2 };
export const isRiverfront = (id: string) => id.startsWith("riverfront-");

/** Owawa Road (a country road) stops at the riverfront's south sidewalk: its apron runs from there to the centre line. */
const OWAWA_ROAD_END: V6Road & { apronAll: true } = { id: "owawa-road-end", from: [690, -585], to: [690, riverfrontZ(690)], width: 9, boulevardWidth: 2, sidewalkWidth: 2, apronAll: true };

export const RIVERFRONT_JUNCTIONS = ribbonJunctions(RIVER_WALK, false, RIVERFRONT_DIMS, [...NORTH_ROADS.filter((r) => !isRiverfront(r.id)), ...(OWAWA_ROADS as V6Road[]), OWAWA_ROAD_END]);

/** A street as its site builder draws it: the riverfront left out, the streets that meet it stopped at its edge. */
export const riverfrontTrim = <T extends { id: string; from: [number, number]; to: [number, number] }>(roads: T[]): T[] => roads.filter((r) => !isRiverfront(r.id)).map((r) => trimToRibbons(r, RIVERFRONT_JUNCTIONS));

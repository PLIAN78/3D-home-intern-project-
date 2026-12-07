import { mountainHeight } from "./wilds";
import { naturalHeight, PLAY_HALF, terrainHeight } from "./terrain";

/**
 * Heights where the playable ground meets the countryside beyond it
 * (Countryside.tsx draws both).
 */

/** The hill grid's height at a vertex: the terrain, tucked just under the community ground where that is flat. */
export function gridHeight(x: number, z: number) {
  const h = terrainHeight(x, z);
  return h === 0 ? -0.04 : h;
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Over this distance past the playable area, the ground goes from the playable edge to the open hills. */
const EDGE_BLEND = 450;

/**
 * Ground height beyond the playable area. It starts exactly at the playable
 * ground's edge (which is levelled for the campus, the suburbs, the airport and
 * the river) and eases into the natural hills, so nothing steps up or down at
 * the boundary.
 */
export function horizonHeight(x: number, z: number) {
  const cx = Math.max(-PLAY_HALF, Math.min(PLAY_HALF, x)), cz = Math.max(-PLAY_HALF, Math.min(PLAY_HALF, z));
  const out = Math.hypot(x - cx, z - cz);
  const natural = naturalHeight(x, z) + mountainHeight(x, z);
  if (out >= EDGE_BLEND) return natural;
  const edge = gridHeight(cx, cz);
  return edge + (natural - edge) * smoothstep(0, EDGE_BLEND, out);
}


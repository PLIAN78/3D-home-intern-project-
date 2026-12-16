import { ISLAND_SHIFT, riverWidth, riverZ, WATER_LEVEL } from "./v6";

/**
 * The plank jetties and piers: the boat dock at the end of Lake Road, Elias's
 * jetty and the harbour piers on Heron Gardens Island, and the riverside
 * pier. Kept apart from lake.ts so the terrain can grade the shore up (or
 * down) to meet each deck where it starts, with no step onto the planks.
 */

/** Plank decks: axis-aligned, walkable, standing on posts in the water. */
export const JETTIES:{x0:number;z0:number;x1:number;z1:number}[]=[
 {x0:-561.6,z0:-570,x1:-558.4,z1:-520},
 {x0:-551,z0:-570,x1:-549,z1:-542},
 {x0:-562,z0:-544,x1:-548,z1:-542},
 {x0:-564,z0:-526,x1:-548,z1:-523},
 // On Heron Gardens Island (laid out where it used to be, then moved with it): Elias's jetty and the harbour piers.
 ...[
  {x0:-789,z0:-657,x1:-757,z1:-654},
  {x0:-620,z0:-620,x1:-618,z1:-577},
  {x0:-610,z0:-604,x1:-608,z1:-577},
  {x0:-621,z0:-604,x1:-607,z1:-602},
 ].map(j=>({x0:j.x0+ISLAND_SHIFT[0],x1:j.x1+ISLAND_SHIFT[0],z0:j.z0+ISLAND_SHIFT[1],z1:j.z1+ISLAND_SHIFT[1]})),
 ...[418,424].map(x=>({x0:x-1,z0:riverZ(420)-riverWidth(420)/2-12,x1:x+1,z1:riverZ(420)-riverWidth(420)/2+32})),
 {x0:417,z0:riverZ(420)-riverWidth(420)/2+5,x1:425,z1:riverZ(420)-riverWidth(420)/2+7},
];
export const DECK_Y = WATER_LEVEL + 0.9;

/** Distance (m) from a point to a jetty's deck outline (0 on the deck). */
export function jettyDistance(j: { x0: number; z0: number; x1: number; z1: number }, x: number, z: number) {
  return Math.hypot(Math.max(j.x0 - x, 0, x - j.x1), Math.max(j.z0 - z, 0, z - j.z1));
}

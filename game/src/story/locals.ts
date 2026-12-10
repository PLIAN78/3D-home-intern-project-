import type { Outfit } from "../models/human";
import { lotFront, type V2 } from "../world/map";
import { riverWidth, riverZ } from "../world/v6";
import type { DialogId } from "./dialogs";

/**
 * People around the map with a favour to ask: one in each corner of the
 * region, from the airport to the top of Mount Tamarack. Talk to them (E) to
 * take the job; their steps and pay are in gigs.ts, the conversation in
 * dialogs.ts, the rules in v6Store.ts (v6Offer and tick).
 */
export interface Local {
  id: string;
  /** Short name, for the prompt and the map. */
  name: string;
  /** Who they are, under their name. */
  role: string;
  at: V2;
  /** Which way they face when you're not near (radians, as atan2(z, x)). */
  facing: number;
  outfit: Outfit;
  /** The side job they give (gigs.ts). */
  gig: string;
  /** What they say when they ask, and after you've helped. */
  ask: DialogId;
  thanks: DialogId;
}

/** Meadows Beach (south bank) and Riverside Beach (north bank): a spot on the sand at x. */
const southBeach = (x: number): V2 => [x, riverZ(x) + riverWidth(x) / 2 + 18];
const northBeach = (x: number): V2 => [x, riverZ(x) - riverWidth(x) / 2 - 15];

export const LOCALS: Local[] = [
  {
    id: "dev",
    name: "Dev",
    role: "Airport ground crew",
    at: [-648, -112],
    facing: 0,
    outfit: { skin: "#8d5a3b", shirt: "#2f3a4a", pants: "#30343c", shoes: "#1f1f22", hair: "#151010", vest: "#ff7a00", hat: { kind: "cap", color: "#2f3a4a" } },
    gig: "lost-luggage",
    ask: "dev_ask",
    thanks: "dev_thanks",
  },
  {
    id: "otto",
    name: "Otto",
    role: "Rail fan",
    at: [-510, -436],
    facing: Math.PI,
    outfit: { skin: "#e0b08f", shirt: "#56705a", pants: "#6b5a46", shoes: "#3b2b1d", hair: "#c9c4bb", hat: { kind: "cap", color: "#7a2e2e" } },
    gig: "rail-loop",
    ask: "otto_ask",
    thanks: "otto_thanks",
  },
  {
    id: "leo",
    name: "Leo",
    role: "Street musician",
    at: [640, -615],
    facing: -Math.PI / 2,
    outfit: { skin: "#c68863", shirt: "#3a3a3a", pants: "#2c2f36", shoes: "#3a2a20", hair: "#241810", longHair: true },
    gig: "gig-posters",
    ask: "leo_ask",
    thanks: "leo_thanks",
  },
  {
    id: "okafor",
    name: "Dr. Okafor",
    role: "Ecologist, University of Vataloo",
    at: [472, 566],
    facing: Math.PI / 2,
    outfit: { skin: "#6e4630", shirt: "#d8d2c4", pants: "#3a3f4a", shoes: "#2a2a2a", hair: "#0f0c0a" },
    gig: "creek-samples",
    ask: "okafor_ask",
    thanks: "okafor_thanks",
  },
  {
    id: "noor",
    name: "Noor",
    role: "Hiker",
    at: [-703, 776],
    facing: Math.PI,
    outfit: { skin: "#d9a77f", shirt: "#c4562f", pants: "#4a5160", shoes: "#3b2b1d", hair: "#1a1410", longHair: true, hat: { kind: "cap", color: "#2f6f4f" } },
    gig: "summit",
    ask: "noor_ask",
    thanks: "noor_thanks",
  },
  {
    id: "june",
    name: "June",
    role: "North Meadows neighbour",
    at: lotFront("nm-lot-36", 2),
    facing: -Math.PI / 2,
    outfit: { skin: "#e8c4a0", shirt: "#8a4a5c", pants: "#4a4f5c", shoes: "#2a2a2a", hair: "#d8d4cc", longHair: true, hat: { kind: "straw", color: "#e2c78a" } },
    gig: "welcome-baskets",
    ask: "june_ask",
    thanks: "june_thanks",
  },
  {
    id: "tess",
    name: "Tess",
    role: "Lifeguard, Meadows Beach",
    at: southBeach(245),
    facing: -Math.PI / 2,
    outfit: { skin: "#c68863", shirt: "#d23a3a", pants: "#d23a3a", shoes: "#e8e2d4", hair: "#7a5432", longHair: true },
    gig: "kite",
    ask: "tess_ask",
    thanks: "tess_thanks",
  },
  {
    id: "ravi",
    name: "Ravi",
    role: "Commuter",
    at: [-146, 667],
    facing: 0,
    outfit: { skin: "#a8714f", shirt: "#3a4b5c", pants: "#2c2f36", shoes: "#1f1f22", hair: "#151010" },
    gig: "laptop",
    ask: "ravi_ask",
    thanks: "ravi_thanks",
  },
];

export const localById = (id: string) => LOCALS.find((l) => l.id === id);

/** How close you come to talk (m). */
export const LOCAL_REACH = 3.2;

/** Where the quest items are: the suitcase off the runway's far end, the kite on Riverside Beach. */
export const SUITCASE: V2 = [-875, 262];
export const KITE: V2 = northBeach(-245);
/** June's welcome baskets go to two new homes. */
export const BASKET_HOMES: { label: string; at: V2 }[] = [
  { label: "the new home at Lot 33, Fieldstone Avenue", at: lotFront("nm-lot-33", -3) },
  { label: "the new home at Lot 46, Clover Crescent", at: lotFront("nm-lot-46", -3) },
];

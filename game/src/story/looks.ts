import { OUTFITS, type Outfit } from "../models/human";

/**
 * The colours and hats you can pick for your character: in the character
 * creator before you play (free) and at Northline Outfitters (for a price).
 * The player's model takes any colour (its regions are tinted in the shader,
 * models/PersonModel.tsx); these are the ones offered.
 */
export const SKIN = ["#f6dcc6", "#f3d2b8", "#e8b796", "#d9a77f", "#c99572", "#c68863", "#a8714d", "#8d5a3b", "#7a4b31", "#6e4630", "#5a3826", "#4f3222"];
export const HAIR = ["#121010", "#2b1d14", "#4a2f1c", "#5a3a22", "#8a5a2b", "#b0703a", "#c9a15a", "#e2c993", "#b9b2a6", "#8c2f2a", "#3d5a8c", "#6b4a8a", "#2f7a6a", "#d07aa0"];
export const SHIRTS = ["#2f4f75", "#e9e4da", "#7a2e2e", "#56705a", "#2b2f36", "#b88a3a", "#5d4a7a", "#3c6e6e", "#c4472d", "#e0a43a", "#3f7fbf", "#8fb3c9", "#d9c7a7", "#a23b5d", "#4f5d2f", "#f2f2ee"];
export const PANTS = ["#3a3f4a", "#1f3a5f", "#2c2f36", "#6b5a46", "#8c8578", "#3d4a3a", "#4a5d7a", "#c8bfa8", "#5a2f2f", "#1b1c1e"];
export const SHOES = ["#4a3424", "#1f1f22", "#f2f2f2", "#7a4a2a", "#9a2f2a", "#2f4f75", "#c8a46a", "#5d6066"];
export const HATS: { label: string; hat: Outfit["hat"] }[] = [
  { label: "None", hat: undefined },
  { label: "Hard hat", hat: { kind: "hardhat", color: "#f5c400" } },
  { label: "White hard hat", hat: { kind: "hardhat", color: "#ffffff" } },
  { label: "Cap", hat: { kind: "cap", color: "#1f3a5f" } },
  { label: "Red cap", hat: { kind: "cap", color: "#9a2f2a" } },
  { label: "Straw hat", hat: { kind: "straw", color: "#d8b25a" } },
];
export const VEST = OUTFITS.player.vest;

/** Which of HATS an outfit wears (0: none). */
export const hatIndex = (o: Outfit) => Math.max(0, HATS.findIndex((h) => JSON.stringify(h.hat ?? null) === JSON.stringify(o.hat ?? null)));

/** A copy of an outfit with only the fields the wardrobe sets (a look to keep or save). */
export function lookOf(o: Outfit): Outfit {
  return { skin: o.skin, shirt: o.shirt, pants: o.pants, shoes: o.shoes, hair: o.hair, longHair: !!o.longHair, vest: o.vest, hat: o.hat ? { ...o.hat } : undefined };
}

/** Is this a look the creator could have made (every colour a string, a known hat)? Guards a saved look. */
export function validLook(o: unknown): o is Outfit {
  const l = o as Outfit;
  const hex = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
  return !!l && hex(l.skin) && hex(l.shirt) && hex(l.pants) && (l.shoes === undefined || hex(l.shoes)) && (l.hair === undefined || hex(l.hair)) && (l.vest === undefined || hex(l.vest)) && (l.hat === undefined || (["hardhat", "straw", "cap"].includes(l.hat.kind) && hex(l.hat.color)));
}

/** A random look from the palettes (the creator's shuffle button). */
export function randomLook(rand = Math.random): Outfit {
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length) % list.length];
  return { skin: pick(SKIN), hair: pick(HAIR), longHair: rand() < 0.45, shirt: pick(SHIRTS), pants: pick(PANTS), shoes: pick(SHOES), hat: pick(HATS).hat, vest: rand() < 0.3 ? VEST : undefined };
}

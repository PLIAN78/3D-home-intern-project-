import { create } from "zustand";
import { useSettings } from "./settings";

/**
 * Sound captions: when sound captions are on, sounds that tell you something
 * (a splash, coins, a success chime, a crash) show a short caption above the
 * prompt for a few seconds. Footsteps, strokes and ambience aren't captioned.
 */

export const CAPTIONS: Record<string, string> = {
  splash: "Splash",
  "land-hard": "Heavy landing",
  cash: "Coins",
  good: "Success chime",
  bad: "Error buzz",
  fanfare: "Fanfare",
  pickup: "Pick-up chime",
  crash: "Crash",
  thud: "Thud",
};

export interface Caption { id: number; text: string; until: number }

const SHOW_MS = 2600;
let next = 1;

export const useCaptions = create<{ list: Caption[] }>()(() => ({ list: [] }));

/** Caption a sound by its id (ignored when captions are off or the sound has none). */
export function caption(sound: string, now = Date.now()) {
  const text = CAPTIONS[sound];
  if (text) captionText(text, now);
}

/** Show any caption text, such as the name of a new music track. */
export function captionText(text: string, now = Date.now()) {
  if (!useSettings.getState().captions) return;
  const live = useCaptions.getState().list.filter((c) => c.until > now && c.text !== text);
  useCaptions.setState({ list: [...live, { id: next++, text, until: now + SHOW_MS }].slice(-3) });
}

/** Drop captions whose time is up. */
export function expireCaptions(now = Date.now()) {
  const list = useCaptions.getState().list;
  if (list.some((c) => c.until <= now)) useCaptions.setState({ list: list.filter((c) => c.until > now) });
}

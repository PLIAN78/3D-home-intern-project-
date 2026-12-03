import data from "./catalog.json";

/**
 * The game's recorded audio (music, ambience loops, effect banks), as built by
 * scripts/audio/build.mjs from assets-src/audio/sounds.source.json. Every
 * recording is CC0; the credits are listed anyway.
 */
export interface SoundSource {
  name: string;
  author: string;
  license: string;
  page: string;
  notice?: string;
}
export interface Track {
  id: string;
  title: string;
  file: string;
  seconds: number;
  bytes: number;
  source: string;
}
export interface Loop {
  file: string;
  seconds: number;
  bytes: number;
  source: string;
  about: string;
}
export interface Bank {
  files: { file: string; seconds: number; bytes: number }[];
  source: string;
  about: string;
}

export type LoopId = "forest" | "wind" | "water" | "traffic";
export type BankId =
  | "step-grass"
  | "step-leaves"
  | "step-concrete"
  | "step-stone"
  | "step-sand"
  | "step-dirt"
  | "step-boards"
  | "step-floor"
  | "step-carpet"
  | "step-water"
  | "jump"
  | "land"
  | "land-hard"
  | "swim"
  | "splash"
  | "drip"
  | "shore-wave"
  | "bird";

export const AUDIO = data as unknown as {
  sources: Record<string, SoundSource>;
  music: Track[];
  loops: Record<LoopId, Loop>;
  banks: Record<BankId, Bank>;
};

export const audioUrl = (file: string) => import.meta.env.BASE_URL + file;

export const trackAuthor = (t: Track) => AUDIO.sources[t.source]?.author ?? "";

/** Every recording the game plays, with what it's used for (for the Credits screen). */
export function soundCredits() {
  const uses = new Map<string, string[]>();
  const add = (sid: string, what: string) => uses.set(sid, [...(uses.get(sid) ?? []), what]);
  for (const t of AUDIO.music) add(t.source, `“${t.title}”`);
  for (const [id, l] of Object.entries(AUDIO.loops)) add(l.source, `${id} ambience`);
  for (const b of Object.values(AUDIO.banks)) add(b.source, b.about.toLowerCase());
  return [...uses].map(([sid, what]) => ({ ...AUDIO.sources[sid], uses: [...new Set(what)] }));
}

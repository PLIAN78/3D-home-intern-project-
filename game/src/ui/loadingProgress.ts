/**
 * When the loading screen may go: the world has drawn a few frames, nothing
 * urgent has been waiting for a moment (new requests keep arriving while the
 * town sets itself up), and the screen has been up long enough not to flash.
 * It goes anyway after MAX_WAIT, and the rest loads as you play.
 */
export const CALM = 0.7;
export const MIN_SHOWN = 1.2;
export const MAX_WAIT = 45;
/** Frames the world must have drawn (the first compiles its shaders). */
export const FRAMES = 3;

export interface LoadTrack {
  /** When the screen came up (s). */
  start: number;
  /** Loads finished before it came up (not counted). */
  base: number;
  /** The fraction shown so far (it never goes back). */
  shown: number;
  /** Since when nothing urgent has been waiting (s), or null. */
  calmSince: number | null;
}

export const startTrack = (now: number, finished: number): LoadTrack => ({ start: now, base: finished, shown: 0, calmSince: null });

/** Advances the track; returns the fraction to show (0–1) and whether the screen may go. */
export function stepTrack(t: LoadTrack, status: { finished: number; waiting: number }, frames: number, now: number): { progress: number; ready: boolean } {
  const done = Math.max(0, status.finished - t.base);
  const total = done + status.waiting;
  const drawn = frames >= FRAMES;
  // Files are most of the wait; the last stretch is the world drawing its first frames.
  const files = total ? done / total : 1;
  const target = Math.min(0.98, files * 0.92 + (drawn ? 0.06 : 0));
  t.shown = Math.max(t.shown, target);
  t.calmSince = drawn && status.waiting === 0 ? (t.calmSince ?? now) : null;
  const ready = (t.calmSince !== null && now - t.calmSince >= CALM && now - t.start >= MIN_SHOWN) || now - t.start >= MAX_WAIT;
  if (ready) t.shown = 1;
  return { progress: t.shown, ready };
}

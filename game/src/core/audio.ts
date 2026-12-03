import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * The game's one audio context and its mixer. Everything audible goes through
 * the master gain, so the volume control and mute apply to all of it:
 *
 *   effects (footsteps, splashes, engines, blips) ─┐
 *   ambience (birds, water, wind, traffic) ────────┼─ master ─ speakers
 *   music (the calm soundtrack, its own volume) ───┘
 *
 * The context starts on the first key press or click, as browsers require.
 */
interface AudioSettings {
  /** 0..1, as shown on the slider. */
  volume: number;
  muted: boolean;
  /** Background music on, and its own volume (0..1, under the master volume). */
  music: boolean;
  musicVolume: number;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleMusic: () => void;
  setMusicVolume: (v: number) => void;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const useAudio = create<AudioSettings>()(
  persist(
    (set, get) => ({
      volume: 0.7,
      muted: false,
      music: true,
      musicVolume: 0.55,
      setVolume: (v) => {
        set({ volume: clamp01(v), muted: false });
        applyVolume();
      },
      toggleMute: () => {
        set({ muted: !get().muted });
        applyVolume();
      },
      toggleMusic: () => {
        set({ music: !get().music });
        applyVolume();
      },
      setMusicVolume: (v) => {
        set({ musicVolume: clamp01(v), music: v > 0 });
        applyVolume();
      },
    }),
    { name: "caivan-audio", partialize: (s) => ({ volume: s.volume, muted: s.muted, music: s.music, musicVolume: s.musicVolume }) },
  ),
);

export interface Buses {
  ctx: AudioContext;
  /** Master output (what the old code called `out`). */
  out: GainNode;
  effects: GainNode;
  ambience: GainNode;
  music: GainNode;
}

let buses: Buses | null = null;

/** The slider is linear; loudness isn't, so square it. */
export function masterGain(s: { volume: number; muted: boolean } = useAudio.getState()) {
  return s.muted ? 0 : s.volume * s.volume;
}

/** The music bus's gain (under the master). */
export function musicGain(s: { music: boolean; musicVolume: number } = useAudio.getState()) {
  return s.music ? s.musicVolume * s.musicVolume : 0;
}

function applyVolume() {
  if (!buses) return;
  const t = buses.ctx.currentTime;
  buses.out.gain.setTargetAtTime(masterGain(), t, 0.04);
  buses.music.gain.setTargetAtTime(musicGain(), t, 0.25);
}

/** The context and its buses, or null where Web Audio isn't available. */
export function audioBuses(): Buses | null {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  try {
    if (!buses) {
      const ctx = new AudioContext();
      const out = ctx.createGain();
      out.gain.value = masterGain();
      out.connect(ctx.destination);
      const bus = (g: number) => {
        const n = ctx.createGain();
        n.gain.value = g;
        n.connect(out);
        return n;
      };
      buses = { ctx, out, effects: bus(1), ambience: bus(1), music: bus(musicGain()) };
      // Hidden tab: the game stops drawing, so stop the sound too.
      document.addEventListener("visibilitychange", () => void (document.hidden ? ctx.suspend() : ctx.resume()));
      // Some browsers only let a context start inside a click or key press.
      const unlock = () => {
        if (ctx.state === "suspended" && !document.hidden) void ctx.resume();
      };
      window.addEventListener("pointerdown", unlock, true);
      window.addEventListener("keydown", unlock, true);
    }
    if (buses.ctx.state === "suspended" && !document.hidden) void buses.ctx.resume();
    return buses;
  } catch {
    return null;
  }
}

/** The context and the master output (engines and synthesised effects). */
export function audio(): { ctx: AudioContext; out: GainNode } | null {
  const b = audioBuses();
  return b && { ctx: b.ctx, out: b.effects };
}

/** Is sound on at all (so callers can skip building nodes)? */
export function audible() {
  return masterGain() > 0;
}

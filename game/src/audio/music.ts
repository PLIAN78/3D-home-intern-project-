import { create } from "zustand";
import { audioBuses, masterGain, musicGain } from "../core/audio";
import { AUDIO, audioUrl, type Track } from "./catalog";
import { captionText } from "../core/captions";

/**
 * The calm soundtrack: the tracks in a shuffled order (all of them before any
 * repeats), streamed one at a time from an <audio> element through the music
 * bus. Each fades in, fades out over its last seconds, and is followed by a
 * short quiet spell (the ambience carries on) before the next begins.
 */

export const useMusic = create<{ track: Track | null }>()(() => ({ track: null }));

const FADE_IN = 4;
const FADE_OUT = 4;
/** Quiet between tracks (seconds), at random in this range. */
const GAP: [number, number] = [8, 20];

/** A shuffled order of all the tracks, not starting with `avoid`. */
export function shuffled(n: number, avoid = -1, rnd = Math.random): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (n > 1 && order[0] === avoid) [order[0], order[n - 1]] = [order[n - 1], order[0]];
  return order;
}

class MusicPlayer {
  private el: HTMLAudioElement | null = null;
  private fader: GainNode | null = null;
  private order: number[] = [];
  private index = -1;
  private wanted = false;
  private gapTimer: ReturnType<typeof setTimeout> | null = null;
  private fadingOut = false;
  private waitingForGesture = false;

  /** Music should be playing (the game is on and music is switched on). */
  setWanted(on: boolean) {
    if (on === this.wanted) return;
    this.wanted = on;
    if (on) {
      if (this.el && this.el.src && !this.el.ended && this.el.currentTime > 0) this.resume();
      else this.queue(1.5);
    } else this.pause();
  }

  /** Skip to the next track now. */
  next() {
    if (!this.wanted || !AUDIO.music.length) return;
    this.clearGap();
    if (this.el && !this.el.paused) {
      this.fadeTo(0, 0.8);
      setTimeout(() => this.playNext(), 900);
    } else this.playNext();
  }

  private setup(): HTMLAudioElement | null {
    if (this.el) return this.el;
    if (typeof Audio === "undefined") return null;
    const el = new Audio();
    el.preload = "auto";
    const b = audioBuses();
    if (b) {
      try {
        const node = b.ctx.createMediaElementSource(el);
        this.fader = b.ctx.createGain();
        this.fader.gain.value = 0;
        node.connect(this.fader).connect(b.music);
      } catch {
        this.fader = null;
      }
    }
    el.addEventListener("timeupdate", () => {
      // Fade out over the last few seconds (some of the tracks are loops and stop abruptly).
      if (!this.fadingOut && el.duration && el.duration - el.currentTime < FADE_OUT) {
        this.fadingOut = true;
        this.fadeTo(0, Math.max(0.3, el.duration - el.currentTime));
      }
    });
    el.addEventListener("ended", () => {
      useMusic.setState({ track: null });
      if (this.wanted) this.queue(GAP[0] + Math.random() * (GAP[1] - GAP[0]));
    });
    document.addEventListener("visibilitychange", () => {
      if (!this.wanted || !el.src) return;
      if (document.hidden) el.pause();
      else if (!el.ended && el.currentTime > 0) void el.play().catch(() => undefined);
    });
    this.el = el;
    return el;
  }

  private queue(seconds: number) {
    this.clearGap();
    this.gapTimer = setTimeout(() => {
      this.gapTimer = null;
      if (this.wanted) this.playNext();
    }, seconds * 1000);
  }

  private clearGap() {
    if (this.gapTimer) clearTimeout(this.gapTimer);
    this.gapTimer = null;
  }

  private playNext() {
    const el = this.setup();
    if (!el || !AUDIO.music.length) return;
    this.index++;
    if (this.index >= this.order.length) {
      this.order = shuffled(AUDIO.music.length, this.order[this.order.length - 1]);
      this.index = 0;
    }
    const track = AUDIO.music[this.order[this.index]];
    this.fadingOut = false;
    el.src = audioUrl(track.file);
    useMusic.setState({ track });
    captionText(`Music: ${track.title}`);
    this.fadeTo(0, 0.01);
    this.start(el);
  }

  private start(el: HTMLAudioElement) {
    void el
      .play()
      .then(() => this.fadeTo(1, FADE_IN))
      .catch(() => {
        // Not allowed to start yet (no click or key press so far): try again on the next one.
        if (this.waitingForGesture) return;
        this.waitingForGesture = true;
        const retry = () => {
          window.removeEventListener("pointerdown", retry, true);
          window.removeEventListener("keydown", retry, true);
          this.waitingForGesture = false;
          if (this.wanted && this.el && this.el.paused) this.start(this.el);
        };
        window.addEventListener("pointerdown", retry, true);
        window.addEventListener("keydown", retry, true);
      });
  }

  private resume() {
    if (!this.el) return;
    this.clearGap();
    this.start(this.el);
  }

  private pause() {
    this.clearGap();
    const el = this.el;
    if (!el || el.paused) return;
    this.fadeTo(0, 0.8);
    setTimeout(() => {
      if (!this.wanted) el.pause();
    }, 900);
  }

  private fadeTo(level: number, seconds: number) {
    const b = audioBuses();
    if (this.fader && b) {
      const g = this.fader.gain, t = b.ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(level, t + seconds);
    } else if (this.el) {
      // No Web Audio: the element's own volume (with the master and music volumes folded in).
      this.el.volume = Math.min(1, level * masterGain() * musicGain());
    }
  }
}

export const music = new MusicPlayer();


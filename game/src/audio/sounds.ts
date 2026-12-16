import { audible, audioBuses } from "../core/audio";
import { caption } from "../core/captions";
import { AUDIO, audioUrl, type BankId, type LoopId } from "./catalog";

/**
 * Recorded sound effects and ambience loops. Banks are fetched and decoded the
 * first time they're wanted (or preloaded), then played as one-shot buffer
 * sources with a random variant and a little pitch and level variation so a
 * run of footsteps never sounds mechanical.
 */

interface Clip {
  buffer: AudioBuffer;
  /** Where the sound starts and stops in the decoded buffer (seconds), past any encoder padding. */
  start: number;
  end: number;
}

/**
 * The audible part of a decoded file: MP3 decoders differ on whether they keep
 * the encoder's priming and padding (near-silent samples at both ends), so
 * find the sound itself.
 */
export function audibleSpan(channels: Float32Array[], sampleRate: number, threshold = 2e-4): { start: number; end: number } {
  const n = channels[0]?.length ?? 0;
  const loud = (i: number) => channels.some((c) => Math.abs(c[i]) > threshold);
  let a = 0;
  while (a < n && !loud(a)) a++;
  let b = n - 1;
  while (b > a && !loud(b)) b--;
  if (a >= b) return { start: 0, end: n / sampleRate };
  return { start: a / sampleRate, end: (b + 1) / sampleRate };
}

const channelsOf = (b: AudioBuffer) => Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));

const decoded = new Map<string, Promise<Clip | null>>();
function clip(file: string): Promise<Clip | null> {
  let p = decoded.get(file);
  if (!p) {
    const b = audioBuses();
    p = !b
      ? Promise.resolve(null)
      : fetch(audioUrl(file))
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status} ${file}`))))
          .then((data) => b.ctx.decodeAudioData(data))
          .then((buffer) => ({ buffer, ...audibleSpan(channelsOf(buffer), buffer.sampleRate) }))
          .catch((e) => {
            console.warn("sound", file, e);
            return null;
          });
    decoded.set(file, p);
  }
  return p;
}

const banks = new Map<BankId, Clip[]>();
const loading = new Set<BankId>();

/** Starts loading banks so they're ready before they're needed. */
export function preloadSounds(ids: BankId[]) {
  for (const id of ids) loadBank(id);
}

function loadBank(id: BankId) {
  if (banks.has(id) || loading.has(id)) return;
  const bank = AUDIO.banks[id];
  if (!bank) return;
  loading.add(id);
  void Promise.all(bank.files.map((f) => clip(f.file))).then((clips) => {
    loading.delete(id);
    const ok = clips.filter((c): c is Clip => !!c);
    if (ok.length) banks.set(id, ok);
  });
}

const last = new Map<BankId, number>();
const played = new Map<BankId, number>();

/** What's loaded and how often each bank has played (for checking the game's sound from the console). */
export function soundStats() {
  return { loaded: [...banks.keys()], played: Object.fromEntries(played) };
}

export interface PlayOptions {
  /** Linear gain (1 = as levelled). */
  volume?: number;
  /** Playback rate (pitch and speed). */
  rate?: number;
  /** Random spread on rate (±) and on volume (±, as a fraction). */
  jitter?: number;
  /** Stereo position, −1 (left) to 1 (right). */
  pan?: number;
  /** Seconds from now. */
  delay?: number;
  /** Which mixer bus (effects unless said otherwise). */
  bus?: "effects" | "ambience";
}

/** Plays a random variant from a bank (skipped, and the bank fetched, if it isn't loaded yet). */
export function playSound(id: BankId, o: PlayOptions = {}) {
  caption(id);
  if (!audible()) return;
  const clips = banks.get(id);
  if (!clips) {
    loadBank(id);
    return;
  }
  const b = audioBuses();
  if (!b || b.ctx.state !== "running") return;
  // A random variant, never the same one twice in a row.
  let i = Math.floor(Math.random() * clips.length);
  if (clips.length > 1 && i === last.get(id)) i = (i + 1) % clips.length;
  last.set(id, i);
  played.set(id, (played.get(id) ?? 0) + 1);
  const c = clips[i];
  const jitter = o.jitter ?? 0.06;
  const src = b.ctx.createBufferSource();
  src.buffer = c.buffer;
  src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * jitter);
  const g = b.ctx.createGain();
  g.gain.value = Math.max(0, (o.volume ?? 1) * (1 + (Math.random() * 2 - 1) * jitter * 2));
  src.connect(g);
  let tail: AudioNode = g;
  if (o.pan && "createStereoPanner" in b.ctx) {
    const p = b.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, o.pan));
    g.connect(p);
    tail = p;
  }
  tail.connect(o.bus === "ambience" ? b.ambience : b.effects);
  const at = b.ctx.currentTime + (o.delay ?? 0);
  src.start(at, c.start, c.end - c.start);
  src.onended = () => {
    src.disconnect();
    tail.disconnect();
    g.disconnect();
  };
}

/**
 * A looping ambience bed with its own level: starts silent (at a random point
 * in the loop) once its recording is decoded, and follows `setLevel`.
 */
export class LoopVoice {
  private gain: GainNode | null = null;
  private level = 0;
  private started = false;

  constructor(readonly id: LoopId) {}

  /** Eases toward a level (linear gain) over about `seconds`. */
  setLevel(level: number, seconds = 1.5) {
    this.level = level;
    if (level > 0.001 && !this.started) this.start();
    const b = audioBuses();
    if (b && this.gain) this.gain.gain.setTargetAtTime(level, b.ctx.currentTime, seconds / 3);
  }

  private start() {
    const b = audioBuses();
    const loop = AUDIO.loops[this.id];
    if (!b || !loop) return;
    this.started = true;
    void clip(loop.file).then((c) => {
      if (!c) return;
      const g = b.ctx.createGain();
      g.gain.value = 0;
      g.connect(b.ambience);
      const src = b.ctx.createBufferSource();
      src.buffer = c.buffer;
      src.loop = true;
      src.loopStart = c.start;
      src.loopEnd = c.end;
      src.connect(g);
      src.start(b.ctx.currentTime, c.start + Math.random() * (c.end - c.start) * 0.9);
      this.gain = g;
      g.gain.setTargetAtTime(this.level, b.ctx.currentTime, 0.8);
    });
  }
}

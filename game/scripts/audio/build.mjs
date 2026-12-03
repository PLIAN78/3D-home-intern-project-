#!/usr/bin/env node
/**
 * Builds the game's music, ambience and sound effects from the recordings in
 * game/assets-raw/audio, as described by game/assets-src/audio/sounds.source.json.
 *
 *   node game/scripts/audio/build.mjs            build everything
 *   node game/scripts/audio/build.mjs --only=step-grass,swim
 *
 * Needs ffmpeg (with libmp3lame) on the PATH. No npm packages.
 *
 * Music: trimmed of silence and loudness-normalised (two-pass EBU R128) to a
 * quiet −20 LUFS, MP3 VBR. Ambience: a stretch of each recording made into a
 * seamless loop (its tail crossfaded into its head), levelled by RMS.
 * Effects: trimmed to the sound (onset to decay), faded, each levelled to the
 * same short-term loudness so the variants of a bank match, MP3 (mono unless
 * marked stereo). Swim strokes are cut from longer recordings at their
 * strongest bursts.
 *
 * Writes public/audio/{music,ambience,sfx}/…, src/audio/catalog.json, and the
 * audio sections of CREDITS.md and ASSETS.md.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GAME = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const RAW = join(GAME, "assets-raw/audio");
const OUT = join(GAME, "public/audio");
const SPEC = JSON.parse(readFileSync(join(GAME, "assets-src/audio/sounds.source.json"), "utf8"));
const SR = 44100;
const only = (process.argv.find((a) => a.startsWith("--only=")) ?? "").slice(7).split(",").filter(Boolean);
const wanted = (id) => !only.length || only.includes(id);

const db = (v) => 20 * Math.log10(Math.max(v, 1e-9));
const fromDb = (d) => 10 ** (d / 20);

function run(args, input) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-y", ...args], { input, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg ${args.join(" ")}\n${r.stderr}`);
  return r;
}

/** Decodes any file to 44.1 kHz float samples, one array per channel. */
function decode(file, channels) {
  const r = run(["-v", "error", "-i", join(RAW, file), "-ac", String(channels), "-ar", String(SR), "-f", "f32le", "-"]);
  const all = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength / 4);
  const n = all.length / channels;
  return Array.from({ length: channels }, (_, c) => {
    const ch = new Float32Array(n);
    for (let i = 0; i < n; i++) ch[i] = all[i * channels + c];
    return ch;
  });
}

function encode(chans, out, quality) {
  const n = chans[0].length, k = chans.length;
  const inter = new Float32Array(n * k);
  for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) inter[i * k + c] = chans[c][i];
  mkdirSync(dirname(out), { recursive: true });
  run(["-v", "error", "-f", "f32le", "-ar", String(SR), "-ac", String(k), "-i", "-", "-c:a", "libmp3lame", "-q:a", String(quality), out], Buffer.from(inter.buffer));
  return statSync(out).size;
}

const mix = (chans) => (chans.length === 1 ? chans[0] : chans[0].map((v, i) => chans.reduce((s, c) => s + c[i], 0) / chans.length));
const slice = (chans, a, b) => chans.map((c) => c.slice(Math.max(0, a), Math.min(c.length, b)));
const peakOf = (chans) => Math.max(...chans.map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));

/** Loudest RMS over any `win`-second window (short-term loudness, roughly). */
function loudest(x, win = 0.05) {
  const w = Math.max(1, Math.round(win * SR));
  let s = 0, best = 0;
  for (let i = 0; i < x.length; i++) {
    s += x[i] * x[i];
    if (i >= w) s -= x[i - w] * x[i - w];
    if (i >= w - 1) best = Math.max(best, s / w);
  }
  return Math.sqrt(Math.max(best, s / Math.max(1, Math.min(w, x.length))));
}

function rms(x) {
  let s = 0;
  for (const v of x) s += v * v;
  return Math.sqrt(s / x.length);
}

function gain(chans, g) {
  for (const c of chans) for (let i = 0; i < c.length; i++) c[i] *= g;
}

/** Level so the loudest 50 ms sits at `target` dBFS, never peaking over `ceiling`. */
function level(chans, target = -16, ceiling = -1) {
  const m = mix(chans);
  const g = Math.min(fromDb(target) / Math.max(loudest(m), 1e-6), fromDb(ceiling) / Math.max(peakOf(chans), 1e-6));
  gain(chans, g);
  return db(g);
}

function fades(chans, fadeIn, fadeOut) {
  const n = chans[0].length;
  const fi = Math.min(n, Math.round(fadeIn * SR)), fo = Math.min(n, Math.round(fadeOut * SR));
  for (const c of chans) {
    for (let i = 0; i < fi; i++) c[i] *= i / fi;
    for (let i = 0; i < fo; i++) c[n - 1 - i] *= Math.sin(((i / fo) * Math.PI) / 2) ** 2;
  }
}

/** The sound itself: from just before its onset to where it has decayed (−45 dB under its peak), at most `max` s. */
function trim(chans, max, fadeIn = 0.003) {
  const m = mix(chans);
  const pk = m.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  const th = pk * fromDb(-45);
  let a = 0;
  while (a < m.length && Math.abs(m[a]) < th) a++;
  let b = m.length - 1;
  while (b > a && Math.abs(m[b]) < th) b--;
  a = Math.max(0, a - Math.round(0.003 * SR));
  b = Math.min(b + Math.round(0.01 * SR), a + Math.round(max * SR));
  const out = slice(chans, a, b);
  const len = out[0].length / SR;
  fades(out, fadeIn, Math.min(len * 0.35, Math.max(0.04, len * 0.2)));
  return out;
}

/** The strongest bursts in a recording (10 ms envelope peaks at least `gap` s apart). */
function bursts(x, gap = 0.45) {
  const hop = Math.round(0.01 * SR);
  const env = [];
  for (let i = 0; i + hop <= x.length; i += hop) env.push(rms(x.subarray(i, i + hop)));
  const top = Math.max(...env);
  const peaks = [];
  for (let i = 1; i < env.length - 1; i++) if (env[i] >= env[i - 1] && env[i] > env[i + 1] && env[i] > top * 0.2) peaks.push(i);
  peaks.sort((p, q) => env[q] - env[p]);
  const chosen = [];
  for (const p of peaks) if (chosen.every((c) => Math.abs(c - p) * 0.01 >= gap)) chosen.push(p);
  // Back up from each peak to where the burst starts rising.
  return chosen.map((p) => {
    let s = p;
    while (s > 0 && p - s < 15 && env[s - 1] > env[p] * 0.2) s--;
    return { at: s * hop, strength: env[p] };
  });
}

const rel = (p) => p.slice(GAME.length + 1 + "public/".length);
const catalog = { generated: "by scripts/audio/build.mjs from assets-src/audio/sounds.source.json; do not edit", sources: SPEC.sources, music: [], loops: {}, banks: {} };
const old = (() => {
  try {
    return JSON.parse(readFileSync(join(GAME, "src/audio/catalog.json"), "utf8"));
  } catch {
    return null;
  }
})();
let total = 0;

// ── Music ──────────────────────────────────────────────────────────────
for (const t of SPEC.music) {
  const out = join(OUT, "music", `${t.id}.mp3`);
  if (!wanted(t.id)) {
    const prev = old?.music.find((m) => m.id === t.id);
    if (prev) catalog.music.push(prev);
    continue;
  }
  const src = join(RAW, t.src);
  const trimSilence = "silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.2,areverse,silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.6,areverse";
  const target = "I=-20:TP=-2:LRA=11";
  const p1 = run(["-i", src, "-af", `${trimSilence},loudnorm=${target}:print_format=json`, "-f", "null", "-"]);
  const meas = JSON.parse(String(p1.stderr).slice(String(p1.stderr).lastIndexOf("{")));
  const ln = `loudnorm=${target}:measured_I=${meas.input_i}:measured_TP=${meas.input_tp}:measured_LRA=${meas.input_lra}:measured_thresh=${meas.input_thresh}:offset=${meas.target_offset}:linear=true`;
  mkdirSync(dirname(out), { recursive: true });
  run(["-v", "error", "-i", src, "-af", `${trimSilence},${ln},aresample=${SR}`, "-ac", "2", "-c:a", "libmp3lame", "-q:a", "6", out]);
  const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]);
  const seconds = Math.round(Number(String(probe.stdout).trim()) * 10) / 10;
  const bytes = statSync(out).size;
  total += bytes;
  catalog.music.push({ id: t.id, title: t.title, file: rel(out), seconds, bytes, source: t.source });
  console.log(`music  ${t.id.padEnd(18)} ${seconds.toFixed(0).padStart(4)} s  ${(bytes / 1e6).toFixed(2)} MB  (was ${Number(meas.input_i).toFixed(1)} LUFS)`);
}

// ── Ambience loops ─────────────────────────────────────────────────────
for (const l of SPEC.loops) {
  const out = join(OUT, "ambience", `${l.id}.mp3`);
  if (!wanted(l.id)) {
    if (old?.loops[l.id]) catalog.loops[l.id] = old.loops[l.id];
    continue;
  }
  const chans = decode(l.src, l.mono ? 1 : 2);
  const a = Math.round(l.start * SR), n = Math.round(l.seconds * SR), f = Math.round(l.crossfade * SR);
  if (a + n + f > chans[0].length) throw new Error(`${l.id}: recording too short for ${l.start}+${l.seconds}+${l.crossfade} s`);
  // Seamless loop: the stretch's tail (past n) is faded into its head, so sample n−1 runs on into sample 0.
  const loop = chans.map((c) => {
    const o = c.slice(a, a + n);
    for (let i = 0; i < f; i++) {
      const t = i / f;
      o[i] = c[a + i] * Math.sin((t * Math.PI) / 2) + c[a + n + i] * Math.cos((t * Math.PI) / 2);
    }
    return o;
  });
  const g = Math.min(fromDb(-22) / rms(mix(loop)), fromDb(-1) / peakOf(loop));
  gain(loop, g);
  const bytes = encode(loop, out, 7);
  total += bytes;
  catalog.loops[l.id] = { file: rel(out), seconds: l.seconds, bytes, source: l.source, about: l.about };
  console.log(`loop   ${l.id.padEnd(18)} ${l.seconds} s  ${(bytes / 1e3).toFixed(0)} kB  gain ${db(g).toFixed(1)} dB`);
}

// ── Effect banks ───────────────────────────────────────────────────────
for (const b of SPEC.banks) {
  if (!wanted(b.id)) {
    if (old?.banks[b.id]) catalog.banks[b.id] = old.banks[b.id];
    continue;
  }
  rmSync(join(OUT, "sfx", b.id), { recursive: true, force: true });
  const k = b.stereo ? 2 : 1;
  let clips = [];
  if (b.slice) {
    // Cut the strongest bursts across all the recordings, spread over them.
    const found = b.files.flatMap((file) => {
      const chans = decode(file, k);
      return bursts(mix(chans)).map((x) => ({ ...x, chans, file }));
    });
    found.sort((p, q) => q.strength - p.strength);
    const per = new Map();
    for (const x of found) {
      if (clips.length >= b.slice.count) break;
      if ((per.get(x.file) ?? 0) >= Math.ceil(b.slice.count / b.files.length)) continue;
      per.set(x.file, (per.get(x.file) ?? 0) + 1);
      const s = x.at - Math.round(0.02 * SR);
      const c = slice(x.chans, s, s + Math.round(b.slice.seconds * SR));
      fades(c, 0.012, b.slice.seconds * 0.45);
      clips.push(c);
    }
  } else clips = b.files.map((file) => trim(decode(file, k), b.max, b.fadeIn ?? 0.003));
  const files = clips.map((c, i) => {
    level(c, b.target ?? -16);
    const out = join(OUT, "sfx", b.id, `${i}.mp3`);
    const bytes = encode(c, out, 4);
    total += bytes;
    return { file: rel(out), seconds: Math.round((c[0].length / SR) * 1000) / 1000, bytes };
  });
  catalog.banks[b.id] = { files, source: b.source, about: b.about };
  console.log(`bank   ${b.id.padEnd(18)} ${files.length} clips  ${(files.reduce((s, f) => s + f.bytes, 0) / 1e3).toFixed(0)} kB`);
}

writeFileSync(join(GAME, "src/audio/catalog.json"), JSON.stringify(catalog, null, 1) + "\n");

// ── Credits ────────────────────────────────────────────────────────────
const used = new Map();
const note = (sid, what) => used.set(sid, [...(used.get(sid) ?? []), what]);
for (const m of catalog.music) note(m.source, "music");
for (const [id, l] of Object.entries(catalog.loops)) note(l.source, `ambience (${id})`);
for (const [id, b] of Object.entries(catalog.banks)) note(b.source, id);
const rows = [...used].map(([sid, what]) => {
  const s = SPEC.sources[sid];
  return `| ${s.name} | ${s.author} | ${s.license} | ${[...new Set(what)].join(", ")} | ${s.page} |`;
});
const block = [
  "<!-- audio:start -->",
  "## Music and sounds",
  "",
  "Every recording is CC0 (public domain); the authors are credited anyway, as most of them ask. Processed by `scripts/audio/build.mjs` (trimmed, levelled, looped, MP3).",
  "",
  "| Recording | Author | Licence | Used for | Source |",
  "| --- | --- | --- | --- | --- |",
  ...rows,
  "",
  ...[...used.keys()].filter((sid) => SPEC.sources[sid].notice).map((sid) => `- ${SPEC.sources[sid].name}: ${SPEC.sources[sid].notice}`),
  "",
  "Engines, sirens and the interface blips are still synthesised in code (`src/core/sfx.ts`, `src/core/engineSound.ts`).",
  "<!-- audio:end -->",
].join("\n");
for (const doc of ["CREDITS.md", "ASSETS.md"]) {
  const p = join(GAME, doc);
  let text = readFileSync(p, "utf8");
  const body = doc === "CREDITS.md" ? block : inventory();
  text = /<!-- audio:start -->[\s\S]*<!-- audio:end -->/.test(text) ? text.replace(/<!-- audio:start -->[\s\S]*<!-- audio:end -->/, body) : text.trimEnd() + "\n\n" + body + "\n";
  writeFileSync(p, text);
}

function inventory() {
  const kb = (n) => `${(n / 1e3).toFixed(0)} kB`;
  const total = catalogBytes();
  const lines = ["<!-- audio:start -->", "## Audio", "", `${catalog.music.length} music tracks, ${Object.keys(catalog.loops).length} ambience loops and ${Object.values(catalog.banks).reduce((s, b) => s + b.files.length, 0)} effect clips in ${Object.keys(catalog.banks).length} banks; ${(total / 1e6).toFixed(1)} MB in \`public/audio\`.`, "", "| Id | Kind | Clips / length | Size | Source |", "| --- | --- | --- | --- | --- |"];
  for (const m of catalog.music) lines.push(`| ${m.id} | music: ${m.title} | ${Math.floor(m.seconds / 60)}:${String(Math.round(m.seconds % 60)).padStart(2, "0")} | ${kb(m.bytes)} | ${SPEC.sources[m.source].author} |`);
  for (const [id, l] of Object.entries(catalog.loops)) lines.push(`| ${id} | ambience loop | ${l.seconds} s | ${kb(l.bytes)} | ${SPEC.sources[l.source].author} |`);
  for (const [id, b] of Object.entries(catalog.banks)) lines.push(`| ${id} | effects: ${b.about.toLowerCase()} | ${b.files.length} | ${kb(b.files.reduce((s, f) => s + f.bytes, 0))} | ${SPEC.sources[b.source].author} |`);
  lines.push("<!-- audio:end -->");
  return lines.join("\n");
}
console.log(`built ${(total / 1e6).toFixed(1)} MB this run; public/audio holds ${(catalogBytes() / 1e6).toFixed(1)} MB`);

function catalogBytes() {
  return [...catalog.music, ...Object.values(catalog.loops), ...Object.values(catalog.banks).flatMap((b) => b.files)].reduce((s, x) => s + x.bytes, 0);
}

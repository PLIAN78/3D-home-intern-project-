// Tiling surface textures for houses and streets.
//
//   cd game/scripts/assets && node textures.mjs [--only id,id] [--toktx <path>]
//
// Reads game/assets-src/textures.source.json and the Poly Haven originals in
// game/assets-raw/textures/polyhaven/<src>/<src>_{diff,nor_gl,arm}_2k.jpg, and
// writes game/public/textures/<id>/{color,normal,arm}.ktx2 (colour ETC1S sRGB,
// normal UASTC + zstd, AO/roughness/metal ETC1S linear, all mipmapped) plus
// game/src/render/textures.json (what the game loads) and the textures section
// of CREDITS.md.
//
// Tinted textures have their colour map neutralised: divided by its mean colour
// (in linear light) and set to a mid grey, so the brick-to-brick or board-to-board
// variation stays and a per-house paint colour can be multiplied in at runtime.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const game = resolve(here, "../..");
const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const ONLY = arg("--only", "")?.split(",").filter(Boolean);
const TOKTX = arg("--toktx", process.env.TOKTX ?? "toktx");
const RAW = join(game, "assets-raw/textures/polyhaven");
const SPEC = JSON.parse(readFileSync(join(game, "assets-src/textures.source.json"), "utf8"));
const META = JSON.parse(readFileSync(join(RAW, "meta.json"), "utf8"));
const OUT = join(game, "public/textures");
const CATALOG = join(game, "src/render/textures.json");
const tmp = join(game, "assets-raw/.tmp-textures");
mkdirSync(tmp, { recursive: true });

/** The mid grey a tinted colour map averages to; the game multiplies by colour / NEUTRAL. */
export const NEUTRAL = 0.5;

const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

async function colourMap(file, size, tint, out) {
  const img = sharp(file).resize(size, size, { kernel: "lanczos3" }).removeAlpha();
  if (!tint) return img.png().toFile(out);
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const n = info.width * info.height;
  const lin = new Float32Array(n * 3);
  const mean = [0, 0, 0];
  for (let i = 0; i < n * 3; i++) {
    lin[i] = toLin(data[i] / 255);
    mean[i % 3] += lin[i];
  }
  for (let c = 0; c < 3; c++) mean[c] /= n;
  const outBuf = Buffer.alloc(n * 3);
  for (let i = 0; i < n * 3; i++) outBuf[i] = Math.round(toSrgb(Math.min(1, (lin[i] / mean[i % 3]) * NEUTRAL)) * 255);
  return sharp(outBuf, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toFile(out);
}

function ktx(input, output, kind) {
  const args =
    kind === "normal"
      ? ["--t2", "--encode", "uastc", "--uastc_quality", "1", "--uastc_rdo_l", "2", "--zcmp", "18", "--assign_oetf", "linear", "--genmipmap", output, input]
      : ["--t2", "--encode", "etc1s", "--clevel", "2", "--qlevel", kind === "color" ? "200" : "160", "--assign_oetf", kind === "color" ? "srgb" : "linear", "--genmipmap", output, input];
  execFileSync(TOKTX, args, { stdio: "pipe" });
  return statSync(output).size;
}

const catalog = (() => {
  try {
    return JSON.parse(readFileSync(CATALOG, "utf8"));
  } catch {
    return { textures: {} };
  }
})();
catalog.generated = "by scripts/assets/textures.mjs from assets-src/textures.source.json; do not edit";
catalog.neutral = NEUTRAL;

for (const t of SPEC.textures) {
  if (ONLY?.length && !ONLY.includes(t.id)) continue;
  const size = t.size ?? 1024;
  const dir = join(OUT, t.id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const src = (map) => join(RAW, t.src, `${t.src}_${map}_2k.jpg`);
  const bytes = {};
  const c = join(tmp, `${t.id}-color.png`);
  await colourMap(src("diff"), size, !!t.tint, c);
  bytes.color = ktx(c, join(dir, "color.ktx2"), "color");
  const nrm = join(tmp, `${t.id}-normal.png`);
  await sharp(src("nor_gl")).resize(Math.min(size, 1024), Math.min(size, 1024), { kernel: "lanczos3" }).removeAlpha().png().toFile(nrm);
  bytes.normal = ktx(nrm, join(dir, "normal.ktx2"), "normal");
  const arm = join(tmp, `${t.id}-arm.png`);
  await sharp(src("arm")).resize(Math.min(size, 1024), Math.min(size, 1024), { kernel: "lanczos3" }).removeAlpha().png().toFile(arm);
  bytes.arm = ktx(arm, join(dir, "arm.ktx2"), "arm");
  const m = META.assets[t.src];
  catalog.textures[t.id] = {
    path: `textures/${t.id}/`,
    metres: t.metres,
    tint: !!t.tint,
    size,
    bytes,
    about: t.about,
    source: { name: m.name, page: `https://polyhaven.com/a/${t.src}`, authors: Object.keys(m.authors), license: "CC0" },
  };
  console.log(`${t.id.padEnd(16)} ${size}px  colour ${(bytes.color / 1e3).toFixed(0)} kB  normal ${(bytes.normal / 1e3).toFixed(0)} kB  arm ${(bytes.arm / 1e3).toFixed(0)} kB`);
}
rmSync(tmp, { recursive: true, force: true });
writeFileSync(CATALOG, JSON.stringify(catalog, null, 1) + "\n");

// Credits: one row per Poly Haven texture.
const rows = Object.entries(catalog.textures).map(([id, t]) => `| ${t.source.name} | ${t.source.authors.join(", ")} | ${t.source.license} | ${id}: ${t.about} | ${t.source.page} |`);
const block = ["<!-- textures:start -->", "## Surface textures", "", "Photo-scanned tiling textures from Poly Haven, all CC0, processed by `scripts/assets/textures.mjs` (resized, colour-neutralised where tinted, KTX2).", "", "| Texture | Author | Licence | Used for | Source |", "| --- | --- | --- | --- | --- |", ...rows, "<!-- textures:end -->"].join("\n");
const credits = join(game, "CREDITS.md");
let text = readFileSync(credits, "utf8");
text = /<!-- textures:start -->[\s\S]*<!-- textures:end -->/.test(text) ? text.replace(/<!-- textures:start -->[\s\S]*<!-- textures:end -->/, block) : text.replace("<!-- audio:start -->", block + "\n\n<!-- audio:start -->");
writeFileSync(credits, text);
const total = Object.values(catalog.textures).reduce((s, t) => s + t.bytes.color + t.bytes.normal + t.bytes.arm, 0);
console.log(`total ${(total / 1e6).toFixed(1)} MB in public/textures`);

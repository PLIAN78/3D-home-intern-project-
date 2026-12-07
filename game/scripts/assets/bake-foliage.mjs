// Foliage cluster textures, baked from Poly Haven's scanned trees.
//
//   cd game/scripts/assets && node bake-foliage.mjs [--chrome <path>] [--toktx <path>]
//
// Serves the repo over HTTP, opens bake/foliage.html in headless Chrome, and
// renders orthographic crops of real foliage: Tree Small 02's leafy twigs
// (broadleaf) and Fir Sapling's needle sprays (conifer). Each crop becomes one
// cell of a 2×2 atlas: colour (albedo, darker deeper into the crown) with
// alpha, and a normal map (the leaves' own orientation, in the card's tangent
// space). Edges fade out on a noisy circle so cards read as clumps, not
// squares. Writes game/public/textures/foliage/<kind>/{color,normal}.ktx2 and
// the "foliage" section of game/src/render/textures.json.
//
// Needs the models unpacked in game/assets-raw/nature/ph-nature/models/ (with
// tree_small_02_leaves_alpha.png made from the leaf atlas's black background:
// see README) and a Chrome or Chromium.
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { extname, join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const game = join(repo, "game");
const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const CHROME = arg("--chrome", process.env.CHROME ?? "/usr/bin/google-chrome");
const TOKTX = arg("--toktx", process.env.TOKTX ?? "toktx");
const RAW = "/game/assets-raw/nature/ph-nature/models";
const CELL = 1024;

const KINDS = {
  broadleaf: {
    model: `${RAW}/tree_small_02/tree_small_02.gltf`,
    alpha: `${RAW}/tree_small_02/textures/tree_small_02_leaves_alpha.png`,
    leaf: "leaves",
    hide: "trunk",
    source: { name: "Tree Small 02", page: "https://polyhaven.com/a/tree_small_02", authors: ["Rico Cilliers"], license: "CC0" },
    views: [
      { target: [0.3, 3.75, 0.2], half: 0.8, yaw: 0, depth: 0.6 },
      { target: [-0.3, 3.6, 0], half: 0.8, yaw: 1.57, depth: 0.6 },
      { target: [0.4, 3.75, 0.2], half: 0.75, yaw: 3.14, depth: 0.6 },
      { target: [0, 3.95, -0.2], half: 0.8, yaw: 4.71, depth: 0.6 },
    ],
  },
  conifer: {
    model: `${RAW}/fir_sapling/fir_sapling.gltf`,
    leaf: "nothing",
    source: { name: "Fir Sapling", page: "https://polyhaven.com/a/fir_sapling", authors: ["Rob Tuytel", "Rico Cilliers"], license: "CC0" },
    views: [
      { target: [0, 0.62, 0], half: 0.36, yaw: 0, pitch: 1.5707, depth: 1.5 },
      { target: [0.16, 0.38, 0], half: 0.26, yaw: 0, depth: 0.5, hide: "branches" },
      { target: [1.14, 0.45, 0], half: 0.26, yaw: 0.8, depth: 0.5, hide: "branches" },
      { target: [-0.14, 0.6, 0], half: 0.24, yaw: 2.2, depth: 0.5, hide: "branches" },
    ],
  },
};

// A tiny static server for the repo (the bake page imports three from node_modules).
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".gltf": "model/gltf+json", ".bin": "application/octet-stream", ".png": "image/png", ".jpg": "image/jpeg" };
const server = createServer((req, res) => {
  const p = join(repo, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(repo) || !existsSync(p) || !statSync(p).isFile()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" });
  res.end(readFileSync(p));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"], protocolTimeout: 900000 });
const page = await browser.newPage();
await page.goto(`${base}/game/scripts/assets/bake/foliage.html`);
await page.waitForFunction("window.ready", { timeout: 60000 });

const png = (dataUrl) => Buffer.from(dataUrl.split(",")[1], "base64");

/**
 * Fill the colour under transparent texels with the colour of the nearest
 * leaves (push-pull over a mip pyramid), so mip-mapped crowns far away don't
 * darken toward the black background. Alpha is untouched.
 */
function padColour(data, n) {
  const levels = [{ n, c: new Float32Array(n * n * 3), w: new Float32Array(n * n) }];
  for (let k = 0; k < n * n; k++) {
    const a = data[k * 4 + 3] / 255 > 0.3 ? 1 : 0;
    levels[0].w[k] = a;
    for (let ch = 0; ch < 3; ch++) levels[0].c[k * 3 + ch] = data[k * 4 + ch] * a;
  }
  // Push: average colour weighted by coverage, down to 1×1.
  while (levels.at(-1).n > 1) {
    const src = levels.at(-1), m = src.n / 2, c = new Float32Array(m * m * 3), w = new Float32Array(m * m);
    for (let y = 0; y < m; y++)
      for (let x = 0; x < m; x++) {
        const o = y * m + x;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const i = (2 * y + dy) * src.n + 2 * x + dx;
          w[o] += src.w[i];
          for (let ch = 0; ch < 3; ch++) c[o * 3 + ch] += src.c[i * 3 + ch];
        }
      }
    levels.push({ n: m, c, w });
  }
  // Pull: empty texels take the coarser level's average.
  for (let l = levels.length - 2; l >= 0; l--) {
    const L = levels[l], U = levels[l + 1];
    for (let y = 0; y < L.n; y++)
      for (let x = 0; x < L.n; x++) {
        const i = y * L.n + x;
        if (L.w[i] > 0) continue;
        const j = (y >> 1) * U.n + (x >> 1);
        const uw = U.w[j] || 1;
        for (let ch = 0; ch < 3; ch++) L.c[i * 3 + ch] = U.c[j * 3 + ch] / uw;
        L.w[i] = 1;
      }
    for (let i = 0; i < L.n * L.n; i++) if (L.w[i] > 1) for (let ch = 0; ch < 3; ch++) L.c[i * 3 + ch] /= L.w[i];
    for (let i = 0; i < L.n * L.n; i++) L.w[i] = Math.min(L.w[i], 1) && 1;
  }
  const out = Buffer.from(data);
  for (let k = 0; k < n * n; k++) if (data[k * 4 + 3] / 255 <= 0.3) for (let ch = 0; ch < 3; ch++) out[k * 4 + ch] = Math.round(levels[0].c[k * 3 + ch]);
  return out;
}

/** Fade a cell's alpha out on a noisy circle (cards become clumps). */
async function shapeCell(buf, seed) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = info.width;
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const lobes = Array.from({ length: 7 }, () => [rnd() * 6.283, 0.04 + rnd() * 0.06, 2 + Math.floor(rnd() * 5)]);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n - 0.5, dy = (y + 0.5) / n - 0.5;
      const ang = Math.atan2(dy, dx);
      let edge = 0.47;
      for (const [ph, amp, f] of lobes) edge += amp * Math.sin(ang * f + ph) * 0.5;
      const r = Math.hypot(dx, dy);
      const k = Math.min(1, Math.max(0, (edge - r) / 0.06));
      const i = (y * n + x) * 4;
      data[i + 3] = Math.round(data[i + 3] * k);
    }
  return sharp(data, { raw: { width: n, height: n, channels: 4 } });
}

const catalogPath = join(game, "src/render/textures.json");
const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
catalog.foliage = catalog.foliage ?? {};
const tmp = join(game, "assets-raw/.tmp-foliage");
mkdirSync(tmp, { recursive: true });

for (const [kind, k] of Object.entries(KINDS)) {
  const cells = { color: [], normal: [] };
  for (const v of k.views) {
    const res = await page.evaluate((spec) => window.bake(spec), { model: k.model, alpha: k.alpha, leaf: k.leaf, hide: v.hide ?? k.hide, size: CELL, views: [v] });
    cells.color.push(png(res.color[0]));
    cells.normal.push(png(res.normal[0]));
  }
  const dir = join(game, "public/textures/foliage", kind);
  mkdirSync(dir, { recursive: true });
  const bytes = {};
  for (const pass of ["color", "normal"]) {
    const composites = [];
    for (let i = 0; i < 4; i++) {
      const shaped = await shapeCell(cells[pass][i], i + 1);
      // Normal maps: alpha only matters for the colour atlas; flatten onto a neutral normal.
      const input = pass === "normal" ? await shaped.flatten({ background: { r: 128, g: 128, b: 255 } }).png().toBuffer() : await shaped.png().toBuffer();
      composites.push({ input, left: (i % 2) * CELL, top: Math.floor(i / 2) * CELL });
    }
    const out = join(tmp, `${kind}-${pass}.png`);
    const atlas = sharp({ create: { width: CELL * 2, height: CELL * 2, channels: 4, background: pass === "normal" ? { r: 128, g: 128, b: 255, alpha: 1 } : { r: 60, g: 80, b: 40, alpha: 0 } } }).composite(composites);
    if (pass === "color") {
      const raw = await atlas.raw().toBuffer();
      await sharp(padColour(raw, CELL * 2), { raw: { width: CELL * 2, height: CELL * 2, channels: 4 } }).png().toFile(out);
    } else await atlas.png().toFile(out);
    writeFileSync(join(tmp, `${kind}-${pass}-preview.png`), await sharp(out).resize(1024, 1024).png().toBuffer());
    const ktx = join(dir, `${pass}.ktx2`);
    const args = pass === "color"
      ? ["--t2", "--encode", "uastc", "--uastc_quality", "1", "--uastc_rdo_l", "1", "--zcmp", "18", "--target_type", "RGBA", "--assign_oetf", "srgb", "--genmipmap", ktx, out]
      : ["--t2", "--encode", "uastc", "--uastc_quality", "1", "--uastc_rdo_l", "2", "--zcmp", "18", "--target_type", "RGB", "--assign_oetf", "linear", "--genmipmap", ktx, out];
    execFileSync(TOKTX, args, { stdio: "pipe" });
    bytes[pass] = statSync(ktx).size;
  }
  catalog.foliage[kind] = { path: `textures/foliage/${kind}/`, cells: 2, bytes, source: k.source };
  console.log(`${kind}: colour ${(bytes.color / 1e6).toFixed(2)} MB, normal ${(bytes.normal / 1e6).toFixed(2)} MB`);
}
writeFileSync(catalogPath, JSON.stringify(catalog, null, 1) + "\n");
await browser.close();
server.close();

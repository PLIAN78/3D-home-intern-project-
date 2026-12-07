// Builds the cars: realistic, original-design car models (CC0 / CC BY, see
// game/assets-src/cars.source.json) turned into game-ready bodies and wheels.
//
//   node cars.mjs [--raw <dir>] [--only <id,id>] [--toktx <path to toktx>]
//
// For each car it:
//  1. bakes every node's transform into its mesh and turns the car to face +x
//     (the game's chassis frame), with y up and the car's right side on +z;
//  2. finds the four wheels (by node or material name), measures the wheelbase,
//     track and tyre radius, and scales the car to its vehicle's wheelbase in
//     the physics (sim/vehicle.ts), or to a real length for traffic cars;
//  3. puts the tyres on the ground (y = 0) with the axles' midpoint at x = 0;
//  4. splits the body from the wheels: the body keeps everything else, and one
//     wheel (front right, +z) is saved on its own, centred on its hub, so the game
//     can spin, steer and bounce it with the physics;
//  5. writes LODs with KTX2 textures and Meshopt geometry to
//     public/models/vehicles/<id>/{body,wheel}-lod<n>.glb and records the fit in
//     src/assets/catalog.json (category "vehicles", kind "vehicle").
//
// Car paint materials (cars.source.json "paint") are marked in their extras so
// the game can repaint them (traffic colours, the dealership's choices).

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { getBounds, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, KHRMaterialsIridescence, KHRMaterialsIOR, KHRMaterialsSheen, KHRMaterialsSpecular, KHRMaterialsTransmission, KHRMaterialsVariants, KHRMaterialsVolume, KHRTextureBasisu, KHRMaterialsEmissiveStrength, KHRMaterialsDispersion, KHRMaterialsAnisotropy } from "@gltf-transform/extensions";
import { cloneDocument, dedup, flatten, join as joinMeshes, meshopt, metalRough, palette, prune, simplify, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const game = resolve(here, "../..");
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const RAW = resolve(arg("--raw", process.env.CAIVAN_ASSETS_RAW ?? join(game, "assets-raw")));
const ONLY = arg("--only", "")?.split(",").filter(Boolean);
const TOKTX = arg("--toktx", process.env.TOKTX ?? "toktx");
const SRC = JSON.parse(readFileSync(join(game, "assets-src/cars.source.json"), "utf8"));
const OUT_DIR = join(game, "public/models/vehicles");
const CATALOG = join(game, "src/assets/catalog.json");

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

// ---------- the game's vehicles (wheelbase targets) ----------
/** Reads front/rear axle positions from sim/vehicle.ts, so a car fits its vehicle's physics. */
function vehicleSpecs() {
  const src = readFileSync(join(game, "src/sim/vehicle.ts"), "utf8");
  const out = {};
  for (const m of src.matchAll(/\n  (\w+): \{\n([\s\S]*?)\n  \},/g)) {
    const num = (k) => +(m[2].match(new RegExp(`\\b${k}: (-?[\\d.]+)`))?.[1] ?? NaN);
    out[m[1]] = { front: num("wheelFront"), rear: num("wheelRear"), radius: num("wheelRadius"), track: num("track") };
  }
  return out;
}
const SPECS = vehicleSpecs();

// ---------- KTX2 ----------
const pot = (n) => 2 ** Math.round(Math.log2(Math.max(4, n)));
const tmp = mkdtempSync(join(tmpdir(), "caivan-cars-"));
function toKtx2(png, { normal = false, exact = false } = {}) {
  const i = join(tmp, "in.png"), o = join(tmp, "out.ktx2");
  writeFileSync(i, png);
  // UASTC for data maps and colour palettes (ETC1S would shift the flat colours); ETC1S for ordinary colour maps.
  const args = normal || exact
    ? ["--t2", "--encode", "uastc", "--uastc_quality", "1", "--uastc_rdo_l", "1", "--zcmp", "18", "--assign_oetf", normal ? "linear" : "srgb", "--genmipmap", o, i]
    : ["--t2", "--encode", "etc1s", "--clevel", "2", "--qlevel", "200", "--assign_oetf", "srgb", "--genmipmap", o, i];
  execFileSync(TOKTX, args, { stdio: "pipe" });
  return readFileSync(o);
}
async function encodeTextures(doc, maxSize) {
  doc.createExtension(KHRTextureBasisu).setRequired(true);
  const root = doc.getRoot();
  const normals = new Set(root.listMaterials().flatMap((m) => [m.getNormalTexture(), m.getExtension("KHR_materials_clearcoat")?.getClearcoatNormalTexture()]).filter(Boolean));
  const linear = new Set(root.listMaterials().flatMap((m) => [m.getMetallicRoughnessTexture(), m.getOcclusionTexture()]).filter(Boolean));
  for (const t of root.listTextures()) {
    const img = t.getImage();
    if (!img) continue;
    const meta = await sharp(Buffer.from(img)).metadata();
    // Normal, roughness and occlusion maps at half the colour maps' size: their detail barely shows on a car.
    const edge = normals.has(t) || linear.has(t) ? Math.max(64, maxSize / 2) : maxSize;
    const scale = Math.min(1, edge / Math.max(meta.width, meta.height));
    const w = pot(meta.width * scale), h = pot(meta.height * scale);
    const flat = /^Palette/.test(t.getName());
    const png = await sharp(Buffer.from(img)).resize(w, h, { fit: "fill", kernel: flat ? "nearest" : "lanczos3" }).png().toBuffer();
    t.setImage(toKtx2(png, { normal: normals.has(t) || linear.has(t), exact: flat })).setMimeType("image/ktx2");
    t.setURI((t.getURI() || t.getName() || "tex").replace(/\.(png|jpe?g|webp)$/i, "") + ".ktx2");
  }
}

/**
 * Drops material extensions that cost a lot to render or that three.js ignores;
 * keeps clearcoat (car paint). See-through glass (transmission, or a glass
 * material by name) becomes dark tinted glass with plain alpha blending, which
 * every GPU draws cheaply and still shows the cabin.
 */
function dropExtras(doc, glassNames) {
  for (const m of doc.getRoot().listMaterials()) {
    const t = m.getExtension("KHR_materials_transmission");
    // Transmission glass, or opaque "glass" (already-blended glass keeps its own look).
    const glass = (t && t.getTransmissionFactor() > 0) || (m.getAlphaMode() === "OPAQUE" && glassNames.some((r) => r.test(m.getName())));
    if (!glass) continue;
    const [r, g, b] = m.getBaseColorFactor();
    // Keep a tint (smoked or green glass), darkened: real windows read dark from outside.
    const k = 0.16 / Math.max(0.16, (r + g + b) / 3);
    m.setBaseColorFactor([r * k, g * k, b * k, 0.38]).setAlphaMode("BLEND").setMetallicFactor(0).setRoughnessFactor(0.04).setDoubleSided(true);
    m.setBaseColorTexture(null);
    m.setExtras({ ...m.getExtras(), glass: true });
  }
  for (const ext of [KHRMaterialsSpecular, KHRMaterialsIOR, KHRMaterialsSheen, KHRMaterialsTransmission, KHRMaterialsVolume, KHRMaterialsIridescence, KHRMaterialsVariants, KHRMaterialsEmissiveStrength, KHRMaterialsDispersion, KHRMaterialsAnisotropy]) {
    doc.getRoot().listExtensionsUsed().filter((e) => e.extensionName === ext.EXTENSION_NAME).forEach((e) => e.dispose());
  }
}

/**
 * Repaints a car whose paint is in its colour texture: pixels near the paint's
 * own hue take `hex`, keeping their shading (dirt, shadow and highlights);
 * trim, lights and glass keep their colours. Untextured paint just changes colour.
 */
async function recolor(doc, materials, hex) {
  const target = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const hsv = (r, g, b) => {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx / 255];
  };
  const done = new Set();
  for (const m of doc.getRoot().listMaterials()) {
    if (!materials.some((r) => r.test(m.getName()))) continue;
    const tex = m.getBaseColorTexture();
    if (!tex) {
      m.setBaseColorFactor([...target.map((v) => (v / 255) ** 2.2), m.getBaseColorFactor()[3]]);
      continue;
    }
    if (done.has(tex)) continue;
    done.add(tex);
    const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    // The paint's hue: the most common hue among strongly coloured pixels.
    const bins = new Array(36).fill(0);
    for (let i = 0; i < data.length; i += 4) {
      const [h, sat, v] = hsv(data[i], data[i + 1], data[i + 2]);
      if (sat > 0.3 && v > 0.15) bins[Math.floor(h / 10) % 36]++;
    }
    const hue = bins.indexOf(Math.max(...bins)) * 10 + 5;
    let vSum = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [h, sat, v] = hsv(data[i], data[i + 1], data[i + 2]);
      if (sat > 0.3 && Math.abs(((h - hue + 540) % 360) - 180) < 25) (vSum += v), n++;
    }
    const vPaint = n ? vSum / n : 1;
    for (let i = 0; i < data.length; i += 4) {
      const [h, sat, v] = hsv(data[i], data[i + 1], data[i + 2]);
      const dh = Math.abs(((h - hue + 540) % 360) - 180);
      if (sat < 0.18 || dh > 30) continue;
      // Blend at the edge of the paint so trim lines stay soft.
      const k = Math.min(1, (30 - dh) / 8) * Math.min(1, (sat - 0.18) / 0.12);
      const shade = Math.min(1.25, v / vPaint);
      for (let j = 0; j < 3; j++) data[i + j] = Math.round(data[i + j] * (1 - k) + Math.min(255, target[j] * shade) * k);
    }
    tex.setImage(await sharp(data, { raw: info }).png().toBuffer()).setMimeType("image/png");
  }
}

/** A plain white texture (keeps the paint out of the palette: palette() skips textured materials). */
const WHITE = await sharp({ create: { width: 4, height: 4, channels: 4, background: "#ffffff" } }).png().toBuffer();
const whites = new WeakMap();
function white(doc) {
  if (!whites.has(doc)) whites.set(doc, doc.createTexture("paint-white").setImage(WHITE).setMimeType("image/png"));
  return whites.get(doc);
}

// ---------- geometry helpers ----------
const mul = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];
const mulDir = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]];
const normalizeV = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
function matMul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function det3(m) {
  return m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
}
/** Turns the car's front (`forward`, e.g. "-z") toward +x, keeping y up. */
function orient(forward) {
  const yaw = { "+x": 0, "+z": Math.PI / 2, "-x": Math.PI, "-z": -Math.PI / 2 }[forward];
  if (yaw === undefined) throw new Error(`forward must be ±x or ±z, not ${forward}`);
  // Rotation about y taking `forward` to +x: x' = cos·x + sin·z, z' = −sin·x + cos·z.
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}

/**
 * Splits a wheel part that spans more than one corner (an axle, or all four
 * tyres in one mesh) into one node per corner, by each triangle's centre.
 */
function splitCorners(doc, scene, node, cx, cz) {
  const b = getBounds(node);
  const spans = (b.min[0] < cx - 0.05 && b.max[0] > cx + 0.05) || (b.min[2] < cz - 0.05 && b.max[2] > cz + 0.05);
  if (!spans) return;
  const groups = {};
  for (const p of node.getMesh().listPrimitives()) {
    const pos = p.getAttribute("POSITION"), idx = p.getIndices()?.getArray();
    const nTri = (idx ? idx.length : pos.getCount()) / 3, a = [], bb = [], cc = [];
    const byCorner = {};
    for (let t = 0; t < nTri; t++) {
      const v = (k) => (idx ? idx[t * 3 + k] : t * 3 + k);
      pos.getElement(v(0), a), pos.getElement(v(1), bb), pos.getElement(v(2), cc);
      const key = ((a[0] + bb[0] + cc[0]) / 3 > cx ? "F" : "R") + ((a[2] + bb[2] + cc[2]) / 3 > cz ? "L" : "R");
      (byCorner[key] ??= []).push(t);
    }
    for (const [key, tris] of Object.entries(byCorner)) (groups[key] ??= []).push(subsetPrimitive(doc, p, tris));
  }
  for (const [key, prims] of Object.entries(groups)) {
    const mesh = doc.createMesh(`${node.getMesh().getName()}-${key}`);
    for (const q of prims) mesh.addPrimitive(q);
    scene.addChild(doc.createNode(`${node.getName()}-${key}`).setMesh(mesh));
  }
  scene.removeChild(node);
  node.dispose();
}

/** A copy of primitive `p` with only triangles `tris` (and only the vertices they use). */
function subsetPrimitive(doc, p, tris) {
  const idx = p.getIndices()?.getArray();
  const map = new Map(), out = [];
  for (const t of tris)
    for (let k = 0; k < 3; k++) {
      const v = idx ? idx[t * 3 + k] : t * 3 + k;
      if (!map.has(v)) map.set(v, map.size);
      out.push(map.get(v));
    }
  const q = doc.createPrimitive().setMode(p.getMode()).setMaterial(p.getMaterial());
  for (const sem of p.listSemantics()) {
    const a = p.getAttribute(sem), size = a.getElementSize(), src = a.getArray();
    const dst = new src.constructor(map.size * size);
    for (const [o, n] of map) for (let j = 0; j < size; j++) dst[n * size + j] = src[o * size + j];
    q.setAttribute(sem, doc.createAccessor().setType(a.getType()).setNormalized(a.getNormalized()).setArray(dst).setBuffer(a.getBuffer()));
  }
  const buffer = p.getAttribute("POSITION").getBuffer();
  q.setIndices(doc.createAccessor().setType("SCALAR").setArray(map.size > 65535 ? new Uint32Array(out) : new Uint16Array(out)).setBuffer(buffer));
  return q;
}

/** A yaw that turns the wheels' long axis (wheelbase) onto x; `flip` turns the car round. */
function autoYaw(doc, wheelRes, flip) {
  const root = doc.getRoot(), sc = root.getDefaultScene() ?? root.listScenes()[0];
  const pts = [];
  sc.traverse((n) => {
    if (n.getMesh() && (wheelRes.some((r) => r.test(n.getName())) || wheelRes.some((r) => r.test(matName(n))))) {
      const b = getBounds(n);
      pts.push([(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2]);
    }
  });
  if (pts.length < 4) throw new Error(`forward "auto" needs the wheels (found ${pts.length})`);
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, mz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  let sxx = 0, szz = 0, sxz = 0;
  for (const [x, z] of pts) {
    sxx += (x - mx) ** 2;
    szz += (z - mz) ** 2;
    sxz += (x - mx) * (z - mz);
  }
  // Angle of the principal axis from +x (toward +z); rotate by its negative, plus π to flip.
  const a = 0.5 * Math.atan2(2 * sxz, sxx - szz) + (flip ? Math.PI : 0);
  const cs = Math.cos(a), sn = Math.sin(a);
  // x' = cos·x + sin·z, z' = −sin·x + cos·z (column-major).
  return [cs, 0, -sn, 0, 0, 1, 0, 0, sn, 0, cs, 0, 0, 0, 0, 1];
}

/**
 * Bakes every mesh node's world transform (times `pre`) into fresh vertex data
 * and hangs all mesh nodes directly off the scene with identity transforms.
 * Meshes shared by several nodes (wheels often are) get their own copies.
 */
function bake(doc, pre) {
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const items = [];
  // Each baked part is named by its path (parents' names too), so a regex can pick
  // every part of a wheel or a hardtop whatever the leaf meshes are called.
  const pathOf = (n) => {
    const names = [];
    for (let p = n; p; p = p.getParentNode()) names.unshift(p.getName());
    return names.join("/");
  };
  scene.traverse((n) => {
    if (n.getMesh()) items.push({ node: n, world: matMul(pre, n.getWorldMatrix()), path: pathOf(n) });
  });
  const parts = [];
  for (const { node, world, path } of items) {
    const flip = det3(world) < 0;
    const normalMat = world; // uniform scale + rotation expected; normals are renormalised
    const mesh = doc.createMesh(node.getMesh().getName());
    for (const p of node.getMesh().listPrimitives()) {
      const q = doc.createPrimitive().setMode(p.getMode()).setMaterial(p.getMaterial());
      for (const sem of p.listSemantics()) {
        const a = p.getAttribute(sem);
        if (sem === "POSITION" || sem === "NORMAL" || sem === "TANGENT") {
          const n = a.getCount(), size = a.getElementSize(), out = new Float32Array(n * size), el = [];
          for (let i = 0; i < n; i++) {
            a.getElement(i, el);
            let v;
            if (sem === "POSITION") v = mul(world, el);
            else if (sem === "NORMAL") v = normalizeV(mulDir(normalMat, el));
            else v = [...normalizeV(mulDir(normalMat, el.slice(0, 3))), (el[3] ?? 1) * (flip ? -1 : 1)];
            out.set(v, i * size);
          }
          q.setAttribute(sem, doc.createAccessor().setType(a.getType()).setArray(out).setBuffer(a.getBuffer()));
        } else q.setAttribute(sem, a);
      }
      let idx = p.getIndices();
      if (flip && idx) {
        const arr = idx.getArray().slice();
        for (let i = 0; i + 2 < arr.length; i += 3) [arr[i + 1], arr[i + 2]] = [arr[i + 2], arr[i + 1]];
        idx = doc.createAccessor().setType("SCALAR").setArray(arr).setBuffer(idx.getBuffer());
      }
      if (idx) q.setIndices(idx);
      mesh.addPrimitive(q);
    }
    parts.push({ name: path, mesh });
  }
  for (const c of scene.listChildren()) scene.removeChild(c);
  for (const n of root.listNodes()) n.dispose();
  for (const part of parts) scene.addChild(doc.createNode(part.name).setMesh(part.mesh));
  return scene;
}

/** World-space bounds of a set of nodes. */
function boundsOf(nodes) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const n of nodes) {
    const b = getBounds(n);
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], b.min[k]);
      max[k] = Math.max(max[k], b.max[k]);
    }
  }
  return { min, max };
}

/** Moves and scales every mesh's vertices: p' = (p + t) · s. */
function shiftScale(doc, t, s) {
  for (const mesh of doc.getRoot().listMeshes())
    for (const p of mesh.listPrimitives()) {
      const a = p.getAttribute("POSITION"), el = [];
      const out = new Float32Array(a.getCount() * 3);
      for (let i = 0; i < a.getCount(); i++) {
        a.getElement(i, el);
        out.set([(el[0] + t[0]) * s, (el[1] + t[1]) * s, (el[2] + t[2]) * s], i * 3);
      }
      p.setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(out).setBuffer(a.getBuffer()));
    }
}

const rx = (list) => (list ?? []).map((s) => new RegExp(s, "i"));
const matName = (node) => node.getMesh()?.listPrimitives().map((p) => p.getMaterial()?.getName() ?? "").join("|") ?? "";
const matches = (node, res) => res.some((r) => r.test(node.getName()) || r.test(matName(node)));

/** Removes primitives whose material matches, and nodes whose name or material matches. */
function dropParts(scene, res) {
  for (const n of scene.listChildren()) {
    if (res.some((r) => r.test(n.getName()))) {
      scene.removeChild(n);
      continue;
    }
    const mesh = n.getMesh();
    for (const p of mesh?.listPrimitives() ?? []) if (res.some((r) => r.test(p.getMaterial()?.getName() ?? ""))) mesh.removePrimitive(p);
  }
}

function triangles(doc) {
  let n = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) n += (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3;
  return Math.round(n);
}

// ---------- build ----------
const previous = existsSync(CATALOG) ? JSON.parse(readFileSync(CATALOG, "utf8")) : { assets: {} };
const catalog = { ...previous, generated: new Date().toISOString().slice(0, 10), assets: { ...previous.assets } };
let built = 0;
for (const c of SRC.cars) {
  if (ONLY?.length && !ONLY.includes(c.id)) continue;
  const file = join(RAW, c.source.file);
  if (!existsSync(file)) {
    console.log(`skip ${c.id}: ${c.source.file} not downloaded yet`);
    continue;
  }
  const t0 = Date.now();
  const base = await io.read(file);
  // Old specular-glossiness materials (three.js no longer reads them) become metal-roughness.
  if (base.getRoot().listExtensionsUsed().some((e) => e.extensionName === "KHR_materials_pbrSpecularGlossiness")) await base.transform(metalRough());
  dropExtras(base, rx(c.glass ?? ["glass", "window", "windshield", "windscreen"]));
  if (c.recolor) await recolor(base, rx(c.recolor.materials), c.recolor.color);
  for (const an of base.getRoot().listAnimations()) an.dispose();
  // Packs: keep one car. `node`: a subtree with the whole car. `body`: a body whose
  // wheels are separate nodes beside it (each wheel goes with the nearest body).
  const wheelRes = rx(c.wheels ?? ["wheel", "whee?k", "tire", "tyre", "\\brim", "brake(?!light)", "\\bdisc", "caliper", "\\bhub"]);
  const notWheel = rx(c.notWheels ?? ["steer", "driving", "interior", "spare", "seat"]);
  if (c.node || c.body) {
    const root = base.getRoot(), sc = root.getDefaultScene() ?? root.listScenes()[0];
    const named = (name) => root.listNodes().find((n) => n.getName() === name);
    const keep = named(c.node ?? c.body);
    if (!keep) throw new Error(`${c.id}: node ${c.node ?? c.body} not found (have ${root.listNodes().map((n) => n.getName()).slice(0, 80).join(", ")})`);
    let parts = [keep];
    if (c.body) {
      const centre = (n) => {
        const b = getBounds(n);
        return [(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2];
      };
      const bodyRe = new RegExp(c.bodies ?? "body$", "i");
      const bodies = root.listNodes().filter((n) => bodyRe.test(n.getName()));
      const inBody = (n) => { for (let p = n; p; p = p.getParentNode()) if (bodies.includes(p)) return true; return false; };
      const wheels = root.listNodes().filter((n) => wheelRes.some((r) => r.test(n.getName())) && !inBody(n) && !wheelRes.some((r) => n.getParentNode() && r.test(n.getParentNode().getName())));
      const bc = new Map(bodies.map((b) => [b, centre(b)]));
      const nearest = (w) => {
        const [x, z] = centre(w);
        return bodies.reduce((best, b) => (Math.hypot(bc.get(b)[0] - x, bc.get(b)[1] - z) < Math.hypot(bc.get(best)[0] - x, bc.get(best)[1] - z) ? b : best));
      };
      parts = [keep, ...wheels.filter((w) => nearest(w) === keep)];
    }
    const mats = parts.map((n) => n.getWorldMatrix());
    for (const n of parts) n.getParentNode()?.removeChild(n);
    for (const ch of sc.listChildren()) sc.removeChild(ch);
    parts.forEach((n, i) => sc.addChild(n.setMatrix(mats[i])));
  }
  // Which way the car faces: "auto" lines its wheels' long axis up with x (then `flip` turns it round).
  let pre = c.forward === "auto" ? autoYaw(base, wheelRes, c.flip) : orient(c.forward ?? "+x");
  const scene = bake(base, pre);
  dropParts(scene, rx(c.drop));

  // Wheels: by name/material, grouped into the four corners.
  const isWheel = (n) => matches(n, wheelRes) && !notWheel.some((r) => r.test(n.getName()) || r.test(matName(n)));
  let found = scene.listChildren().filter(isWheel);
  if (found.length < 1) throw new Error(`${c.id}: found no wheel parts (names: ${scene.listChildren().map((n) => n.getName()).slice(0, 80).join(", ")})`);
  const wheelB = boundsOf(found);
  const cx = (wheelB.min[0] + wheelB.max[0]) / 2, cz = (wheelB.min[2] + wheelB.max[2]) / 2;
  // Some models keep a whole axle, or all four tyres, in one mesh: split those by corner.
  for (const n of found) splitCorners(base, scene, n, cx, cz);
  const all = scene.listChildren();
  const wheelNodes = all.filter(isWheel);
  const bodyNodes = all.filter((n) => !wheelNodes.includes(n));
  const carB = boundsOf(all);
  const corners = { FL: [], FR: [], RL: [], RR: [] };
  for (const n of wheelNodes) {
    const b = getBounds(n), x = (b.min[0] + b.max[0]) / 2, z = (b.min[2] + b.max[2]) / 2;
    corners[(x > cx ? "F" : "R") + (z > cz ? "L" : "R")].push(n);
  }
  const hub = {};
  for (const [k, list] of Object.entries(corners)) {
    if (!list.length) throw new Error(`${c.id}: no wheel parts at ${k}`);
    const b = boundsOf(list);
    hub[k] = { x: (b.min[0] + b.max[0]) / 2, y: (b.min[1] + b.max[1]) / 2, z: (b.min[2] + b.max[2]) / 2, r: Math.max(b.max[1] - b.min[1], b.max[0] - b.min[0]) / 2, w: b.max[2] - b.min[2] };
  }
  const front = (hub.FL.x + hub.FR.x) / 2, rear = (hub.RL.x + hub.RR.x) / 2;
  const radius = (hub.FL.r + hub.FR.r + hub.RL.r + hub.RR.r) / 4;
  const ground = Math.min(...Object.values(hub).map((h) => h.y - h.r));
  const spec = c.vehicle ? SPECS[c.vehicle] : null;
  const s = spec ? (spec.front - spec.rear) / (front - rear) : c.length ? c.length / (carB.max[0] - carB.min[0]) : 1;
  // Axles' midpoint at x = 0, tyres on y = 0, centred across.
  const zc = (hub.FL.z + hub.FR.z + hub.RL.z + hub.RR.z) / 4;
  shiftScale(base, [-(front + rear) / 2, -ground, -zc], s);
  const fit = {
    scale: +s.toFixed(4),
    wheelbase: +((front - rear) * s).toFixed(3),
    front: +(((front - rear) / 2) * s).toFixed(3),
    rear: +((-(front - rear) / 2) * s).toFixed(3),
    track: +((((hub.FL.z - hub.FR.z) + (hub.RL.z - hub.RR.z)) / 4) * s).toFixed(3),
    radius: +(radius * s).toFixed(3),
    width: +((hub.FL.w + hub.RL.w) / 2 * s).toFixed(3),
  };
  const b2 = boundsOf(all);
  // The whole car's box in its own frame (for fitting add-ons such as the police light bar).
  fit.box = [b2.min.map((v) => +v.toFixed(3)), b2.max.map((v) => +v.toFixed(3))];
  const dims = [b2.max[0] - b2.min[0], b2.max[1] - b2.min[1], b2.max[2] - b2.min[2]].map((v) => +v.toFixed(3));

  // Mark the paint so the game can repaint it.
  for (const m of base.getRoot().listMaterials()) if (rx(c.paint).some((r) => r.test(m.getName()))) m.setExtras({ ...m.getExtras(), paint: true });

  const dir = join(OUT_DIR, c.id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const lods = [], wheelLods = [];
  for (const [i, lod] of (c.lods ?? [{ triangles: 80000, texture: 1024 }, { triangles: 9000, texture: 256, distance: 45 }]).entries()) {
    for (const part of ["body", "wheel"]) {
      const doc = cloneDocument(base);
      const sc = doc.getRoot().listScenes()[0];
      // The clone keeps the scene's child order, so parts are picked by index.
      const want = new Set((part === "body" ? bodyNodes : corners.FL).map((n) => all.indexOf(n)));
      sc.listChildren().forEach((n, j) => {
        if (!want.has(j)) sc.removeChild(n);
      });
      if (part === "wheel") {
        const fl = hub.FL;
        shiftScale(doc, [-((fl.x - (front + rear) / 2) * s), -((fl.y - ground) * s), -((fl.z - zc) * s)], 1);
      }
      // One mesh per material: a car is a handful of draw calls, not one per part.
      // Far away, plain-colour materials share one small palette texture, so the car is fewer draw calls still.
      // (The paint stays its own material: the game repaints it.)
      if (i > 0) {
        for (const m of doc.getRoot().listMaterials()) if (m.getExtras().paint && !m.getBaseColorTexture()) m.setBaseColorTexture(white(doc));
        await doc.transform(palette({ min: 2, keepAttributes: false, cleanup: true }));
      }
      await doc.transform(prune(), dedup(), flatten(), joinMeshes({ keepNamed: false }), weld());
      const target = part === "body" ? lod.triangles : Math.max(300, Math.round(lod.triangles / 12));
      const tris = triangles(doc);
      if (tris > target) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: target / tris, error: lod.error ?? (i ? 0.06 : 0.01) }), prune());
      await encodeTextures(doc, part === "body" ? lod.texture : Math.min(lod.texture, 512));
      await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
      const out = join(dir, `${part}-lod${i}.glb`);
      await io.write(out, doc);
      (part === "body" ? lods : wheelLods).push({ file: `models/vehicles/${c.id}/${part}-lod${i}.glb`, distance: lod.distance ?? null, triangles: triangles(doc), bytes: statSync(out).size, texture: lod.texture });
    }
  }
  catalog.assets[c.id] = {
    id: c.id,
    category: "vehicles",
    kind: "vehicle",
    name: c.name,
    source: c.source.url,
    creator: c.source.creator,
    creatorUrl: c.source.creatorUrl ?? null,
    license: c.source.license,
    dimensions: dims,
    collision: { shape: "existing", note: "The vehicle keeps its physics chassis (sim/vehicle.ts); the model is fitted to its wheelbase." },
    lods,
    variants: c.variants ?? [],
    animations: null,
    rig: null,
    // "traffic": also drives the streets and fills car parks (every model that isn't only a player's vehicle).
    tags: ["car", ...(c.vehicle ? [c.vehicle] : []), ...(!c.vehicle || c.traffic ? ["traffic"] : []), ...(c.tags ?? [])],
    vehicle: c.vehicle ?? null,
    title: c.source.title,
    fit,
    seat: c.seat ?? null,
    wheel: `${c.id}-wheel`,
  };
  catalog.assets[`${c.id}-wheel`] = {
    ...catalog.assets[c.id],
    id: `${c.id}-wheel`,
    name: `${c.name} (wheel)`,
    dimensions: [+(fit.radius * 2).toFixed(3), +(fit.radius * 2).toFixed(3), fit.width],
    collision: { shape: "none" },
    lods: wheelLods,
    tags: ["wheel"],
    vehicle: null,
    fit: null,
    wheel: null,
  };
  built++;
  console.log(`${c.id}: fit ${JSON.stringify(fit)} dims ${dims}; ${lods.map((l, i) => `lod${i} ${l.triangles} tris ${(l.bytes / 1024).toFixed(0)} KB`).join(", ")}; wheel ${wheelLods.map((l) => l.triangles).join("/")} tris (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
const sorted = Object.fromEntries(Object.entries(catalog.assets).sort(([x], [y]) => x.localeCompare(y)));
writeFileSync(CATALOG, JSON.stringify({ ...catalog, assets: sorted }, null, 1) + "\n");
rmSync(tmp, { recursive: true, force: true });
console.log(`built ${built} cars; catalog has ${Object.keys(sorted).length} assets`);

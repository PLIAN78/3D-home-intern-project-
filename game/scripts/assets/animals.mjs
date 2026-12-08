// Builds the animals: realistic, rigged and animated models (CC BY / CC0, see
// game/assets-src/animals.source.json) made game-ready.
//
//   node animals.mjs [--raw <dir>] [--only <id,id>] [--toktx <path to toktx>]
//
// For each animal it:
//  1. keeps the clips the game uses, renamed to its roles (idle, walk, trot,
//     run, eat), and drops the rest;
//  2. takes the root motion out of moving clips, so they play on the spot
//     (the game moves the animal), and records how far each clip travels per
//     loop, so the game can match the legs to the ground speed;
//  3. converts old specular-glossiness materials, simplifies the meshes (they
//     stay skinned), and writes KTX2 textures and Meshopt geometry and
//     animation to public/models/animals/<id>.glb;
//  4. records it in src/assets/catalog.json (category "animals", kind "animal").
//
// The game sizes and turns each model when it loads it (models/animalModels.tsx):
// it poses the idle clip, measures the skinned body and scales it to the
// species' size with the feet on the ground, facing +x.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getBounds, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, metalRough, prune, resample, simplify, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { dropExtras, dropUnusedUVs, recolor, textureEncoder } from "./gltf-shared.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const game = resolve(here, "../..");
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const RAW = resolve(arg("--raw", process.env.CAIVAN_ASSETS_RAW ?? join(game, "assets-raw")));
const ONLY = arg("--only", "")?.split(",").filter(Boolean);
const TOKTX = arg("--toktx", process.env.TOKTX ?? "toktx");
const SRC = JSON.parse(readFileSync(join(game, "assets-src/animals.source.json"), "utf8"));
const OUT_DIR = join(game, "public/models/animals");
const CATALOG = join(game, "src/assets/catalog.json");

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const { encodeTextures, cleanup } = textureEncoder(TOKTX);

const rx = (list) => (list ?? []).map((s) => new RegExp(s, "i"));
const triangles = (doc) => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((k, p) => k + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3, 0), 0);
const duration = (a) => Math.max(...a.listSamplers().map((s) => s.getInput().getMax([])[0]));
const columnScale = (m) => Math.hypot(m[0], m[1], m[2]);

/**
 * Takes the root motion out of a clip: every translation channel that ends the
 * loop somewhere else than it started loses that drift, spread evenly over the
 * loop (the bob and sway stay). Returns how far the clip travels per loop, in
 * the model's scene units.
 */
function inPlace(anim) {
  let travel = 0;
  for (const ch of anim.listChannels()) {
    if (ch.getTargetPath() !== "translation") continue;
    const s = ch.getSampler(), input = s.getInput(), output = s.getOutput();
    const n = output.getCount();
    if (n < 2 || s.getInterpolation() === "CUBICSPLINE") continue;
    const t0 = input.getElement(0, [])[0], t1 = input.getElement(n - 1, [])[0];
    const first = output.getElement(0, []), last = output.getElement(n - 1, []);
    const drift = [last[0] - first[0], last[1] - first[1], last[2] - first[2]];
    const parent = ch.getTargetNode().getParentNode();
    const k = parent ? columnScale(parent.getWorldMatrix()) : 1;
    const d = Math.hypot(...drift) * k;
    if (d < 1e-4) continue;
    travel = Math.max(travel, d);
    // A copy of the output, so channels that share it (rare) aren't shifted twice.
    const out = output.clone();
    for (let i = 0; i < n; i++) {
      const f = (input.getElement(i, [])[0] - t0) / (t1 - t0 || 1);
      const v = out.getElement(i, []);
      out.setElement(i, [v[0] - drift[0] * f, v[1] - drift[1] * f, v[2] - drift[2] * f]);
    }
    s.setOutput(out);
  }
  return travel;
}

/** A local matrix whose mirror (if any) is a negative x scale, with a proper rotation (column-major 4x4). */
function remirror(m) {
  const c = [0, 1, 2].map((i) => [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]]);
  const len = c.map((v) => Math.hypot(...v));
  const cross = [c[1][1] * c[2][2] - c[1][2] * c[2][1], c[1][2] * c[2][0] - c[1][0] * c[2][2], c[1][0] * c[2][1] - c[1][1] * c[2][0]];
  const det = c[0][0] * cross[0] + c[0][1] * cross[1] + c[0][2] * cross[2];
  const s = [det < 0 ? -len[0] : len[0], len[1], len[2]];
  const r = c.map((v, i) => v.map((x) => x / s[i]));
  // Rotation matrix (columns r0, r1, r2) to quaternion.
  const [m00, m10, m20] = r[0], [m01, m11, m21] = r[1], [m02, m12, m22] = r[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const k = 0.5 / Math.sqrt(tr + 1);
    q = [(m21 - m12) * k, (m02 - m20) * k, (m10 - m01) * k, 0.25 / k];
  } else if (m00 > m11 && m00 > m22) {
    const k = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * k, (m01 + m10) / k, (m02 + m20) / k, (m21 - m12) / k];
  } else if (m11 > m22) {
    const k = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / k, 0.25 * k, (m12 + m21) / k, (m02 - m20) / k];
  } else {
    const k = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / k, (m12 + m21) / k, 0.25 * k, (m10 - m01) / k];
  }
  // Recompose column-major: M = T · R · S.
  const [x, y, z, w] = q;
  const R = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
  return [R[0] * s[0], R[1] * s[0], R[2] * s[0], 0, R[3] * s[1], R[4] * s[1], R[5] * s[1], 0, R[6] * s[2], R[7] * s[2], R[8] * s[2], 0, m[12], m[13], m[14], 1];
}

const catalog = JSON.parse(readFileSync(CATALOG, "utf8"));
mkdirSync(OUT_DIR, { recursive: true });
/** Length, height and width (m) of the sized animal in its rest pose, front along +x. */
function dimensionsOf(doc, a) {
  const { min, max } = getBounds(doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]);
  const ext = max.map((v, i) => v - min[i]);
  const along = /z$/.test(a.forward ?? "+x");
  const [length, height, width] = along ? [ext[2], ext[1], ext[0]] : [ext[0], ext[1], ext[2]];
  const k = a.size.length ? a.size.length / length : a.size.height / height;
  return [length, height, width].map((v) => +(v * k).toFixed(3));
}

let built = 0;
for (const a of SRC.animals) {
  if (ONLY?.length && !ONLY.includes(a.id)) continue;
  const file = join(RAW, a.source.file);
  if (!existsSync(file)) {
    console.warn(`${a.id}: missing ${file}`);
    continue;
  }
  const t0 = Date.now();
  const doc = await io.read(file);
  const root = doc.getRoot();
  if (root.listExtensionsUsed().some((e) => e.extensionName === "KHR_materials_pbrSpecularGlossiness")) await doc.transform(metalRough());
  dropExtras(doc);
  // Fur and hide are matte: no metal, rough (eyes and hooves' shine come from their own materials).
  const shiny = rx(a.shiny ?? ["eye", "cornea", "horseshoe", "nose"]);
  for (const m of root.listMaterials()) {
    if (shiny.some((r) => r.test(m.getName()))) continue;
    m.setMetallicFactor(0).setMetallicRoughnessTexture(null).setRoughnessFactor(a.roughness ?? 0.85);
  }
  // A node mirrored by a rotation plus a negative scale on every axis (some FBX
  // exports) draws upside down in three.js: rewrite it as the same matrix with
  // only x mirrored and a plain rotation.
  for (const n of root.listNodes()) if (n.getScale().some((v) => v < 0)) n.setMatrix(remirror(n.getMatrix()));
  // glTF ignores a skinned mesh's own node transform, but three.js applies it:
  // move skinned meshes to the scene root with no transform, as the spec draws them.
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  for (const n of root.listNodes()) {
    if (!n.getSkin() || !n.getMesh()) continue;
    n.getParentNode()?.removeChild(n);
    if (!scene.listChildren().includes(n)) scene.addChild(n);
    n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
  }

  // Clips: keep the ones the game uses, under their roles' names.
  const clips = {};
  const byName = new Map(root.listAnimations().map((x) => [x.getName(), x]));
  for (const [role, name] of Object.entries(a.clips)) {
    const anim = byName.get(name);
    if (!anim) throw new Error(`${a.id}: no clip "${name}" (has ${[...byName.keys()].join(", ")})`);
    if (Object.values(clips).some((c) => c.source === name)) {
      // Two roles can share a clip (an animal with one walk does for walk and trot).
      clips[role] = { ...Object.values(clips).find((c) => c.source === name), source: name };
      continue;
    }
    anim.setName(role);
    const travel = inPlace(anim);
    clips[role] = { source: name, duration: +duration(anim).toFixed(3), travel: +travel.toFixed(4) };
  }
  // Drop the other clips with their channels and samplers (an orphaned sampler would keep its keyframes in the file).
  for (const anim of root.listAnimations()) {
    if (Object.keys(clips).includes(anim.getName())) continue;
    for (const ch of anim.listChannels()) ch.dispose();
    for (const sm of anim.listSamplers()) sm.dispose();
    anim.dispose();
  }

  // Parts to drop: stray props, ground planes and shadow cards (by node name), or
  // by material (hair cards too dense to keep, teeth hidden in the mouth).
  for (const re of rx(a.drop)) for (const n of root.listNodes()) if (n.getMesh() && re.test(n.getName())) n.setMesh(null);
  const dropMats = rx(a.dropMaterials);
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) if (dropMats.some((r) => r.test(p.getMaterial()?.getName() ?? ""))) p.dispose();
  dropUnusedUVs(doc);
  if (a.recolor) await recolor(doc, rx(a.recolor.materials), a.recolor.color);

  await doc.transform(prune(), dedup(), weld(), resample({ tolerance: 1e-4 }));
  const tris = triangles(doc), target = a.triangles ?? 12000;
  if (tris > target) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: target / tris, error: a.error ?? 0.004 }), prune());
  const dims = dimensionsOf(doc, a);
  await encodeTextures(doc, a.texture ?? 1024);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const out = join(OUT_DIR, `${a.id}.glb`);
  await io.write(out, doc);

  catalog.assets[a.id] = {
    id: a.id,
    category: "animals",
    kind: "animal",
    name: a.name,
    source: a.source.url,
    creator: a.source.creator,
    creatorUrl: a.source.creatorUrl ?? null,
    license: a.source.license,
    dimensions: dims,
    collision: { shape: "existing", note: "The animal keeps its own collider (sim/animal.ts, or none for wildlife); the model is sized to its species." },
    lods: [{ file: `models/animals/${a.id}.glb`, distance: null, triangles: triangles(doc), bytes: statSync(out).size, texture: a.texture ?? 1024 }],
    variants: [],
    animations: Object.keys(clips),
    rig: "skinned",
    tags: ["animal", ...a.roles],
    title: a.source.title,
    animal: {
      roles: a.roles,
      forward: a.forward ?? "+x",
      size: a.size,
      clips,
      speeds: a.speeds ?? {},
      seat: a.seat ?? null,
      gait: a.gait ?? null,
    },
  };
  built++;
  console.log(`${a.id}: ${tris} -> ${triangles(doc)} tris, ${(statSync(out).size / 1024).toFixed(0)} KB; clips ${Object.entries(clips).map(([r, c]) => `${r}=${c.source} ${c.duration}s travel ${c.travel}`).join("; ")} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
const sorted = Object.fromEntries(Object.entries(catalog.assets).sort(([x], [y]) => x.localeCompare(y)));
writeFileSync(CATALOG, JSON.stringify({ ...catalog, assets: sorted }, null, 1) + "\n");
cleanup();
console.log(`built ${built} animals; catalog has ${Object.keys(sorted).length} assets`);

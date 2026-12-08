// Texture and material helpers shared by cars.mjs and animals.mjs.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { KHRMaterialsIridescence, KHRMaterialsIOR, KHRMaterialsSheen, KHRMaterialsSpecular, KHRMaterialsTransmission, KHRMaterialsVariants, KHRMaterialsVolume, KHRTextureBasisu, KHRMaterialsEmissiveStrength, KHRMaterialsDispersion, KHRMaterialsAnisotropy } from "@gltf-transform/extensions";
import sharp from "sharp";

const pot = (n) => 2 ** Math.round(Math.log2(Math.max(4, n)));

/**
 * KTX2 texture encoding with toktx: `encodeTextures(doc, maxSize)` turns every
 * texture into KTX2 at most `maxSize` px (data maps at half that); call
 * `cleanup()` when done.
 */
export function textureEncoder(toktx) {
  const tmp = mkdtempSync(join(tmpdir(), "caivan-ktx2-"));
  function toKtx2(png, { normal = false, exact = false } = {}) {
    const i = join(tmp, "in.png"), o = join(tmp, "out.ktx2");
    writeFileSync(i, png);
    // UASTC for data maps and colour palettes (ETC1S would shift the flat colours); ETC1S for ordinary colour maps.
    const args = normal || exact
      ? ["--t2", "--encode", "uastc", "--uastc_quality", "1", "--uastc_rdo_l", "1", "--zcmp", "18", "--assign_oetf", normal ? "linear" : "srgb", "--genmipmap", o, i]
      : ["--t2", "--encode", "etc1s", "--clevel", "2", "--qlevel", "200", "--assign_oetf", "srgb", "--genmipmap", o, i];
    execFileSync(toktx, args, { stdio: "pipe" });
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
  return { encodeTextures, cleanup: () => rmSync(tmp, { recursive: true, force: true }) };
}

/** Drops texture coordinate sets no material reads (some exports carry six; a GPU allows only so many). */
export function dropUnusedUVs(doc) {
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      const m = p.getMaterial();
      const infos = m ? [m.getBaseColorTextureInfo(), m.getNormalTextureInfo(), m.getMetallicRoughnessTextureInfo(), m.getOcclusionTextureInfo(), m.getEmissiveTextureInfo()] : [];
      const used = new Set(infos.filter((t, i) => t && [m.getBaseColorTexture(), m.getNormalTexture(), m.getMetallicRoughnessTexture(), m.getOcclusionTexture(), m.getEmissiveTexture()][i]).map((t) => t.getTexCoord()));
      for (const sem of p.listSemantics()) {
        const k = sem.match(/^TEXCOORD_(\d+)$/)?.[1];
        if (k !== undefined && +k > 0 && !used.has(+k)) p.setAttribute(sem, null);
      }
    }
  }
}

/**
 * Drops material extensions that cost a lot to render or that three.js ignores;
 * keeps clearcoat (car paint). See-through glass (transmission, or a glass
 * material by name) becomes dark tinted glass with plain alpha blending, which
 * every GPU draws cheaply and still shows the cabin.
 */
export function dropExtras(doc, glassNames = []) {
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
 * Repaints a model whose paint (or fur) is in its colour texture: pixels near the paint's
 * own hue take `hex`, keeping their shading (dirt, shadow and highlights);
 * trim, lights and glass keep their colours. Untextured paint just changes colour.
 */
export async function recolor(doc, materials, hex) {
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
      if (sat > 0.3 && Math.abs(((h - hue + 540) % 360) - 180) < 25) {
        vSum += v;
        n++;
      }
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

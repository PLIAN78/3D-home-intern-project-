import * as THREE from "three";
import { loadKtx2 } from "../assets/loader";
import { useQuality } from "../render/quality";
import surfaces from "../render/textures.json";
import type { MatKey } from "./builder";

/**
 * One shared material per surface for every Caivan house: photo-scanned,
 * tiling Poly Haven textures (colour, normal, AO/roughness) in KTX2, with the
 * per-house colour multiplied in from vertex colours. UVs are in metres, so
 * each texture repeats at its real-world size. On "fast" graphics only the
 * colour maps load.
 */

interface SurfaceTex {
  path: string;
  metres: number;
  tint: boolean;
}
const TEX = (surfaces as unknown as { neutral: number; textures: Record<string, SurfaceTex> }).textures;
const NEUTRAL = (surfaces as unknown as { neutral: number }).neutral ?? 0.5;

/** Which texture each house surface uses. */
const SOURCE: Partial<Record<MatKey, string>> = {
  "brick-red": "brick-red",
  "brick-dark": "brick-dark",
  "brick-buff": "brick-buff",
  "stone-light": "stone-light",
  "stone-dark": "stone-dark",
  "siding-lap": "siding-lap",
  "siding-vertical": "siding-vertical",
  roof: "roof-shingle",
  concrete: "concrete",
};

/**
 * Painted trim and doors are satin, not gloss; the scanned roughness maps are
 * scaled up a little (×1.3) because under the game's bright sky dome smooth
 * siding mirrored too much blue at grazing angles.
 */
const ROUGH: Partial<Record<MatKey, number>> = { paint: 0.78, wrap: 0.88 };
const ROUGH_SCALE = 1.3;

const cache = new Map<string, THREE.Material>();
const textures = new Map<string, Promise<THREE.Texture>>();

function tex(url: string, metres: number, srgb: boolean) {
  const key = url;
  let p = textures.get(key);
  if (!p) {
    p = loadKtx2(import.meta.env.BASE_URL + url).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1 / metres, 1 / metres);
      t.anisotropy = 8;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.needsUpdate = true;
      return t;
    });
    textures.set(key, p);
  }
  return p;
}

/**
 * Distant-house materials hide whole chunks on the GPU: the far (LOD 1) model of
 * the city is one mesh per material, and chunks near the camera, drawn in full
 * detail instead, are flagged here and collapsed in the vertex shader.
 */
export const MAX_CHUNKS = 256;
export const farHide = { value: new Float32Array(MAX_CHUNKS) };

function hideChunks(m: THREE.Material) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uHide = farHide;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute float aChunk;\nuniform float uHide[${MAX_CHUNKS}];`)
      .replace("#include <project_vertex>", "#include <project_vertex>\nif (uHide[int(aChunk + 0.5)] > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);");
  };
  m.customProgramCacheKey = () => "house-far";
}

/** The material for a surface (cached; textures attach when they arrive). `far`: the chunk-hiding variant for distant houses. */
export function houseMaterial(key: MatKey, far = false): THREE.Material {
  const high = useQuality.getState().level === "high";
  const ck = `${key}:${high ? "h" : "l"}:${far ? "far" : "near"}`;
  let m = cache.get(ck);
  if (m) return m;
  if (key === "glass") {
    m = new THREE.MeshPhysicalMaterial({ color: "#0d1317", roughness: 0.04, metalness: 0, envMapIntensity: 7, clearcoat: 1, clearcoatRoughness: 0.02, reflectivity: 0.6 });
  } else {
    const std = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: ROUGH[key] ?? 0.85, metalness: 0 });
    const src = SOURCE[key] ? TEX[SOURCE[key]!] : undefined;
    if (src) {
      // Tinted maps average mid grey: scale so the vertex colour comes out as painted.
      if (src.tint) std.color.setScalar(1 / NEUTRAL);
      void tex(src.path + "color.ktx2", src.metres, true).then((t) => {
        std.map = t;
        std.needsUpdate = true;
      });
      // Far houses skip the normal and AO/roughness maps (too small on screen to show them).
      if (high && !far) {
        void tex(src.path + "normal.ktx2", src.metres, false).then((t) => {
          std.normalMap = t;
          std.needsUpdate = true;
        });
        void tex(src.path + "arm.ktx2", src.metres, false).then((t) => {
          std.roughnessMap = t;
          std.aoMap = t;
          std.aoMapIntensity = 0.7;
          std.roughness = ROUGH_SCALE;
          std.needsUpdate = true;
        });
      }
    }
    m = std;
  }
  if (far) hideChunks(m);
  m.name = `house:${key}${far ? ":far" : ""}`;
  cache.set(ck, m);
  return m;
}

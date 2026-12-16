import { FRONT_POINTS, FRONT_RESERVE, ISLE } from "../world/paving";
import * as THREE from "three";
import scannedCatalog from "./textures.json";
import { loadKtx2 } from "../assets/loader";
import { asphaltMaps, barkMaps, concreteMaps, dirtMaps, grassMaps, lumberMaps, macroVariationTexture, osbMaps, shingleMaps, sidingMaps, waterNormalMap, type PbrMaps } from "./textures";

/**
 * Shared physically based materials. Every material is cached, so the whole
 * world uses a handful of shader programs.
 */

const plain = new Map<string, THREE.MeshStandardMaterial>();

/** A plain PBR colour (cached). `rough`/`metal` follow glTF conventions. */
export function mat(color: string, opts: { emissive?: string; emissiveIntensity?: number; rough?: number; metal?: number; flat?: boolean } = {}) {
  const key = `${color}|${opts.emissive ?? ""}|${opts.emissiveIntensity ?? 1}|${opts.rough ?? 0.75}|${opts.metal ?? 0}|${opts.flat ? 1 : 0}`;
  let m = plain.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.rough ?? 0.75,
      metalness: opts.metal ?? 0,
      emissive: opts.emissive ?? "#000000",
      emissiveIntensity: opts.emissive ? (opts.emissiveIntensity ?? 1) : 0,
      flatShading: opts.flat ?? false,
    });
    plain.set(key, m);
  }
  return m;
}

const physical = new Map<string, THREE.MeshPhysicalMaterial>();

/** Glossy automotive paint: base coat plus a clear coat that catches the sky. */
export function carPaint(color: string) {
  let m = physical.get(`paint:${color}`);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.45, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 2.6 });
    physical.set(`paint:${color}`, m);
  }
  return m;
}

/**
 * Dark tinted glass that mirrors the sky. Opaque, because vehicle cabins aren't
 * modelled inside: see-through glass would show the body paint behind it.
 */
export function glass(tint = "#0d141a") {
  let m = physical.get(`glass:${tint}`);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color: tint, metalness: 0.2, roughness: 0.03, envMapIntensity: 5, clearcoat: 1, clearcoatRoughness: 0 });
    physical.set(`glass:${tint}`, m);
  }
  return m;
}

export const chrome = () => mat("#e8eaee", { metal: 1, rough: 0.12 });
export const rubber = () => mat("#151617", { rough: 0.92 });

/** Cloth with a soft sheen (clothes, seats). */
export function fabric(color: string, sheen = 0.4) {
  let m = physical.get(`fabric:${color}:${sheen}`);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.88, sheen, sheenRoughness: 0.7, sheenColor: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.4) });
    physical.set(`fabric:${color}:${sheen}`, m);
  }
  return m;
}

/** Skin: soft, slightly warm specular. */
export function skin(color: string) {
  let m = physical.get(`skin:${color}`);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.62, sheen: 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color("#ffb8a0") });
    physical.set(`skin:${color}`, m);
  }
  return m;
}

/** Retro-reflective safety tape: bright under light, like the stripes on a hi-vis vest. */
export function reflective() {
  return mat("#e9edf0", { rough: 0.25, metal: 0.6, emissive: "#3a3d40", emissiveIntensity: 0.3 });
}

// ── World-mapped ground surfaces ───────────────────────────────────────────

/**
 * Patches a standard material so its textures are mapped by world position
 * (metres / `tile`), whatever the mesh's own UVs, and modulated by a large,
 * soft noise so big areas don't show a repeating pattern.
 */
function worldMapped(m: THREE.MeshStandardMaterial, tile: number, macro = 0.22) {
  const macroTex = macroVariationTexture();
  macroTex.colorSpace = THREE.NoColorSpace;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWorldTile = { value: 1 / tile };
    shader.uniforms.uMacro = { value: macroTex };
    shader.uniforms.uMacroAmount = { value: macro };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uWorldTile;\nvarying vec2 vWorldXZ;")
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
        vec4 wp = modelMatrix * vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #endif
        vWorldXZ = wp.xz;
        vec2 wuv = wp.xz * uWorldTile;
        #ifdef USE_MAP
          vMapUv = wuv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = wuv;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = wuv;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uMacro;\nuniform float uMacroAmount;\nvarying vec2 vWorldXZ;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float macroA = texture2D(uMacro, vWorldXZ * 0.0061).r;
        float macroB = texture2D(uMacro, vWorldXZ * 0.0213 + 0.37).r;
        diffuseColor.rgb *= 1.0 + (macroA * 0.65 + macroB * 0.35 - 0.5) * 2.0 * uMacroAmount;`,
      );
  };
  m.customProgramCacheKey = () => `world-mapped-${tile}-${macro}`;
  return m;
}

function surface(key: string, maps: PbrMaps, tile: number, opts: { color?: string; normalScale?: number; macro?: number; rough?: number } = {}) {
  let m = physical.get(key) as unknown as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      map: maps.map,
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap,
      roughness: opts.rough ?? 1,
      color: opts.color ?? "#ffffff",
      normalScale: new THREE.Vector2(opts.normalScale ?? 1, opts.normalScale ?? 1),
    });
    worldMapped(m, tile, opts.macro);
    physical.set(key, m as unknown as THREE.MeshPhysicalMaterial);
  }
  return m;
}

/**
 * Photo-scanned Poly Haven ground textures (KTX2, public/textures) take over
 * from the procedural ones once they've loaded: asphalt with its patches and
 * cracks, lawn, graded soil. Tinted sets are colour-neutralised, so the
 * material colour sets the hue.
 */
function scanned(m: THREE.MeshStandardMaterial, id: string, tint?: string, each?: (tex: THREE.Texture) => void, only?: "color") {
  const t = SCANNED.textures[id];
  if (!t) return m;
  const base = import.meta.env.BASE_URL + t.path;
  const set = (url: string, srgb: boolean, apply: (tex: THREE.Texture) => void) =>
    void loadKtx2(base + url).then((tex) => {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 8;
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      each?.(tex);
      apply(tex);
      m.needsUpdate = true;
    });
  set("color.ktx2", true, (tex) => {
    m.map = tex;
    if (tint) m.color.set(tint).multiplyScalar(1 / SCANNED.neutral);
  });
  if (only) return m;
  set("normal.ktx2", false, (tex) => (m.normalMap = tex));
  set("arm.ktx2", false, (tex) => (m.roughnessMap = tex));
  return m;
}
const SCANNED = scannedCatalog as unknown as { neutral: number; textures: Record<string, { path: string; metres: number }> };
const metres = (id: string, fallback: number) => SCANNED.textures[id]?.metres ?? fallback;

export const groundGrass = () => scanned(surface("grass", grassMaps(), metres("lawn", 3.2), { normalScale: 0.8, macro: 0.3 }), "lawn", "#6b8a45");
export const groundAsphalt = () => scanned(surface("asphalt", asphaltMaps(), metres("asphalt", 4), { normalScale: 0.6, macro: 0.18, color: "#d8d8d8" }), "asphalt");
/** Sidewalks and driveways: weathered concrete (scanned colour) over the painted 1.6 m slab joints and broom finish. */
export const groundConcrete = () => scanned(surface("concrete", concreteMaps(), 1.6, { normalScale: 0.6, macro: 0.12 }), "concrete-worn", "#d2cfc8", undefined, "color");
export const groundDirt = () => scanned(surface("dirt", dirtMaps(), metres("dirt", 3), { normalScale: 1, macro: 0.25 }), "dirt");
/** Grey interlocking concrete pavers (the campus plazas): the scan's warm grey, lightened and cooled a little. */
export const groundPavers = () => {
  const m = scanned(surface("pavers", concreteMaps(), metres("pavers", 1.92), { normalScale: 0.8, macro: 0.1 }), "pavers");
  m.color.setRGB(1.12, 1.17, 1.24);
  return m;
};

/** Loads one map of a scanned set into a shader uniform (or anything else) when it arrives. */
function scannedInto(id: string, file: "color" | "normal" | "arm", apply: (tex: THREE.Texture) => void) {
  const t = SCANNED.textures[id];
  if (!t) return;
  void loadKtx2(import.meta.env.BASE_URL + t.path + file + ".ktx2").then((tex) => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.colorSpace = file === "color" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    apply(tex);
  });
}
/** A 1×1 stand-in until a texture loads (an sRGB colour, or a flat normal). */
function swatch(r: number, g: number, b: number, srgb = true) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/**
 * Where the woods are, for the forest floor: a soft top-down density map of
 * the wild trees (Countryside paints it from HILL_TREES), 0 in the open.
 */
const HILLS = {
  uWoods: { value: swatch(0, 0, 0, false) as THREE.Texture },
  uWoodsHalf: { value: 1100 },
  uFields: { value: swatch(110, 118, 64) as THREE.Texture },
  uForest: { value: swatch(104, 92, 60) as THREE.Texture },
  uForestN: { value: swatch(128, 128, 255, false) as THREE.Texture },
  uRock: { value: swatch(112, 106, 96) as THREE.Texture },
  uRockN: { value: swatch(128, 128, 255, false) as THREE.Texture },
  uPave: { value: null as THREE.Texture | null },
  uPaveGain: { value: new THREE.Vector3(0.78, 0.78, 0.8) },
  uMountain: { value: new THREE.Vector3() },
};
export function setHillsWoods(tex: THREE.Texture, half: number, mountain: { x: number; z: number; summit: number }) {
  HILLS.uWoods.value = tex;
  HILLS.uWoodsHalf.value = half;
  HILLS.uMountain.value.set(mountain.x, mountain.z, mountain.summit);
}

/**
 * The hills and fields, with everything north of the Owawa River paved: grass
 * south of the river, on the north bank below the riverfront street and on
 * Heron Gardens Island; concrete paving across the rest of the north shore
 * (world/paving.ts). It fades out beyond the edge of the playable area.
 *
 * The ground is four photo-scanned surfaces blended in the shader: meadow
 * grass (close up), a grassland seen from afar that takes over with distance
 * and breaks up the repeats, leaf litter and moss under the woods, and rocky
 * ground on steep slopes and Mount Tamarack's bare summit.
 */
export function groundHills() {
  let m = physical.get("hills") as unknown as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    const g = grassMaps(), c = concreteMaps();
    HILLS.uPave.value = c.map;
    const lawnTile = metres("lawn", 3.2) * 1.3;
    const mm = new THREE.MeshStandardMaterial({ map: g.map, normalMap: g.normalMap, roughnessMap: g.roughnessMap, roughness: 1, color: "#ffffff", normalScale: new THREE.Vector2(0.8, 0.8) });
    worldMapped(mm, lawnTile, 0.3);
    // Meadow grass: a little more olive and drier than the mown lawns in town.
    scanned(mm, "lawn", "#6a7b43");
    scannedInto("fields", "color", (t) => (HILLS.uFields.value = t));
    scannedInto("forest-floor", "color", (t) => (HILLS.uForest.value = t));
    scannedInto("forest-floor", "normal", (t) => (HILLS.uForestN.value = t));
    scannedInto("rock-ground", "color", (t) => (HILLS.uRock.value = t));
    scannedInto("rock-ground", "normal", (t) => (HILLS.uRockN.value = t));
    scannedInto("concrete-worn", "color", (t) => {
      HILLS.uPave.value = t;
      HILLS.uPaveGain.value.set(0.74, 0.73, 0.7).multiplyScalar(1 / SCANNED.neutral);
    });
    const base = mm.onBeforeCompile;
    mm.onBeforeCompile = (shader, renderer) => {
      base.call(mm, shader, renderer);
      Object.assign(shader.uniforms, HILLS);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vWorldY;\nvarying float vUp;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvWorldY = (modelMatrix * vec4(transformed, 1.0)).y;\nvUp = normalize(mat3(modelMatrix) * objectNormal).y;");
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform sampler2D uPave, uWoods, uFields, uForest, uForestN, uRock, uRockN;
          uniform vec3 uPaveGain, uMountain;
          uniform float uWoodsHalf;
          uniform vec2 uFront[${FRONT_POINTS.length}];
          varying float vWorldY;
          varying float vUp;
          float coverForest = 0.0, coverRock = 0.0;

          // The riverfront street's centre line at x (straight between its points, held past the ends).
          float frontZ(float x) {
            if (x <= uFront[0].x) return uFront[0].y;
            for (int i = 0; i < ${FRONT_POINTS.length - 1}; i++) {
              vec2 a = uFront[i], b = uFront[i + 1];
              if (x <= b.x) return mix(a.y, b.y, (x - a.x) / (b.x - a.x));
            }
            return uFront[${FRONT_POINTS.length - 1}].y;
          }
          float paveAmount(vec2 p, float y) {
            // Paved out to the riverfront street's south sidewalk; the bank below it stays green.
            float edge = frontZ(p.x) + ${FRONT_RESERVE.toFixed(1)};
            float north = smoothstep(edge + 0.6, edge - 0.6, p.y);
            // Dry ground only (the river and lake beds stay natural), and not the island.
            float dry = smoothstep(${(-1.4 - 0.07).toFixed(2)}, ${(-1.4 - 0.01).toFixed(2)}, y);
            float isle = length(vec2((p.x - (${ISLE.x.toFixed(1)})) / ${ISLE.rx.toFixed(1)}, (p.y - (${ISLE.z.toFixed(1)})) / ${ISLE.rz.toFixed(1)}));
            return north * dry * smoothstep(1.22, 1.32, isle) * smoothstep(-1090.0, -1010.0, p.y) * smoothstep(1090.0, 1010.0, abs(p.x));
          }`,
        )
        .replace(
          "* 2.0 * uMacroAmount;",
          `* 2.0 * uMacroAmount;
          {
            float dist = length(vViewPosition);
            // Grassland seen from further off: breaks up the close-up repeats, and takes over with distance.
            vec3 fields = texture2D(uFields, vWorldXZ / 15.0).rgb * vec3(0.8, 1.3, 1.95);
            vec3 fields2 = texture2D(uFields, vWorldXZ / 61.0 + 0.31).rgb * vec3(0.8, 1.3, 1.95);
            float far = smoothstep(18.0, 160.0, dist);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(fields, fields2, 0.4), mix(0.22, 0.75, far));
            // Leaf litter and moss through the woods (and a little under lone trees).
            float woods = texture2D(uWoods, (vWorldXZ + uWoodsHalf) / (2.0 * uWoodsHalf)).r;
            coverForest = smoothstep(0.45, 0.85, woods + (macroB - 0.5) * 0.6) * smoothstep(-1.2, -0.6, vWorldY);
            // Shaded, damp litter with moss and grass coming through.
            vec3 litter = texture2D(uForest, vWorldXZ / 2.6).rgb * vec3(0.36, 0.345, 0.32);
            litter = mix(litter, fields * 0.68, 0.3 + 0.2 * far);
            diffuseColor.rgb = mix(diffuseColor.rgb, litter, coverForest);
            // Bare rock on steep ground and on Mount Tamarack's summit.
            float steep = smoothstep(0.86, 0.74, vUp);
            float summit = uMountain.z > 0.0 ? smoothstep(uMountain.z * 1.5, uMountain.z * 0.6, length(vWorldXZ - uMountain.xy)) : 0.0;
            coverRock = smoothstep(0.38, 0.62, max(steep, summit) + (macroA - 0.5) * 0.55);
            // Stony ground with grass and lichen in the cracks.
            vec3 rock = mix(texture2D(uRock, vWorldXZ / 3.2).rgb * 0.62, fields * 0.75, 0.22);
            diffuseColor.rgb = mix(diffuseColor.rgb, rock, coverRock);
          }
          float pave = paveAmount(vWorldXZ, vWorldY);
          if (pave > 0.0) {
            vec3 slab = texture2D(uPave, vWorldXZ / 3.0).rgb * uPaveGain;
            // Joints every 3 m, like poured paving.
            vec2 cell = abs(fract(vWorldXZ / 3.0) - 0.5);
            slab *= 1.0 - 0.18 * smoothstep(0.47, 0.495, max(cell.x, cell.y));
            diffuseColor.rgb = mix(diffuseColor.rgb, slab, pave);
            coverForest *= 1.0 - pave;
            coverRock *= 1.0 - pave;
          }`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          // Litter and stone are matt: no grazing sheen when you look toward the sun.
          "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1.0, max(coverForest, coverRock));",
        )
        .replace(
          "#include <normal_fragment_maps>",
          THREE.ShaderChunk.normal_fragment_maps.replace(
            "vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;",
            `vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
            mapN = mix(mapN, texture2D(uForestN, vWorldXZ / 2.6).xyz * 2.0 - 1.0, coverForest);
            mapN = mix(mapN, (texture2D(uRockN, vWorldXZ / 3.2).xyz * 2.0 - 1.0) * vec3(1.4, 1.4, 1.0), coverRock);`,
          ),
        );
      shader.uniforms.uFront = { value: FRONT_POINTS.map(([x, z]) => new THREE.Vector2(x, z)) };
    };
    mm.customProgramCacheKey = () => "hills-scanned";
    m = mm;
    physical.set("hills", m as unknown as THREE.MeshPhysicalMaterial);
  }
  return m;
}

/**
 * Boulders and stones: scanned rocky ground (Poly Haven "Rock Ground 02")
 * projected onto them from three sides in world space, so any lump of
 * geometry gets a granite-like grain without UVs. Instance colours shade it.
 */
const BOULDER = {
  uRock: { value: swatch(150, 144, 134) as THREE.Texture },
  uRockN: { value: swatch(128, 128, 255, false) as THREE.Texture },
};
export function boulderMaterial() {
  let m = physical.get("boulder") as unknown as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    const mm = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92 });
    scannedInto("rock-ground", "color", (t) => (BOULDER.uRock.value = t));
    scannedInto("rock-ground", "normal", (t) => (BOULDER.uRockN.value = t));
    mm.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, BOULDER);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vRockP;\nvarying vec3 vRockN;")
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
          #ifdef USE_INSTANCING
            vRockP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
            vRockN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
          #else
            vRockP = (modelMatrix * vec4(transformed, 1.0)).xyz;
            vRockN = normalize(mat3(modelMatrix) * objectNormal);
          #endif`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D uRock, uRockN;\nvarying vec3 vRockP;\nvarying vec3 vRockN;\nvec3 rockW;")
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          rockW = pow(abs(normalize(vRockN)), vec3(4.0));
          rockW /= rockW.x + rockW.y + rockW.z;
          const float RS = 1.0 / 1.4;
          vec3 rockC = texture2D(uRock, vRockP.zy * RS).rgb * rockW.x + texture2D(uRock, vRockP.xz * RS).rgb * rockW.y + texture2D(uRock, vRockP.xy * RS).rgb * rockW.z;
          // Greyer than the photographed ground (granite rather than soil), lichen-dark on top.
          float grey = dot(rockC, vec3(0.3, 0.55, 0.15));
          rockC = mix(vec3(grey), rockC, 0.45) * 1.25;
          rockC *= mix(1.0, 0.82, smoothstep(0.5, 0.95, normalize(vRockN).y));
          diffuseColor.rgb *= rockC;`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `{
            vec3 n = normalize(vRockN);
            vec3 tx = texture2D(uRockN, vRockP.zy * RS).xyz * 2.0 - 1.0;
            vec3 ty = texture2D(uRockN, vRockP.xz * RS).xyz * 2.0 - 1.0;
            vec3 tz = texture2D(uRockN, vRockP.xy * RS).xyz * 2.0 - 1.0;
            // Whiteout blend of the three projections into a world-space normal.
            tx = vec3(tx.xy * 1.3 + n.zy, abs(tx.z) * n.x);
            ty = vec3(ty.xy * 1.3 + n.xz, abs(ty.z) * n.y);
            tz = vec3(tz.xy * 1.3 + n.xy, abs(tz.z) * n.z);
            vec3 nw = normalize(tx.zyx * rockW.x + ty.xzy * rockW.y + tz.xyz * rockW.z);
            normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
          }`,
        );
    };
    mm.customProgramCacheKey = () => "boulder-triplanar";
    m = mm;
    physical.set("boulder", m as unknown as THREE.MeshPhysicalMaterial);
  }
  return m;
}

/**
 * Ground ribbons (world/Walkways): a woodland trail of packed earth and a
 * creek's muddy banks, both with ragged, soft edges that fade into the grass
 * (aEdge runs 0→1 across the ribbon); a creek's water; and paved footpaths of
 * broom-finished concrete in a given colour.
 */
export type WalkLook = "trail" | "bank" | "water" | "paved";
export function walkMaterial(look: WalkLook, color = "#c3bda9") {
  const key = `walk-${look}-${look === "paved" ? color : ""}`;
  let m = physical.get(key) as unknown as THREE.Material | undefined;
  if (m) return m;
  if (look === "water") {
    const normal = waterNormalMap().clone();
    normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
    normal.repeat.set(0.3, 0.3);
    normal.needsUpdate = true;
    // Clear, shallow creek water over a dark bed: mostly sky reflection, with soft rather than blinding glints.
    m = new THREE.MeshPhysicalMaterial({ color: "#1c302c", roughness: 0.2, specularIntensity: 0.55, normalMap: normal, normalScale: new THREE.Vector2(0.3, 0.3), clearcoat: 0.3, clearcoatRoughness: 0.18, envMapIntensity: 2.2, transparent: true, opacity: 0.88, depthWrite: false });
  } else if (look === "paved") {
    const maps = concreteMaps();
    const mm = new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.roughnessMap, color, normalScale: new THREE.Vector2(0.5, 0.5) });
    worldMapped(mm, metres("concrete", 2), 0.12);
    scanned(mm, "concrete", color);
    m = mm;
  } else {
    const maps = dirtMaps();
    const mm = new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.roughnessMap, roughness: look === "bank" ? 0.75 : 1, transparent: true, depthWrite: false, color: look === "bank" ? "#9a9184" : "#f2ece4" });
    worldMapped(mm, metres("dirt", 1.3) * 1.2, 0.3);
    scanned(mm, "dirt");
    const base = mm.onBeforeCompile;
    mm.onBeforeCompile = (shader, renderer) => {
      base.call(mm, shader, renderer);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aEdge;\nvarying float vEdge;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvEdge = aEdge;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vEdge;")
        .replace(
          "#include <alphamap_fragment>",
          `#include <alphamap_fragment>
          // Ragged edges: worn into the grass, wider in places.
          float across = min(vEdge, 1.0 - vEdge) * 2.0;
          float rag = texture2D(uMacro, vWorldXZ * 0.11).r * 0.7 + texture2D(uMacro, vWorldXZ * 0.37 + 0.5).r * 0.3;
          diffuseColor.a *= smoothstep(0.02, 0.55, across + (rag - 0.5) * 0.7);`,
        );
    };
    mm.customProgramCacheKey = () => `walk-${look}`;
    m = mm;
  }
  physical.set(key, m as THREE.MeshPhysicalMaterial);
  return m;
}

/**
 * Road paint: lines laid over the asphalt, with the asphalt's grain showing
 * through and worn thin in patches where tyres run (alpha), rather than a flat
 * plastic stripe.
 */
const PAINT = { uAsph: { value: swatch(80, 80, 80) as THREE.Texture } };
let paintLoading = false;
export function roadPaint(color: string) {
  const key = `paint-${color}`;
  let m = physical.get(key) as unknown as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  if (!paintLoading) {
    paintLoading = true;
    scannedInto("asphalt", "color", (t) => (PAINT.uAsph.value = t));
  }
  const macro = macroVariationTexture();
  const tile = metres("asphalt", 3);
  const mm = new THREE.MeshStandardMaterial({ color, roughness: 0.62, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mm.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, PAINT);
    shader.uniforms.uMacro = { value: macro };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPaintXZ;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvPaintXZ = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uAsph, uMacro;\nvarying vec2 vPaintXZ;")
      .replace(
        "#include <alphamap_fragment>",
        `#include <alphamap_fragment>
        float grain = dot(texture2D(uAsph, vPaintXZ / ${tile.toFixed(2)}).rgb, vec3(0.333)) / 0.1;
        diffuseColor.rgb *= mix(1.0, clamp(grain, 0.55, 1.3), 0.55);
        float wear = texture2D(uMacro, vPaintXZ * 0.21).r * 0.55 + texture2D(uMacro, vPaintXZ * 1.3 + 0.4).r * 0.45;
        diffuseColor.a *= smoothstep(0.22, 0.46, wear + (grain - 1.0) * 0.18) * 0.93;`,
      );
  };
  mm.customProgramCacheKey = () => "road-paint";
  m = mm;
  physical.set(key, m as unknown as THREE.MeshPhysicalMaterial);
  return m;
}

/** Concrete on walls, curbs and foundations, using the mesh's own (metric) UVs. */
export function concreteSurface() {
  let m = physical.get("concrete-uv") as unknown as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    const maps = concreteMaps();
    m = new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.roughnessMap, color: "#e4e1da", normalScale: new THREE.Vector2(0.5, 0.5) });
    // Weathered poured concrete (scanned), one tile per 3 m of the mesh's metric UVs.
    const k = 1 / metres("concrete-worn", 3);
    scanned(m, "concrete-worn", "#c9c6bf", (tex) => tex.repeat.set(k, k));
    physical.set("concrete-uv", m as unknown as THREE.MeshPhysicalMaterial);
  }
  return m;
}

/** Bark for trunks (mesh UVs). */
export function bark() {
  let m = physical.get("bark") as unknown as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    const maps = barkMaps();
    for (const t of [maps.map, maps.normalMap, maps.roughnessMap]) t.repeat.set(2, 3);
    m = new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.roughnessMap, color: "#d9cbbb" });
    // Scanned bark (Poly Haven "Bark Brown 02") replaces the painted one when it arrives: two wraps round, three up the trunk.
    const mm = m;
    scanned(mm, "bark-broadleaf", undefined, (tex) => tex.repeat.set(2, 3));
    mm.color.set("#ffffff");
    physical.set("bark", m as unknown as THREE.MeshPhysicalMaterial);
  }
  return m;
}

/** Sawn lumber for frames and planks. */
export function lumber() {
  let m = physical.get("lumber") as unknown as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    const maps = lumberMaps();
    m = new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.roughnessMap, color: "#f1e2c8" });
    physical.set("lumber", m as unknown as THREE.MeshPhysicalMaterial);
  }
  return m;
}

const siteMats = new Map<string, THREE.Material>();

/**
 * Materials for Home Studio's construction-stage houses in the game: lap
 * siding and shingle textures (the houses use metric UVs, so 1 texture tile =
 * 1 m), reflective windows, textured dirt, concrete and lumber.
 */
export function siteHomeMaterial(surface: string, color?: string): THREE.Material {
  const key = `${surface}|${color ?? ""}`;
  let m = siteMats.get(key);
  if (m) return m;
  const textured = (maps: PbrMaps, tint: string, rough = 1, side: THREE.Side = THREE.FrontSide) =>
    new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.roughnessMap, roughness: rough, color: tint, side });
  switch (surface) {
    case "body":
      m = textured(sidingMaps(), color ?? "#d8d2c6", 1);
      break;
    case "roof":
      m = textured(shingleMaps(), color ?? "#3b3d41", 1, THREE.DoubleSide);
      break;
    case "window":
      m = new THREE.MeshPhysicalMaterial({ color: "#1e2a33", roughness: 0.05, metalness: 0.2, clearcoat: 1, envMapIntensity: 4.8 });
      break;
    case "trim":
      m = new THREE.MeshStandardMaterial({ color: "#f3f1ec", roughness: 0.55, side: THREE.DoubleSide });
      break;
    case "garage":
      m = new THREE.MeshStandardMaterial({ color: "#ecebe6", roughness: 0.5, metalness: 0.1 });
      break;
    case "door":
      m = new THREE.MeshStandardMaterial({ color: "#2f2620", roughness: 0.45 });
      break;
    case "dirt":
      m = groundDirt();
      break;
    case "pit":
      m = new THREE.MeshStandardMaterial({ color: "#3f3124", roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      break;
    case "concrete":
    case "foundation":
      m = concreteSurface();
      break;
    case "lumber":
      m = lumber();
      break;
    case "sheathing":
      m = textured(osbMaps(), "#ffffff", 1);
      break;
    case "wrap":
      m = new THREE.MeshStandardMaterial({ color: "#eef1f2", roughness: 0.55, side: THREE.DoubleSide });
      break;
    default:
      m = new THREE.MeshStandardMaterial({ color: color ?? "#a3a09a", roughness: 0.9 });
  }
  siteMats.set(key, m);
  return m;
}

/**
 * For double-sided cards (grass blades, leaves): light both faces with the same
 * normal instead of flipping it on the back face, which would turn half the
 * cards black.
 */
export function noBackfaceFlip(fragmentShader: string) {
  const chunk = THREE.ShaderChunk.normal_fragment_begin.replace(/float faceDirection = gl_FrontFacing \? 1\.0 : - 1\.0;/, "float faceDirection = 1.0;");
  return fragmentShader.replace("#include <normal_fragment_begin>", chunk);
}

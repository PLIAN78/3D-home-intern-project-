import { create } from "zustand";

/**
 * Graphics quality. "high" turns on ambient occlusion, dense grass, 4K
 * shadows and full resolution; "low" keeps older laptops smooth. Starts high and
 * drops automatically if the frame rate can't keep up (G toggles it by hand).
 */
export type QualityLevel = "high" | "low";

export const useQuality = create<{ level: QualityLevel; auto: boolean; set: (level: QualityLevel, auto?: boolean) => void; toggle: () => void }>((set) => ({
  level: "high",
  auto: true,
  set: (level, auto = false) => set({ level, auto }),
  toggle: () => set((s) => ({ level: s.level === "high" ? "low" : "high", auto: false })),
}));

/**
 * How far the realistic models reach (v7): LOD switch distances are multiplied
 * by lodScale, at most crowd animated people update each frame, and people
 * beyond hideDistance aren't drawn. "Fast" graphics shorten all three, and if
 * the frame rate still sits under 30 the asset system trims them further (see
 * assets/AssetSystem.tsx), down to the "minimum" step.
 */
export interface AssetTuning { lodScale: number; crowd: number; hideDistance: number; vehicleDistance: number }
export const ASSET_TUNING: Record<QualityLevel | "minimum", AssetTuning> = {
  high: { lodScale: 1, crowd: 36, hideDistance: 95, vehicleDistance: 420 },
  low: { lodScale: 0.65, crowd: 16, hideDistance: 60, vehicleDistance: 260 },
  minimum: { lodScale: 0.4, crowd: 8, hideDistance: 40, vehicleDistance: 160 },
};
export const useAssetTuning = create<{ step: QualityLevel | "minimum"; set: (s: QualityLevel | "minimum") => void }>((set) => ({ step: "high", set: (step) => set({ step }) }));
/** The tuning in force now (read every frame; no React re-render). */
export const assetTuning = (): AssetTuning => ASSET_TUNING[useAssetTuning.getState().step === "minimum" ? "minimum" : useQuality.getState().level];

/** What we can learn about the device before drawing anything. */
export interface DeviceInfo {
  /** The GPU's name, from WEBGL_debug_renderer_info ("" if hidden). */
  gpu: string;
  /** Logical CPU cores (navigator.hardwareConcurrency). */
  cores?: number;
  /** Approximate RAM in GB (navigator.deviceMemory, Chrome only). */
  memory?: number;
  /** A touch screen is the main pointer (phones and tablets). */
  touch?: boolean;
}

/** Software renderers and phone or tablet GPUs, and older integrated graphics. */
const WEAK_GPU = /swiftshader|llvmpipe|software|basic render|mali|adreno|powervr|apple gpu|intel\(r\) (hd|uhd) graphics( [2-6]\d\d)?\b|intel hd/i;

/**
 * The graphics a device starts on when graphics are automatic: "low" (fast)
 * on phones, tablets, software rendering, weak or old graphics chips, or
 * few cores or little memory; "high" otherwise. The frame-rate monitor still
 * steps down from there if it can't keep up.
 */
export function startingQuality(d: DeviceInfo): QualityLevel {
  if (WEAK_GPU.test(d.gpu)) return "low";
  if (d.touch) return "low";
  if (d.cores !== undefined && d.cores <= 4) return "low";
  if (d.memory !== undefined && d.memory <= 4) return "low";
  return "high";
}

/** The device as the browser describes it, with the GPU name read from a WebGL context. */
export function readDevice(gl: WebGLRenderingContext | WebGL2RenderingContext): DeviceInfo {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { deviceMemory?: number }) : undefined;
  return {
    gpu: info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "",
    cores: nav?.hardwareConcurrency || undefined,
    memory: nav?.deviceMemory,
    touch: typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches && !window.matchMedia?.("(pointer: fine)").matches,
  };
}

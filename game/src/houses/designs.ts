import type { MatKey } from "./builder";

/**
 * Caivan's single-family elevations at The Conservancy (Barrhaven, Ottawa),
 * modelled from the front-elevation renderings and floor plans Caivan
 * publishes for each design (caivan.com, 35′/41′/42′/50′ collections), and the
 * Perfect Townhome blocks. Proportions, bay layout, roof forms, porches, trim
 * and cladding follow the renderings; widths are fitted to the game's lots.
 *
 * Every elevation is described with the garage on the right (as rendered);
 * lots with the garage on the left get it mirrored.
 */

/** A cladding: which texture, and (for tinted ones: siding, buff brick, light stone, paint) its colour. */
export interface Clad {
  m: MatKey;
  c?: string;
  /** Board-and-batten: battens every 0.4 m. */
  batten?: boolean;
  /** Fibre-cement panels: reveal joints on this grid (w, h in metres). */
  panel?: [number, number];
}

export interface Win {
  w: number;
  h: number;
  /** Centre, as a fraction of the bay's width. */
  at: number;
  /** Vertical panes (casements / fixed lites). */
  panes?: number;
  /** Height of a transom lite across the top. */
  transom?: number;
  /** Sill height above the storey's floor (default 0.75 upstairs, 0.65 down). */
  sill?: number;
}

export interface UpperBay {
  /** Width in metres; one bay can be "rest" and take what's left. */
  w: number | "rest";
  clad: Clad;
  /** A front-facing gable over this bay (true: clad like the bay; or its own infill). */
  gable?: true | Clad;
  /** Steeper or shallower than the design's gable pitch. */
  gablePitch?: number;
  /** Bay over the garage, flush with the garage front (it steps 1.2 m forward). */
  flush?: boolean;
  /** A glass-railed balcony across the bay's front. */
  balcony?: boolean;
  windows: Win[];
}

export interface Porch {
  /** Extent along the living-side front, as fractions of its width (0 = outer corner). */
  from: number;
  to: number;
  depth: number;
  columns: "square" | "brick" | "none";
  railing?: boolean;
}

export interface SingleDesign {
  id: string;
  /** Design and elevation, as Caivan names them. */
  name: string;
  elevation: string;
  collection: string;
  roof: { type: "hip" | "gable"; pitch: number; color: string };
  gablePitch: number;
  upper: UpperBay[];
  lower: {
    clad: Clad;
    /** The garage's front wall, when it differs. */
    garageClad?: Clad;
    /** A different cladding around the entry (wood-look or brick accent), as fractions of the living front. */
    accent?: { from: number; to: number; clad: Clad };
    windows: Win[];
    door: { at: number; color: string; style: "glass" | "panel" | "slim"; sidelights: 0 | 1 | 2; transom?: boolean };
  };
  porch?: Porch;
  /** Shed roof at the second-floor line: across the whole front, the living side, the porch only, over the garage door, or none. */
  skirt: "full" | "living" | "porch" | "garage" | "none";
  /** Flat canopy (modern) instead of a sloped skirt over the porch. */
  canopy?: string;
  belt?: string;
  trim: { color: string; windows: "full" | "head-sill" | "sill" | "none"; corners?: boolean };
  frame: string;
  fascia: string;
  garage: { style: "flush" | "raised" | "carriage"; color: string; lites: boolean };
  /** Side and rear walls (front cladding wraps 0.6 m round the corners). */
  side: Clad;
}

// Paints and colours read off the renderings (sRGB).
const WHITE_TRIM = "#f0eee8";
const BLACK = "#202225";
const CHARCOAL_ROOF = "#2f3134";

export const SINGLES: SingleDesign[] = [
  {
    id: "chesley-a",
    name: "The Chesley",
    elevation: "A",
    collection: "42′ Collection",
    roof: { type: "hip", pitch: 0.5, color: CHARCOAL_ROOF },
    gablePitch: 0.95,
    upper: [
      { w: "rest", clad: { m: "siding-lap", c: "#353b44" }, windows: [{ w: 0.85, h: 1.45, at: 0.28 }, { w: 1.5, h: 1.5, at: 0.68, panes: 2 }] },
      { w: 7.2, clad: { m: "siding-lap", c: "#c9cbca" }, gable: true, windows: [{ w: 0.85, h: 1.45, at: 0.2 }, { w: 1.6, h: 1.65, at: 0.5, panes: 2, transom: 0.4 }, { w: 0.85, h: 1.45, at: 0.8 }] },
    ],
    lower: {
      clad: { m: "brick-dark" },
      windows: [{ w: 0.85, h: 1.75, at: 0.55 }, { w: 1.6, h: 1.75, at: 0.82, panes: 2 }],
      door: { at: 0.22, color: "#8a2a22", style: "glass", sidelights: 2, transom: true },
    },
    porch: { from: 0, to: 1, depth: 1.5, columns: "square" },
    skirt: "full",
    trim: { color: WHITE_TRIM, windows: "full", corners: true },
    frame: WHITE_TRIM,
    fascia: WHITE_TRIM,
    garage: { style: "raised", color: "#e6e0d2", lites: true },
    side: { m: "siding-lap", c: "#353b44" },
  },
  {
    id: "chesley-c",
    name: "The Chesley",
    elevation: "C",
    collection: "42′ Collection",
    roof: { type: "hip", pitch: 0.5, color: "#393b3f" },
    gablePitch: 1.0,
    upper: [
      { w: "rest", clad: { m: "siding-lap", c: "#4b5058" }, windows: [{ w: 0.9, h: 1.45, at: 0.3 }, { w: 0.9, h: 1.45, at: 0.7 }] },
      { w: 6.6, clad: { m: "siding-vertical", c: "#dedad2", batten: true }, gable: true, windows: [{ w: 0.85, h: 1.45, at: 0.2 }, { w: 1.6, h: 1.6, at: 0.5, panes: 2 }, { w: 0.85, h: 1.45, at: 0.8 }] },
    ],
    lower: {
      clad: { m: "brick-red" },
      windows: [{ w: 1.7, h: 1.75, at: 0.72, panes: 2 }],
      door: { at: 0.25, color: "#7d2722", style: "panel", sidelights: 1 },
    },
    porch: { from: 0, to: 0.55, depth: 1.5, columns: "square" },
    skirt: "full",
    trim: { color: WHITE_TRIM, windows: "full", corners: true },
    frame: BLACK,
    fascia: WHITE_TRIM,
    garage: { style: "raised", color: "#e4ded1", lites: true },
    side: { m: "siding-lap", c: "#4b5058" },
  },
  {
    id: "newbury-a",
    name: "The Newbury",
    elevation: "A",
    collection: "42′ Collection",
    roof: { type: "hip", pitch: 0.5, color: "#34363a" },
    gablePitch: 0.9,
    upper: [
      { w: 5.4, clad: { m: "siding-lap", c: "#7f8a78" }, gable: true, windows: [{ w: 0.7, h: 1.4, at: 0.2 }, { w: 1.45, h: 1.6, at: 0.5, panes: 2, transom: 0.38 }, { w: 0.7, h: 1.4, at: 0.8 }] },
      { w: "rest", clad: { m: "siding-lap", c: "#7f8a78" }, windows: [{ w: 0.7, h: 1.45, at: 0.15 }, { w: 2.1, h: 1.55, at: 0.5, panes: 3 }, { w: 0.7, h: 1.45, at: 0.85 }] },
    ],
    lower: {
      clad: { m: "brick-red" },
      garageClad: { m: "siding-lap", c: "#7f8a78" },
      windows: [{ w: 0.55, h: 1.9, at: 0.22 }, { w: 0.55, h: 1.9, at: 0.78 }],
      door: { at: 0.5, color: BLACK, style: "glass", sidelights: 0, transom: true },
    },
    porch: { from: 0, to: 1, depth: 1.6, columns: "square", railing: true },
    skirt: "full",
    trim: { color: WHITE_TRIM, windows: "head-sill", corners: true },
    frame: BLACK,
    fascia: WHITE_TRIM,
    garage: { style: "carriage", color: "#25282b", lites: false },
    side: { m: "siding-lap", c: "#7f8a78" },
  },
  {
    id: "newbury-b",
    name: "The Newbury",
    elevation: "B",
    collection: "42′ Collection",
    roof: { type: "hip", pitch: 0.55, color: "#2c2e31" },
    gablePitch: 1.05,
    upper: [
      { w: 5.4, clad: { m: "brick-red" }, gable: true, windows: [{ w: 1.6, h: 1.6, at: 0.5, panes: 2 }] },
      { w: "rest", clad: { m: "siding-lap", c: "#2b2e33" }, windows: [{ w: 0.8, h: 1.4, at: 0.5 }] },
      { w: 6.1, clad: { m: "siding-lap", c: "#2b2e33" }, flush: true, balcony: true, windows: [{ w: 0.6, h: 2.0, at: 0.2, sill: 0.1 }, { w: 1.7, h: 2.0, at: 0.52, panes: 2, sill: 0.1 }, { w: 0.6, h: 2.0, at: 0.84, sill: 0.1 }] },
    ],
    lower: {
      clad: { m: "brick-red" },
      windows: [{ w: 0.6, h: 1.85, at: 0.2 }, { w: 0.6, h: 1.85, at: 0.8 }],
      door: { at: 0.5, color: BLACK, style: "glass", sidelights: 0, transom: true },
    },
    porch: { from: 0.05, to: 0.95, depth: 1.5, columns: "brick", railing: true },
    skirt: "porch",
    trim: { color: BLACK, windows: "sill" },
    frame: BLACK,
    fascia: BLACK,
    garage: { style: "flush", color: BLACK, lites: true },
    side: { m: "siding-lap", c: "#2b2e33" },
  },
  {
    id: "paisley-a",
    name: "The Paisley",
    elevation: "A",
    collection: "42′ Collection",
    roof: { type: "hip", pitch: 0.5, color: "#3a3b3d" },
    gablePitch: 0.95,
    upper: [
      { w: 5.0, clad: { m: "siding-lap", c: "#b6aa98" }, gable: true, windows: [{ w: 0.65, h: 1.5, at: 0.22 }, { w: 1.1, h: 1.6, at: 0.5, transom: 0.4 }, { w: 0.65, h: 1.5, at: 0.78 }] },
      { w: "rest", clad: { m: "brick-red" }, windows: [{ w: 0.75, h: 1.45, at: 0.18 }, { w: 0.75, h: 1.45, at: 0.4 }, { w: 0.75, h: 1.45, at: 0.62 }, { w: 0.75, h: 1.45, at: 0.84 }] },
    ],
    lower: {
      clad: { m: "brick-red" },
      windows: [{ w: 0.7, h: 1.8, at: 0.18 }, { w: 0.7, h: 1.8, at: 0.4 }],
      door: { at: 0.75, color: "#7b4a2b", style: "glass", sidelights: 1 },
    },
    porch: { from: 0, to: 1, depth: 1.4, columns: "square" },
    skirt: "full",
    trim: { color: WHITE_TRIM, windows: "head-sill", corners: true },
    frame: WHITE_TRIM,
    fascia: WHITE_TRIM,
    garage: { style: "flush", color: "#6b6d70", lites: true },
    side: { m: "siding-lap", c: "#b6aa98" },
  },
  {
    id: "paisley-c",
    name: "The Paisley",
    elevation: "C",
    collection: "42′ Collection",
    roof: { type: "hip", pitch: 0.6, color: "#35373b" },
    gablePitch: 1.05,
    upper: [
      { w: 5.6, clad: { m: "siding-vertical", c: "#e2dfd7", batten: true }, gable: true, windows: [{ w: 2.2, h: 1.45, at: 0.5, panes: 3 }] },
      { w: "rest", clad: { m: "siding-vertical", c: "#e2dfd7", batten: true }, windows: [{ w: 0.7, h: 1.45, at: 0.5 }] },
      { w: 6.1, clad: { m: "siding-vertical", c: "#e2dfd7", batten: true }, gable: { m: "siding-vertical", c: "#8b8277", batten: true }, flush: true, windows: [{ w: 2.0, h: 1.45, at: 0.5, panes: 3 }] },
    ],
    lower: {
      clad: { m: "stone-light", c: "#cdc9c2" },
      garageClad: { m: "siding-vertical", c: "#e2dfd7", batten: true },
      windows: [{ w: 0.75, h: 1.8, at: 0.16 }, { w: 0.75, h: 1.8, at: 0.4 }],
      door: { at: 0.78, color: BLACK, style: "panel", sidelights: 0 },
    },
    porch: { from: 0, to: 1, depth: 1.3, columns: "none" },
    skirt: "living",
    trim: { color: "#e2dfd7", windows: "full" },
    frame: BLACK,
    fascia: "#e9e6df",
    garage: { style: "raised", color: "#ebe6da", lites: true },
    side: { m: "siding-vertical", c: "#e2dfd7" },
  },
  {
    id: "paisley-d",
    name: "The Paisley",
    elevation: "D",
    collection: "42′ Collection",
    roof: { type: "hip", pitch: 0.38, color: "#2a2c2f" },
    gablePitch: 0.38,
    upper: [
      { w: 4.6, clad: { m: "paint", c: "#4a4d51", panel: [1.25, 1.4] }, windows: [{ w: 2.4, h: 1.5, at: 0.5, panes: 3 }] },
      { w: "rest", clad: { m: "paint", c: "#4a4d51", panel: [1.25, 1.4] }, windows: [{ w: 0.85, h: 1.5, at: 0.5 }] },
      { w: 6.1, clad: { m: "paint", c: "#4a4d51", panel: [1.25, 1.4] }, windows: [{ w: 2.4, h: 1.5, at: 0.5, panes: 3 }] },
    ],
    lower: {
      clad: { m: "stone-dark", c: "#5d5c5a" },
      accent: { from: 0.55, to: 0.9, clad: { m: "paint", c: "#6d4a34", panel: [0.3, 3] } },
      windows: [{ w: 1.7, h: 2.0, at: 0.25, panes: 2 }],
      door: { at: 0.72, color: "#1d1f22", style: "slim", sidelights: 1 },
    },
    porch: { from: 0.55, to: 0.92, depth: 1.2, columns: "none" },
    skirt: "none",
    canopy: "#2a2c2f",
    belt: "#cfcac0",
    trim: { color: "#cfcac0", windows: "none" },
    frame: BLACK,
    fascia: "#2a2c2f",
    garage: { style: "flush", color: "#26282b", lites: true },
    side: { m: "siding-lap", c: "#6b6d70" },
  },
  {
    id: "copperstone-b",
    name: "The Copperstone",
    elevation: "B",
    collection: "50′ Collection",
    roof: { type: "hip", pitch: 0.55, color: "#4b4744" },
    gablePitch: 1.05,
    upper: [
      { w: 4.6, clad: { m: "siding-lap", c: "#9da0a3" }, gable: { m: "siding-vertical", c: "#a3a6a9", batten: true }, windows: [{ w: 2.0, h: 1.5, at: 0.5, panes: 2 }] },
      { w: 2.6, clad: { m: "siding-lap", c: "#9da0a3" }, windows: [{ w: 1.0, h: 1.3, at: 0.5 }] },
      { w: 4.4, clad: { m: "siding-lap", c: "#9da0a3" }, gable: { m: "siding-vertical", c: "#a3a6a9", batten: true }, windows: [{ w: 1.6, h: 1.4, at: 0.5, panes: 2 }] },
      { w: "rest", clad: { m: "siding-lap", c: "#9da0a3" }, windows: [{ w: 0.9, h: 1.3, at: 0.5 }] },
    ],
    lower: {
      clad: { m: "brick-red" },
      windows: [{ w: 1.5, h: 1.8, at: 0.16, panes: 2 }],
      door: { at: 0.6, color: "#26221f", style: "glass", sidelights: 0 },
    },
    porch: { from: 0.4, to: 1, depth: 1.4, columns: "brick" },
    skirt: "full",
    trim: { color: "#3b322d", windows: "head-sill" },
    frame: "#3b322d",
    fascia: "#3b322d",
    garage: { style: "flush", color: "#3a302b", lites: true },
    side: { m: "siding-lap", c: "#9da0a3" },
  },
  {
    id: "copperstone-d",
    name: "The Copperstone",
    elevation: "D",
    collection: "50′ Collection",
    roof: { type: "hip", pitch: 0.36, color: "#4a4643" },
    gablePitch: 0.36,
    upper: [
      { w: 4.6, clad: { m: "paint", c: "#6f7275", panel: [1.2, 1.4] }, windows: [{ w: 2.2, h: 1.6, at: 0.5, panes: 2 }] },
      { w: "rest", clad: { m: "brick-red" }, windows: [{ w: 1.0, h: 1.6, at: 0.5 }] },
      { w: 6.1, clad: { m: "paint", c: "#4e5154", panel: [1.2, 1.4] }, flush: true, balcony: true, windows: [{ w: 1.8, h: 2.1, at: 0.42, panes: 2, sill: 0.1 }, { w: 0.8, h: 1.5, at: 0.86 }] },
    ],
    lower: {
      clad: { m: "brick-buff", c: "#c7c1b5" },
      accent: { from: 0.55, to: 0.78, clad: { m: "brick-red" } },
      windows: [{ w: 1.6, h: 1.8, at: 0.2, panes: 2 }],
      door: { at: 0.5, color: "#2c2b2a", style: "slim", sidelights: 1 },
    },
    porch: { from: 0.36, to: 0.66, depth: 1.2, columns: "none" },
    skirt: "none",
    canopy: "#5a5d60",
    belt: "#a19e99",
    trim: { color: "#cfcac0", windows: "sill" },
    frame: BLACK,
    fascia: "#3f3c3a",
    garage: { style: "flush", color: "#3a3430", lites: true },
    side: { m: "siding-lap", c: "#8f8c86" },
  },
  {
    id: "ironridge-c",
    name: "The Ironridge",
    elevation: "C",
    collection: "50′ Collection",
    roof: { type: "hip", pitch: 0.55, color: "#6c6864" },
    gablePitch: 1.0,
    upper: [
      { w: 2.6, clad: { m: "siding-lap", c: "#5b5149" }, windows: [{ w: 1.0, h: 1.3, at: 0.5 }] },
      { w: 4.6, clad: { m: "siding-vertical", c: "#5b5149", batten: true }, gable: true, windows: [{ w: 2.2, h: 2.0, at: 0.5, panes: 2, transom: 0.45, sill: 0.5 }] },
      { w: 2.0, clad: { m: "siding-lap", c: "#5b5149" }, windows: [] },
      { w: "rest", clad: { m: "siding-vertical", c: "#5b5149", batten: true }, gable: true, windows: [{ w: 0.75, h: 1.3, at: 0.24 }, { w: 0.75, h: 1.3, at: 0.5 }, { w: 0.75, h: 1.3, at: 0.76 }] },
    ],
    lower: {
      clad: { m: "stone-light", c: "#d3cdc2" },
      windows: [{ w: 2.0, h: 1.8, at: 0.58, panes: 2 }],
      door: { at: 0.13, color: "#7a4126", style: "glass", sidelights: 0 },
    },
    porch: { from: 0, to: 0.27, depth: 1.5, columns: "brick" },
    skirt: "full",
    trim: { color: "#d8d3cb", windows: "head-sill" },
    frame: BLACK,
    fascia: "#e2dfd8",
    garage: { style: "flush", color: "#232528", lites: true },
    side: { m: "siding-lap", c: "#5b5149" },
  },
  {
    id: "ironridge-d",
    name: "The Ironridge",
    elevation: "D",
    collection: "50′ Collection",
    roof: { type: "hip", pitch: 0.42, color: "#232427" },
    gablePitch: 0.42,
    upper: [
      { w: 3.8, clad: { m: "siding-lap", c: "#3d4b5e" }, windows: [{ w: 1.2, h: 1.5, at: 0.5 }] },
      { w: 3.6, clad: { m: "brick-red" }, windows: [{ w: 2.0, h: 1.9, at: 0.5, panes: 3 }] },
      { w: "rest", clad: { m: "paint", c: "#e4e2dc", panel: [1.3, 1.45] }, windows: [{ w: 2.2, h: 1.6, at: 0.5, panes: 3 }] },
    ],
    lower: {
      clad: { m: "brick-red" },
      windows: [{ w: 2.0, h: 1.9, at: 0.62, panes: 3 }],
      door: { at: 0.16, color: "#2e3a4a", style: "glass", sidelights: 1 },
    },
    porch: { from: 0, to: 0.32, depth: 1.3, columns: "square" },
    skirt: "none",
    canopy: "#e4e2dc",
    belt: "#e4e2dc",
    trim: { color: "#e4e2dc", windows: "none" },
    frame: BLACK,
    fascia: "#232427",
    garage: { style: "flush", color: BLACK, lites: true },
    side: { m: "siding-lap", c: "#3d4b5e" },
  },
  {
    id: "stonehaven-a",
    name: "The Stonehaven",
    elevation: "A",
    collection: "50′ Collection",
    roof: { type: "hip", pitch: 0.6, color: "#5d5956" },
    gablePitch: 1.0,
    upper: [
      { w: 5.4, clad: { m: "siding-lap", c: "#3c3f43" }, gable: true, windows: [{ w: 1.15, h: 1.6, at: 0.5 }] },
      { w: 2.6, clad: { m: "brick-red" }, windows: [{ w: 0.8, h: 1.0, at: 0.5, sill: 1.0 }] },
      { w: "rest", clad: { m: "siding-lap", c: "#3c3f43" }, gable: true, windows: [{ w: 0.75, h: 1.5, at: 0.2 }, { w: 1.15, h: 1.6, at: 0.5 }, { w: 0.75, h: 1.5, at: 0.8 }] },
    ],
    lower: {
      clad: { m: "brick-red" },
      windows: [{ w: 2.3, h: 1.6, at: 0.28, panes: 4 }],
      door: { at: 0.72, color: "#efede7", style: "glass", sidelights: 2, transom: true },
    },
    porch: { from: 0.58, to: 0.86, depth: 1.0, columns: "none" },
    skirt: "porch",
    belt: WHITE_TRIM,
    trim: { color: WHITE_TRIM, windows: "head-sill" },
    frame: BLACK,
    fascia: WHITE_TRIM,
    garage: { style: "flush", color: BLACK, lites: true },
    side: { m: "siding-lap", c: "#3c3f43" },
  },
];

export interface TownDesign {
  id: string;
  name: string;
  elevation: string;
  roof: string;
  /** Upper siding, alternating unit by unit along the block. */
  uppers: Clad[];
  gable: Clad;
  lower: Clad;
  trim: string;
  frame: string;
  garage: { style: "raised" | "flush"; color: string };
  door: string;
}

/** The Perfect Townhome (freehold), Elevations A and B. */
export const TOWNS: TownDesign[] = [
  {
    id: "perfect-town-a",
    name: "The Perfect Townhome",
    elevation: "A",
    roof: "#34363a",
    uppers: [{ m: "siding-lap", c: "#3b4553" }, { m: "siding-lap", c: "#b7bbbd" }],
    gable: { m: "siding-vertical", c: "#3b4553", batten: true },
    lower: { m: "brick-buff", c: "#8c8a88" },
    trim: WHITE_TRIM,
    frame: WHITE_TRIM,
    garage: { style: "raised", color: "#f1efe9" },
    door: "#5a5f64",
  },
  {
    id: "perfect-town-b",
    name: "The Perfect Townhome",
    elevation: "B",
    roof: "#2d2f32",
    uppers: [{ m: "siding-vertical", c: "#ecebe6", batten: true }, { m: "siding-lap", c: "#9aa594" }],
    gable: { m: "siding-vertical", c: "#ecebe6", batten: true },
    lower: { m: "siding-lap", c: "#ecebe6" },
    trim: WHITE_TRIM,
    frame: BLACK,
    garage: { style: "flush", color: "#26282b" },
    door: "#2a2c2f",
  },
];

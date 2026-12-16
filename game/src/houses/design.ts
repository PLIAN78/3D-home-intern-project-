import { PLAN_36 } from "@/lib/sample/plan36";
import { lotToWorld } from "@/lib/viewer/placement";
import { DEFAULT_SELECTIONS, MATERIAL_SLOTS, optionsForSlot, type MaterialSelections, type MaterialSlotId } from "@/lib/models/materials";
import { modelPlanBounds, polygonArea, SQ_M_TO_SQ_FT, type CladdingZone, type HouseModel, type Wall } from "@/lib/models/house";
import type { Lot } from "@/lib/models/community";
import type { Box } from "../world/map";

/**
 * Build your own home: Home Studio's Plan 36 with the garage on either side,
 * one of four fronts (where the brick, stone and siding go, and how steep the
 * roof is) and Home Studio's own finishes, inside and out. Plan 36 is the one
 * home with full 3D rooms today; a real Caivan plan traced in Home Studio can
 * be added to PLANS the same way.
 *
 * Also: the walls of a finished Plan 36 as boxes for the physics, so you can
 * walk in through the front door (the model home, and your own home).
 */

export type GarageSide = "left" | "right";
export type FrontId = "classic" | "brick" | "farmhouse" | "contemporary";

export interface HomeDesign {
  garage: GarageSide;
  front: FrontId;
  finishes: MaterialSelections;
}

/** Where to register interest in a real Caivan home. */
export const REGISTER_URL = "https://caivan.com/register/";

export const FRONTS: { id: FrontId; name: string; note: string }[] = [
  { id: "classic", name: "Classic", note: "Brick, a stone entry and garage, siding above. A 7/12 hip roof." },
  { id: "brick", name: "All brick", note: "Brick on both storeys with a stone garage front. A taller 8/12 roof." },
  { id: "farmhouse", name: "Farmhouse", note: "Siding all round with a stone entry. A steep 10/12 roof." },
  { id: "contemporary", name: "Contemporary", note: "A stone front below, smooth siding above. A low 4/12 roof." },
];

/** Plan 36's walls by side: the street front of each storey, and the rest. */
const FRONT_WALLS = new Set(["G-E3", "G-E4", "G-E5", "S-E3"]);
const ENTRY_WALLS = new Set(["G-E3", "G-E4"]);

function cladFor(front: FrontId, wall: Wall, floor: string): CladdingZone | undefined {
  if (!wall.exterior || wall.cladding === "foundation") return wall.cladding;
  const isFront = FRONT_WALLS.has(wall.id);
  const upper = floor === "second";
  switch (front) {
    case "classic":
      return wall.cladding;
    case "brick":
      return wall.id === "G-E5" ? "stone" : "brick";
    case "farmhouse":
      return ENTRY_WALLS.has(wall.id) ? "stone" : "siding";
    case "contemporary":
      return isFront && !upper ? "stone" : "siding";
  }
}

const PITCH: Record<FrontId, number> = { classic: 7 / 12, brick: 8 / 12, farmhouse: 10 / 12, contemporary: 4 / 12 };

const models = new Map<FrontId, HouseModel>();

/** Plan 36 with this front: the cladding of every wall above grade, and the main roof's pitch. */
export function designModel(front: FrontId): HouseModel {
  const hit = models.get(front);
  if (hit) return hit;
  const model: HouseModel = {
    ...PLAN_36,
    id: `plan-36-${front}`,
    floors: PLAN_36.floors.map((f) => ({ ...f, walls: f.walls.map((w) => ({ ...w, cladding: cladFor(front, w, f.id) })) })),
    exterior: { ...PLAN_36.exterior, roofs: PLAN_36.exterior.roofs.map((r) => (r.id === "roof-main" ? { ...r, pitch: PITCH[front] } : r)) },
  };
  models.set(front, model);
  return model;
}

const ZONE_SLOT: Partial<Record<CladdingZone, MaterialSlotId>> = { brick: "exteriorBrick", stone: "exteriorStone", siding: "exteriorSiding" };

/** The finishes that show on a front: its cladding, then roof, trim, doors and the inside. */
export function slotsFor(front: FrontId): MaterialSlotId[] {
  const used = new Set<MaterialSlotId>();
  for (const f of designModel(front).floors) for (const w of f.walls) if (w.exterior && w.cladding && ZONE_SLOT[w.cladding]) used.add(ZONE_SLOT[w.cladding]!);
  return MATERIAL_SLOTS.map((s) => s.id).filter((id) => !id.startsWith("exterior") || used.has(id));
}

/** Home Studio names a few paint colours after real paint lines; the game uses plain names. */
const PLAIN_NAMES: Record<string, string> = {
  "paint-chantilly": "Soft White",
  "paint-greige": "Warm Greige",
  "paint-sage": "Sage Green",
  "paint-hale": "Deep Navy",
};

/** The choices for one finish, with the names shown in the game. */
export function finishOptions(slot: MaterialSlotId) {
  return optionsForSlot(slot).map((o) => ({ ...o, name: PLAIN_NAMES[o.id] ?? o.name }));
}

export const DEFAULT_DESIGN: HomeDesign = { garage: "left", front: "classic", finishes: { ...DEFAULT_SELECTIONS } };

/** The model home on Maple Run, as Caivan's designers dressed it. */
export const MODEL_HOME_DESIGN: HomeDesign = {
  garage: "left",
  front: "classic",
  finishes: { ...DEFAULT_SELECTIONS, exteriorBrick: "grey-brick-01", exteriorStone: "limestone-white", exteriorSiding: "lap-slate", roof: "black-shingle", trim: "trim-black", garageDoor: "modern-black", frontDoor: "front-oak", flooring: "oak-light", wallPaint: "paint-greige", kitchenCabinets: "navy-shaker", countertops: "quartz-white" },
};

/** A saved design made safe: unknown fronts, sides or finishes fall back to the defaults. */
export function validDesign(d: Partial<HomeDesign> | null | undefined): HomeDesign {
  const finishes = { ...DEFAULT_SELECTIONS };
  for (const s of MATERIAL_SLOTS) {
    const v = d?.finishes?.[s.id];
    if (v && optionsForSlot(s.id).some((o) => o.id === v)) finishes[s.id] = v;
  }
  return {
    garage: d?.garage === "right" ? "right" : "left",
    front: FRONTS.some((f) => f.id === d?.front) ? (d!.front as FrontId) : "classic",
    finishes,
  };
}

/** Plan 36 in numbers: bedrooms, bathrooms (a powder room counts half) and finished area above grade. */
export function planFacts(model: HouseModel = PLAN_36) {
  let beds = 0, baths = 0, area = 0;
  for (const f of model.floors) {
    if (f.belowGrade) continue;
    for (const r of f.rooms) {
      if (/bedroom/i.test(r.name)) beds++;
      if (/bathroom|ensuite/i.test(r.name)) baths++;
      if (/powder/i.test(r.name)) baths += 0.5;
      if (r.finish !== "garage") area += polygonArea(r.polygon);
    }
  }
  return { beds, baths, sqft: Math.round((area * SQ_M_TO_SQ_FT) / 10) * 10 };
}

// ── Walking in ─────────────────────────────────────────────────────────

const ground = PLAN_36.floors.find((f) => f.id === "ground")!;
const second = PLAN_36.floors.find((f) => f.id === "second")!;
const bounds = modelPlanBounds(PLAN_36);
const CENTRE_X = (bounds.minX + bounds.maxX) / 2;
const FRONT_Y = bounds.maxY;
/** The ground floor's finished floor and ceiling (m above grade). */
const FLOOR_Y = ground.elevation;
const CEILING_Y = ground.elevation + ground.ceilingHeight;
const ROOF_TOP = second.elevation + second.ceilingHeight + 3.5;

/** Plan point → lot-local point, as Home Studio places a house on its lot (viewer/placement) and mirrors it for a right-hand garage. */
function planToLot(lot: Lot, garage: GarageSide, x: number, y: number): [number, number] {
  const offZ = lot.depth / 2 - lot.frontSetback - FRONT_Y;
  const lx = x - CENTRE_X;
  return [garage === "right" ? -lx : lx, y + offZ];
}

/** A plan rectangle (x0..x1 by y0..y1) on the lot, as a world box. */
function planBox(lot: Lot, garage: GarageSide, x0: number, y0: number, x1: number, y1: number, y: number, h: number): Box {
  const [ax, az] = planToLot(lot, garage, x0, y0);
  const [bx, bz] = planToLot(lot, garage, x1, y1);
  const a = lotToWorld(lot, [ax, 0, az]);
  const b = lotToWorld(lot, [bx, 0, bz]);
  return { x0: Math.min(a[0], b[0]), z0: Math.min(a[2], b[2]), x1: Math.max(a[0], b[0]), z1: Math.max(a[2], b[2]), y, h, kind: "landmark", id: "home" };
}

/** The main body and the garage, in plan metres. */
const FOOTPRINT: [number, number, number, number][] = [
  [bounds.minX, bounds.minY, bounds.maxX, 11],
  [0, 11, 6.1, bounds.maxY],
];

/**
 * A finished Plan 36 you can walk into: the ground floor's walls with their
 * doorways open (front door, patio door, the open garage, and the rooms'
 * doors), the floor a step up, and the storey above as a solid ceiling that
 * keeps the camera inside.
 */
export function walkInBoxes(lot: Lot, garage: GarageSide): Box[] {
  const boxes: Box[] = [];
  // The floor runs out under the walls, and the porch slab and its post stand in front of the door.
  const e = 0.15;
  for (const r of FOOTPRINT) boxes.push(planBox(lot, garage, r[0] - e, r[1] - e, r[2] + e, r[3] + e, 0, FLOOR_Y));
  for (const f of ground.fixtures ?? []) {
    if (f.kind === "porch") boxes.push(planBox(lot, garage, f.x, f.y - e, f.x + f.width, f.y + f.depth, 0, FLOOR_Y));
    if (f.kind === "column") boxes.push(planBox(lot, garage, f.x - f.width / 2, f.y - f.depth / 2, f.x + f.width / 2, f.y + f.depth / 2, 0, CEILING_Y));
  }
  for (const r of FOOTPRINT) boxes.push(planBox(lot, garage, r[0], r[1], r[2], r[3], CEILING_Y, ROOF_TOP - CEILING_Y));
  for (const w of ground.walls) {
    const len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
    const ux = (w.end.x - w.start.x) / len, uy = (w.end.y - w.start.y) / len;
    const top = w.exterior ? CEILING_Y + 0.3 : CEILING_Y;
    // Solid runs between the doorways, and a lintel over each doorway.
    const gaps = ground.doors.filter((d) => d.wallId === w.id).map((d) => [d.position - d.width / 2, d.position + d.width / 2, d.height] as const).sort((a, b) => a[0] - b[0]);
    const runs: [number, number][] = [];
    let at = 0;
    for (const [g0, g1] of gaps) {
      if (g0 > at) runs.push([at, g0]);
      at = Math.max(at, g1);
    }
    if (at < len) runs.push([at, len]);
    const t = w.thickness / 2;
    const seg = (s0: number, s1: number, y: number, h: number) => {
      const p0 = { x: w.start.x + ux * s0, y: w.start.y + uy * s0 };
      const p1 = { x: w.start.x + ux * s1, y: w.start.y + uy * s1 };
      // Walls run along x or y in Plan 36: widen across the wall by half its thickness.
      const along = Math.abs(ux) > Math.abs(uy);
      boxes.push(planBox(lot, garage, Math.min(p0.x, p1.x) - (along ? 0 : t), Math.min(p0.y, p1.y) - (along ? t : 0), Math.max(p0.x, p1.x) + (along ? 0 : t), Math.max(p0.y, p1.y) + (along ? t : 0), y, h));
    };
    for (const [s0, s1] of runs) seg(s0, s1, 0, top);
    for (const [g0, g1, h] of gaps) seg(g0, g1, FLOOR_Y + h, top - FLOOR_Y - h);
  }
  return boxes;
}

/** Where to stand just outside the front door, facing in (world x, z and heading). */
export function frontDoorSpot(lot: Lot, garage: GarageSide): { at: [number, number]; inside: [number, number] } {
  const door = ground.doors.find((d) => d.kind === "front")!;
  const w = ground.walls.find((x) => x.id === door.wallId)!;
  const len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  const px = w.start.x + ((w.end.x - w.start.x) / len) * door.position;
  const py = w.start.y + ((w.end.y - w.start.y) / len) * door.position;
  const [ox, oz] = planToLot(lot, garage, px, py + 1.4);
  const [ix, iz] = planToLot(lot, garage, px, py - 1.6);
  const o = lotToWorld(lot, [ox, 0, oz]);
  const i = lotToWorld(lot, [ix, 0, iz]);
  return { at: [o[0], o[2]], inside: [i[0], i[2]] };
}

/** Is a world point inside a walk-in home's footprint on this lot? */
export function insideHome(lot: Lot, garage: GarageSide, x: number, z: number) {
  return FOOTPRINT.some((r) => {
    const b = planBox(lot, garage, r[0], r[1], r[2], r[3], 0, 1);
    return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
  });
}

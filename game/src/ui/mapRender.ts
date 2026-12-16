import { NORTH_BEACH,riverZ,riverWidth,ISLANDS,ISLAND_WALKS,NORTH_ROADS,RAIL_PATH,STATION_ACCESS,STATION_PATH_WIDTH,STATION_PLATFORM,PORTS,BRIDGES } from "../world/v6";
import { useSettings } from "../core/settings";
import { MEADOW_PAVING, MEADOW_STREET_NAMES, HERON_FIELDS_X, MEADOW_X, MEADOW_Z } from "../world/meadows";
import { CAMPUS_BUILDINGS, CAMPUS_WALKWAYS, COLUMBIA_Z, CREEK_WIDTH, LAUREL_CREEK, PLAZA_POLYGON, PONDS, RING_POINTS } from "../world/campus";
import { CITY_STREET_NAMES } from "../world/owawaCity";
import { BEACH, SHORES } from "../world/shoreline";
import { bayDistance } from "../world/bay";
import { isPaved } from "../world/paving";
import { CAMP_HOST, CAMP_TRAIL, CAMPGROUND, CREEKS, CREEK_WIDTH as WILD_CREEK_WIDTH, MOUNTAIN } from "../world/wilds";

/** Only four campus buildings are named on the map (all of them was too crowded): the ones you visit. */
const CAMPUS_NAMED: Record<string, string> = { principal: "Northgate Hall", cafeteria: "Student Centre", porter: "Library", engineering: "Engineering" };
const CAMPUS_LABELS = CAMPUS_BUILDINGS.filter((b) => CAMPUS_NAMED[b.id]).map((b) => ({ text: CAMPUS_NAMED[b.id], at: [b.at[0], b.at[1]] as V2 }));
const RING_WEST = RING_POINTS.reduce((a, p) => (p[0] < a[0] ? p : a));
const RING_SOUTH = RING_POINTS.reduce((a, p) => (p[1] > a[1] ? p : a));
import { runtime } from "../core/runtime";
import { host, TREES } from "../core/simHost";
import type { Owned } from "../story/economy";
import { currentStep, GEAR_GARAGE, stepTarget, type Progress } from "../story/missions";
import { DEPOT, ELEPHANT_SEARCH, ROSA, type Delivery, type ElephantQuest } from "../story/sidequests";
import { PLACE_IDS, PLACES } from "../story/places";
import { OFFICE } from "../world/office";
import { CAIVAN_RIDGE, collisionBoxes, LANDMARKS, PAVED, PEN, STREETS, type V2 } from "../world/map";
import { COTTAGE, COUNTRY_ROADS, FLAT_HALF, LAKE, LAKE_Y, lakeRadius, OWAWA, PLAY_HALF, terrainHeight } from "../world/terrain";
import { CITY_HALL, CITY_PAVING, CITY_STREETS, OWAWA_ROADS, SHAWARMA, SQUARE } from "../world/owawa";
import { ELIAS, TACKLE_SEARCH } from "../world/lake";
import { activeQuests, TRAN } from "../story/quests";
import { gigById } from "../story/gigs";
import { LOCALS } from "../story/locals";
import { useV6 } from "../story/v6Store";
import type { CoopStep, EliasStep, GameState } from "../story/store";

/**
 * The map, drawn like a printed town map: a base layer painted once (terrain
 * shading, woods, roads, buildings) and live markers on top. Shared by the
 * minimap and the full-screen map.
 */

export const PALETTE = {
  land: "#efece4",
  hillLow: [229, 233, 216],
  hillHigh: [199, 206, 182],
  woods: "#bcd6a9",
  water: "#a4cfe8",
  road: "#ffffff",
  roadCase: "#dad4c7",
  country: "#fdf5df",
  building: "#e3ded3",
  buildingEdge: "#d2cbbd",
  construction: "#f2deb3",
  landmark: "#d8d0c1",
  parking: "#e8e5dd",
  field: "#d5e7c4",
  track: "#e5b8a0",
  pen: "#b48d64",
  rail: "#79b8cc",
  you: "#e0a43a",
  youEdge: "#1b1d21",
  objective: "#e0a43a",
  side: "#2f8f88",
  shop: "#4a4f58",
  pin: "#e5484d",
  vehicle: "#2a2e35",
  goat: "#ffffff",
  label: "#3c3a35",
};

const STANDARD_MARKERS = { you: PALETTE.you, objective: PALETTE.objective, side: PALETTE.side, pin: PALETTE.pin };
/** Okabe–Ito orange, blue and reddish purple: distinct for every common kind of colour blindness. */
const SAFE_MARKERS = { you: "#e69f00", objective: "#e69f00", side: "#0072b2", pin: "#cc79a7" };

/** Switch the live map markers (you, the objective, side jobs, your pin) to colour-blind-safe colours, or back. */
export function setSafeMarkerColours(on: boolean) {
  Object.assign(PALETTE, on ? SAFE_MARKERS : STANDARD_MARKERS);
}
// Follow the setting (Settings → Accessibility).
setSafeMarkerColours(useSettings.getState().safeColours);
useSettings.subscribe((s) => setSafeMarkerColours(s.safeColours));

const WATER_RGB = [164, 207, 232];
/** The paved north shore on the map. */
const PAVED_RGB = [228, 226, 219];

/** Base map resolution: pixels per metre. */
const PPM = 1;
const SIZE = PLAY_HALF * 2 * PPM;

let base: HTMLCanvasElement | null = null;
let baseStages: Record<string, string> | null = null;

const wx = (x: number) => (x + PLAY_HALF) * PPM;

function hillshade(ctx: CanvasRenderingContext2D) {
  // Coarse height grid (8 m), shaded from the north-west, scaled up smoothly.
  const n = 250;
  const step = (PLAY_HALF * 2) / n;
  const img = new ImageData(n, n);
  const h = (i: number, j: number) => terrainHeight(-PLAY_HALF + (i + 0.5) * step, -PLAY_HALF + (j + 0.5) * step);
  const heights = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) heights[j * n + i] = h(i, j);
  const H = (i: number, j: number) => heights[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const dx = (H(i + 1, j) - H(i - 1, j)) / (2 * step);
      const dz = (H(i, j + 1) - H(i, j - 1)) / (2 * step);
      // Light from the north-west, a little above the horizon.
      const shade = Math.max(0.8, Math.min(1.07, 0.95 - (dx * -0.7 + dz * -0.7) * 1.1));
      const e = Math.min(1, H(i, j) / 90);
      const k = (j * n + i) * 4;
      // Heron Lake: below the waterline inside the basin.
      const x = -PLAY_HALF + (i + 0.5) * step;
      const z = -PLAY_HALF + (j + 0.5) * step;
      const paved = isPaved(x, z, H(i, j));
      if (H(i, j) < LAKE_Y && (lakeRadius(x, z) < 1.1 || bayDistance(x, z) > -4)) {
        img.data[k] = WATER_RGB[0];
        img.data[k + 1] = WATER_RGB[1];
        img.data[k + 2] = WATER_RGB[2];
      } else if (paved) {
        // The paved north shore.
        for (let c = 0; c < 3; c++) img.data[k + c] = PAVED_RGB[c] * Math.min(1.05, shade);
      } else for (let c = 0; c < 3; c++) img.data[k + c] = (PALETTE.hillLow[c] + (PALETTE.hillHigh[c] - PALETTE.hillLow[c]) * e) * shade;
      img.data[k + 3] = 255;
    }
  const tmp = document.createElement("canvas");
  tmp.width = tmp.height = n;
  tmp.getContext("2d")!.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(tmp, 0, 0, SIZE, SIZE);
}

function strokePath(ctx: CanvasRenderingContext2D, pts: V2[], width: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width * PPM;
  ctx.beginPath();
  pts.forEach(([x, z], i) => (i ? ctx.lineTo(wx(x), wx(z)) : ctx.moveTo(wx(x), wx(z))));
  ctx.stroke();
}

function paintBase(stages: Record<string, string>) {
  const c = base ?? document.createElement("canvas");
  c.width = c.height = SIZE;
  const ctx = c.getContext("2d")!;
  hillshade(ctx);

  // River, new island communities and express rail share the world contract.
  for(let x=-1000;x<1000;x+=4){ctx.fillStyle=PALETTE.water;ctx.fillRect(wx(x),wx(riverZ(x)-riverWidth(x)/2),4*PPM,riverWidth(x)*PPM);}
  for(const island of ISLANDS){ctx.fillStyle=PALETTE.field;ctx.beginPath();ctx.ellipse(wx(island.at[0]),wx(island.at[1]),island.rx*PPM,island.rz*PPM,0,0,Math.PI*2);ctx.fill();}
  for(const w of ISLAND_WALKS)strokePath(ctx,w.points,w.width+.6,"#d5cdb9");
  // Woods: the canopies painted solid on a layer of their own, so neighbouring trees merge into one calm green;
  // street trees in town stay small.
  const canopy = document.createElement("canvas");
  canopy.width = canopy.height = SIZE;
  const cc = canopy.getContext("2d")!;
  cc.fillStyle = PALETTE.woods;
  for (const t of TREES) {
    const [x, z] = t.position;
    const town = Math.abs(x) < FLAT_HALF && Math.abs(z) < FLAT_HALF;
    cc.beginPath();
    cc.arc(wx(x), wx(z), (town ? 2 + t.scale : 4.5 + t.scale * 2.2) * PPM, 0, Math.PI * 2);
    cc.fill();
  }
  ctx.globalAlpha = 0.9;
  ctx.drawImage(canopy, 0, 0);
  ctx.globalAlpha = 1;

  // Park pond, parking lots, the school field and its track.
  const [px, pz] = LANDMARKS.park.position;
  ctx.fillStyle = PALETTE.water;
  ctx.beginPath();
  ctx.arc(wx(px + 10), wx(pz + 5), 11 * PPM, 0, Math.PI * 2);
  ctx.fill();
  for (const p of PAVED) {
    ctx.fillStyle = p.kind === "parking" ? PALETTE.parking : PALETTE.field;
    ctx.fillRect(wx(p.x0), wx(p.z0), (p.x1 - p.x0) * PPM, (p.z1 - p.z0) * PPM);
    if (p.kind === "field") {
      const cx = (p.x0 + p.x1) / 2;
      const cz = (p.z0 + p.z1) / 2;
      ctx.strokeStyle = PALETTE.track;
      ctx.lineWidth = 4.6 * PPM;
      ctx.beginPath();
      ctx.arc(wx(cx + 17), wx(cz), 14.7 * PPM, -Math.PI / 2, Math.PI / 2);
      ctx.arc(wx(cx - 17), wx(cz), 14.7 * PPM, Math.PI / 2, (3 * Math.PI) / 2);
      ctx.closePath();
      ctx.stroke();
    }
  }
  const [fx, fz] = LANDMARKS.factory.position;
  ctx.fillStyle = PALETTE.parking;
  ctx.fillRect(wx(fx - 32), wx(fz + 20), 64 * PPM, 22 * PPM);

  // Downtown Owawa: paved blocks and the square's lawn.
  ctx.fillStyle = PALETTE.parking;
  ctx.fillRect(wx(CITY_PAVING.x0), wx(CITY_PAVING.z0), (CITY_PAVING.x1 - CITY_PAVING.x0) * PPM, (CITY_PAVING.z1 - CITY_PAVING.z0) * PPM);
  ctx.fillStyle = PALETTE.field;
  ctx.fillRect(wx(SQUARE.x0), wx(SQUARE.z0), (SQUARE.x1 - SQUARE.x0) * PPM, (SQUARE.z1 - SQUARE.z0) * PPM);

  // North Meadows parking and forecourts.
  ctx.fillStyle = PALETTE.parking;
  for (const p of MEADOW_PAVING) ctx.fillRect(wx(p.x0), wx(p.z0), (p.x1 - p.x0) * PPM, (p.z1 - p.z0) * PPM);

  // Bridges: the deck and parapets as a dark band over the water; the road is painted on top.
  ctx.fillStyle = PALETTE.buildingEdge;
  for (const b of BRIDGES) ctx.fillRect(wx(b.x - b.width / 2 - 0.6), wx(b.z - b.length / 2), (b.width + 1.2) * PPM, b.length * PPM);

  // Roads: casing, then surface. Country roads (and the bridge roads) get a cream fill.
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // Meadows Beach: sand along the river's south bank.
  // (and Riverside Beach on the north bank)
  for (const [prefix, beach] of [["river-south", BEACH], ["river-north", NORTH_BEACH]] as const)
    for (const s of SHORES.filter((s) => s.id.startsWith(prefix))) {
      const pts = s.points.map((p, i) => [p, s.normals[i]] as const).filter(([p]) => p[0] > beach.x0 && p[0] < beach.x1);
      if (pts.length < 2) continue;
      ctx.fillStyle = "#e4d6ad";
      ctx.beginPath();
      pts.forEach(([p], i) => (i ? ctx.lineTo(wx(p[0]), wx(p[1])) : ctx.moveTo(wx(p[0]), wx(p[1]))));
      [...pts].reverse().forEach(([p, n]) => ctx.lineTo(wx(p[0] + n[0] * beach.depth), wx(p[1] + n[1] * beach.depth)));
      ctx.closePath();
      ctx.fill();
    }
  // The south-west woods: creeks off Mount Tamarack, the camp trail and Pine Hollow's clearing.
  for (const c of CREEKS) strokePath(ctx, c, WILD_CREEK_WIDTH + 1, PALETTE.water);
  strokePath(ctx, CAMP_TRAIL, 3, "#cdb994");
  ctx.fillStyle = "#cdb994";
  ctx.beginPath();
  ctx.arc(wx(CAMPGROUND.at[0]), wx(CAMPGROUND.at[1]), 10 * PPM, 0, Math.PI * 2);
  ctx.fill();
  // Campus lawns and Laurel Creek.
  // The campus plaza and the ponds on Laurel Creek.
  for (const [poly, colour] of [[PLAZA_POLYGON, "#ddd6c4"], ...PONDS.map((p) => [p, PALETTE.water])] as [V2[], string][]) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    poly.forEach(([x, z], i) => (i ? ctx.lineTo(wx(x), wx(z)) : ctx.moveTo(wx(x), wx(z))));
    ctx.closePath();
    ctx.fill();
  }
  strokePath(ctx, LAUREL_CREEK, CREEK_WIDTH, PALETTE.water);
  // Station forecourts and their footpaths (under the road edges they meet).
  for (const a of STATION_ACCESS) {
    ctx.fillStyle = "#d9d2bf";
    ctx.fillRect(wx(a.forecourt.x0), wx(a.forecourt.z0), (a.forecourt.x1 - a.forecourt.x0) * PPM, (a.forecourt.z1 - a.forecourt.z0) * PPM);
    for (const p of [a.path, ...a.extra]) strokePath(ctx, p, STATION_PATH_WIDTH + 0.6, "#d5cdb9");
  }
  const streets = [...CAIVAN_RIDGE.roads, ...OWAWA_ROADS, ...NORTH_ROADS];
  for (const r of streets) strokePath(ctx, [r.from as V2, r.to as V2], r.width + 1.8, PALETTE.roadCase);
  for (const r of COUNTRY_ROADS) strokePath(ctx, r.points, r.width + 1.8, PALETTE.roadCase);
  for (const r of streets) strokePath(ctx, [r.from as V2, r.to as V2], r.width, PALETTE.road);
  for (const r of COUNTRY_ROADS) strokePath(ctx, r.points, r.width, PALETTE.country);

  // Buildings: homes, frames under construction, landmarks.
  for (const b of collisionBoxes(stages as never)) {
    // Walk-in homes are walls and a ceiling to the physics: draw their floor, which is the footprint.
    if (b.id === "home" && (b.y || b.h > 0.5)) continue;
    if (b.id === "parked" || b.id === "sign" || b.id === "rock" || b.id === "porch" || b.id === "office" || b.id === "river-bridge" || b.id === "bridge-rail" || b.id?.startsWith("station-") || b.id === "rail-post" || b.id === "mall-counter" || b.id === "mall-shelf") continue;
    ctx.fillStyle = b.kind === "frame" ? PALETTE.construction : b.kind === "landmark" || b.kind === "post" ? PALETTE.landmark : PALETTE.building;
    ctx.strokeStyle = PALETTE.buildingEdge;
    ctx.lineWidth = 0.5 * PPM;
    if (b.rot) {
      // Turned boxes (the campus): drawn about their centre.
      ctx.save();
      ctx.translate(wx((b.x0 + b.x1) / 2), wx((b.z0 + b.z1) / 2));
      ctx.rotate(b.rot);
      ctx.fillRect(((b.x0 - b.x1) / 2) * PPM, ((b.z0 - b.z1) / 2) * PPM, (b.x1 - b.x0) * PPM, (b.z1 - b.z0) * PPM);
      ctx.strokeRect(((b.x0 - b.x1) / 2) * PPM, ((b.z0 - b.z1) / 2) * PPM, (b.x1 - b.x0) * PPM, (b.z1 - b.z0) * PPM);
      ctx.restore();
      continue;
    }
    ctx.fillRect(wx(b.x0), wx(b.z0), (b.x1 - b.x0) * PPM, (b.z1 - b.z0) * PPM);
    ctx.strokeRect(wx(b.x0), wx(b.z0), (b.x1 - b.x0) * PPM, (b.z1 - b.z0) * PPM);
  }
  // The office is drawn by its footprint (its physics is walls and furniture).
  ctx.fillStyle = PALETTE.landmark;
  ctx.fillRect(wx(OFFICE.centre[0] - OFFICE.w / 2), wx(OFFICE.centre[1] - OFFICE.d / 2), OFFICE.w * PPM, OFFICE.d * PPM);
  ctx.strokeRect(wx(OFFICE.centre[0] - OFFICE.w / 2), wx(OFFICE.centre[1] - OFFICE.d / 2), OFFICE.w * PPM, OFFICE.d * PPM);
  // Dig sites (excavation and foundation stages have no building yet).
  ctx.fillStyle = PALETTE.construction;
  for (const lot of CAIVAN_RIDGE.lots) {
    const st = stages[lot.id];
    if (st !== "excavation" && st !== "foundation" && st !== "permits") continue;
    const [x, , z] = lot.position;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(wx(x - lot.width / 2 + 2), wx(z - lot.depth / 2 + 4), (lot.width - 4) * PPM, (lot.depth - 8) * PPM);
    ctx.globalAlpha = 1;
  }
  // The water tower, the goat pen, the cottage's shelter.
  const [tx, tz] = LANDMARKS.tower.position;
  ctx.fillStyle = PALETTE.landmark;
  ctx.beginPath();
  ctx.arc(wx(tx), wx(tz), 7 * PPM, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.pen;
  ctx.lineWidth = 1 * PPM;
  ctx.strokeRect(wx(PEN.centre[0] - PEN.half), wx(PEN.centre[1] - PEN.half), PEN.half * 2 * PPM, PEN.half * 2 * PPM);
  ctx.fillStyle = PALETTE.landmark;
  ctx.fillRect(wx(COTTAGE.position[0] - 23), wx(COTTAGE.position[1] - 2), 10 * PPM, 8 * PPM);
  strokePath(ctx,RAIL_PATH,2.4,PALETTE.rail);
  // Stations: the platform along the track, the lift and entrance, and the stop marker.
  for(const a of STATION_ACCESS){
    const [tx,tz]=a.tangent,hl=STATION_PLATFORM.length/2,hw=STATION_PLATFORM.width/2;
    ctx.fillStyle="#b9b5a8";ctx.strokeStyle=PALETTE.buildingEdge;ctx.lineWidth=.8*PPM;ctx.beginPath();
    for(const [u,v] of [[-hl,-hw],[hl,-hw],[hl,hw],[-hl,hw]])ctx.lineTo(wx(a.at[0]+tx*u-tz*v),wx(a.at[1]+tz*u+tx*v));
    ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle="#317986";ctx.fillRect(wx(a.lift[0]-2.3),wx(a.lift[1]-2.3),4.6*PPM,4.6*PPM);
    const [fx,fz]=a.face,dw=Math.abs(fx)*7+Math.abs(fz)*6.3,dd=Math.abs(fz)*7+Math.abs(fx)*6.3;
    ctx.fillStyle="#2b6d7c";ctx.fillRect(wx(a.door[0]-dw/2),wx(a.door[1]-dd/2),dw*PPM,dd*PPM);
    ctx.fillStyle="#ffffff";ctx.strokeStyle="#3d8fa8";ctx.lineWidth=2;ctx.beginPath();ctx.arc(wx(a.at[0]),wx(a.at[1]),6,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
  for(const w of CAMPUS_WALKWAYS)strokePath(ctx,w.points,w.width+1,"#d5cdb9");
  ctx.fillStyle=PALETTE.parking;ctx.fillRect(wx(-896),wx(-275),42*PPM,550*PPM);
  base = c;
  baseStages = stages;
  return c;
}

/** The painted base layer (repainted when construction stages change). */
export function baseMap(stages: Record<string, string>) {
  if (!base || baseStages !== stages) return paintBase(stages);
  return base;
}

// ── Live layer ──────────────────────────────────────────────────────────

export interface MapView {
  /** World point at the canvas centre. */
  cx: number;
  cz: number;
  /** Metres per CSS pixel. */
  mpp: number;
}

export interface MapState {
  stages: Record<string, string>;
  progress: Progress;
  owned: Owned;
  elephant: ElephantQuest;
  delivery: Delivery | null;
  goatsHome: string[];
  elias: EliasStep;
  coop: CoopStep;
  land: GameState["land"];
  /** The spot you marked on the map. */
  pin: V2 | null;
}

/** Where a world point lands on the canvas (CSS pixels). */
export function toScreen(v: MapView, w: number, h: number, x: number, z: number): [number, number] {
  return [w / 2 + (x - v.cx) / v.mpp, h / 2 + (z - v.cz) / v.mpp];
}

type MarkerKind = "objective" | "side" | "quest" | "shop" | "vehicle" | "pin";

/** A map marker centred on (x, y): the pin's tip is at (x, y) instead. */
function marker(ctx: CanvasRenderingContext2D, x: number, y: number, kind: MarkerKind, r = 6) {
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  if (kind === "objective") {
    const pulse = 1 + Math.sin(performance.now() / 260) * 0.12;
    ctx.fillStyle = "rgba(224,164,58,0.25)";
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.1 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.objective;
    ctx.strokeStyle = PALETTE.youEdge;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = PALETTE.youEdge;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "side") {
    // The next spot of the side job you're on.
    const pulse = 1 + Math.sin(performance.now() / 300) * 0.1;
    ctx.fillStyle = "rgba(47,143,136,0.22)";
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.9 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = PALETTE.side;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.8;
    ctx.fillRect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5);
    ctx.strokeRect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5);
  } else if (kind === "quest") {
    // Someone with a job for you: "!" in a teal disc.
    ctx.fillStyle = PALETTE.side;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-r * 0.13, -r * 0.58, r * 0.26, r * 0.7);
    ctx.fillRect(-r * 0.13, r * 0.3, r * 0.26, r * 0.26);
  } else if (kind === "shop") {
    // A shopping bag.
    ctx.fillStyle = PALETTE.shop;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-r * 0.42, -r * 0.18, r * 0.84, r * 0.62);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(1, r * 0.16);
    ctx.beginPath();
    ctx.arc(0, -r * 0.18, r * 0.24, Math.PI, 0);
    ctx.stroke();
  } else if (kind === "pin") {
    // A drop pin standing on its point.
    const R = r;
    ctx.fillStyle = PALETTE.pin;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-R * 0.35, -R * 0.9, -R, -R * 1.25, -R, -R * 1.85);
    ctx.arc(0, -R * 1.85, R, Math.PI, 0);
    ctx.bezierCurveTo(R, -R * 1.25, R * 0.35, -R * 0.9, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, -R * 1.85, R * 0.38, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = PALETTE.vehicle;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** For a target off the edge of the map: a small arrow at the edge pointing at it. Returns false if it's on the map. */
function edgeArrow(ctx: CanvasRenderingContext2D, w: number, h: number, tx: number, ty: number, color: string) {
  const m = 12;
  if (tx >= m && ty >= m && tx <= w - m && ty <= h - m) return false;
  const ang = Math.atan2(ty - h / 2, tx - w / 2);
  const k = Math.min((w / 2 - m) / Math.abs(Math.cos(ang) || 1e-6), (h / 2 - m) / Math.abs(Math.sin(ang) || 1e-6));
  ctx.save();
  ctx.translate(w / 2 + Math.cos(ang) * k, h / 2 + Math.sin(ang) * k);
  ctx.rotate(ang);
  ctx.fillStyle = color;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(-5, -6);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  return true;
}

/** The player: an arrow pointing the way they face. */
function you(ctx: CanvasRenderingContext2D, x: number, y: number, heading: number, s = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.scale(s, s);
  ctx.fillStyle = PALETTE.you;
  ctx.strokeStyle = PALETTE.youEdge;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.lineTo(-6, -6);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-6, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Place names in three sizes: regions (shown when zoomed out), places, and
 * small ones (shown close in). Water is named in blue italics.
 */
type Label = { text: string; at: V2; tier: 0 | 1 | 2; water?: boolean };
const LABELS: Label[] = [
  // Regions.
  { text: "Caivan Ridge", at: [0, 175], tier: 0 },
  { text: "Owawa", at: [-300, -862], tier: 0 },
  { text: "Downtown Owawa", at: [OWAWA.centre[0], OWAWA.centre[1] - 40], tier: 0 },
  { text: "University of Vataloo", at: [700, 690], tier: 0 },
  { text: "Heron Lake", at: [LAKE.centre[0] + 60, LAKE.centre[1] + 50], tier: 0, water: true },
  { text: "Owawa River", at: [70, riverZ(70)], tier: 0, water: true },
  { text: "Mount Tamarack", at: [MOUNTAIN.at[0], MOUNTAIN.at[1] - 30], tier: 0 },
  { text: "Regional Airport", at: [-800, 0], tier: 0 },
  // Places.
  { text: "North Meadows", at: [165, -270], tier: 1 },
  { text: "Heron Fields", at: [-76, -270], tier: 1 },
  { text: "Sales Centre", at: [LANDMARKS.sales.position[0], LANDMARKS.sales.position[1] + 14], tier: 1 },
  { text: "Panel Factory", at: [LANDMARKS.factory.position[0], LANDMARKS.factory.position[1] - 26], tier: 1 },
  { text: "Ridge Centre Mall", at: [LANDMARKS.mall.position[0], LANDMARKS.mall.position[1] + 36], tier: 1 },
  { text: "Public School", at: [LANDMARKS.school.position[0], LANDMARKS.school.position[1] + 22], tier: 1 },
  { text: "Caivan Office", at: [OFFICE.centre[0], OFFICE.centre[1] - 16], tier: 1 },
  { text: "Ridge Motors", at: [LANDMARKS.dealer.position[0], LANDMARKS.dealer.position[1] + 15], tier: 1 },
  { text: "Rosa's Cottage", at: [COTTAGE.position[0], COTTAGE.position[1] + 16], tier: 1 },
  { text: "Pine Hollow Campground", at: [CAMPGROUND.at[0], CAMPGROUND.at[1] + 20], tier: 1 },
  { text: "Meadows Beach", at: [245, -440], tier: 1 },
  { text: "Riverside Beach", at: [(NORTH_BEACH.x0 + NORTH_BEACH.x1) / 2, riverZ((NORTH_BEACH.x0 + NORTH_BEACH.x1) / 2) - riverWidth((NORTH_BEACH.x0 + NORTH_BEACH.x1) / 2) / 2 - 12], tier: 1 },
  { text: "Heron Gardens Island", at: [ISLANDS[0].at[0], ISLANDS[0].at[1] - 45], tier: 1 },
  { text: "City Hall", at: [CITY_HALL.at[0], CITY_HALL.at[1] - 20], tier: 1 },
  { text: "Owawa Square", at: [650, -640], tier: 1 },
  { text: "Riverbank Financial", at: [-410, -830], tier: 1 },
  { text: "Northshore Condos", at: [-170, -830], tier: 1 },
  ...PORTS.filter((p) => p.id === "river").map((p) => ({ text: p.name, at: [p.at[0], p.at[1] - 16] as V2, tier: 1 as const })),
  ...STATION_ACCESS.map((a) => ({ text: a.name + " Station", at: [a.at[0] - a.normal[0] * 16, a.at[1] - a.normal[1] * 16] as V2, tier: 1 as const })),
  // Small places.
  { text: "Water Tower", at: [LANDMARKS.tower.position[0], LANDMARKS.tower.position[1] - 12], tier: 2 },
  { text: "Goat Farm", at: [LANDMARKS.farm.position[0], LANDMARKS.farm.position[1] - 12], tier: 2 },
  { text: "Ridge Park", at: [LANDMARKS.park.position[0] - 14, LANDMARKS.park.position[1] + 18], tier: 2 },
  { text: "Corner Market", at: [LANDMARKS.shop.position[0], LANDMARKS.shop.position[1] + 15], tier: 2 },
  { text: "Bank", at: [LANDMARKS.bank.position[0], LANDMARKS.bank.position[1] - 12], tier: 2 },
  { text: "Outfitters", at: [LANDMARKS.clothing.position[0], LANDMARKS.clothing.position[1] - 11], tier: 2 },
  { text: "Subs", at: [LANDMARKS.subs.position[0], LANDMARKS.subs.position[1] + 10], tier: 2 },
  { text: "Burgers", at: [LANDMARKS.burger.position[0], LANDMARKS.burger.position[1] + 11], tier: 2 },
  { text: "Boat Dock", at: [-575, -520], tier: 2 },
  { text: "Shawarma", at: [SHAWARMA.at[0], SHAWARMA.at[1] - 11], tier: 2 },
  ...CAMPUS_LABELS.map((l) => ({ ...l, tier: 2 as const })),
];
/** The zoom (metres per pixel) each kind of label is shown up to, and from. */
const TIER_SHOWN: Record<Label["tier"], [number, number]> = { 0: [1.3, Infinity], 1: [0, 2.6], 2: [0, 1.15] };
const STREETS_SHOWN = 0.85;

const STREET_LABELS: { text: string; at: V2; vertical?: boolean }[] = [
  { text: STREETS.boulevard.name, at: [-300, 0] },
  { text: STREETS.ridgeview.name, at: [0, STREETS.ridgeview.z] },
  { text: STREETS.maple.name, at: [0, STREETS.maple.z] },
  { text: STREETS.birch.name, at: [0, STREETS.birch.z] },
  { text: STREETS.market.name, at: [100, STREETS.market.z] },
  { text: STREETS.west.name, at: [STREETS.west.x, 60], vertical: true },
  { text: STREETS.east.name, at: [STREETS.east.x, 60], vertical: true },
  { text: STREETS.link.name, at: [STREETS.link.x, 150], vertical: true },
  { text: "Cottage Road", at: [-430, 420] },
  { text: "Lake Road", at: [-385, -372] },
  { text: "Owawa Road", at: [600, -250] },
  { text: CITY_STREETS.wellington.name, at: [730, CITY_STREETS.wellington.z] },
  { text: CITY_STREETS.rideau.name, at: [730, CITY_STREETS.rideau.z] },
  { text: CITY_STREETS.queen.name, at: [740, CITY_STREETS.queen.z] },
  { text: CITY_STREETS.lyon.name, at: [CITY_STREETS.lyon.x, -620], vertical: true },
  { text: CITY_STREETS.elgin.name, at: [CITY_STREETS.elgin.x, -540], vertical: true },
  { text: CITY_STREETS.kent.name, at: [CITY_STREETS.kent.x, -700], vertical: true },
  { text: CITY_STREETS.bank.name, at: [CITY_STREETS.bank.x, -800], vertical: true },
  // Owawa's avenues (west of Downtown)
  ...Object.entries(CITY_STREET_NAMES).map(([z, text]) => ({ text, at: [Number(z) === -920 ? -300 : -330, Number(z)] as V2 })),
  // University of Vataloo
  { text: "Columbia Street", at: [440, COLUMBIA_Z] },
  { text: "University Avenue", at: [905, 660], vertical: true },
  { text: "Ring Road", at: [RING_WEST[0], RING_WEST[1] + 30], vertical: true },
  { text: "Ring Road", at: [RING_SOUTH[0] + 20, RING_SOUTH[1]] },
  { text: "Laurel Creek", at: [LAUREL_CREEK[8][0] - 9, LAUREL_CREEK[8][1]], vertical: true },
  // North Meadows
  { text: MEADOW_STREET_NAMES.fieldstone, at: [165, MEADOW_Z.fieldstone] },
  { text: MEADOW_STREET_NAMES.clover, at: [165, MEADOW_Z.clover] },
  { text: MEADOW_STREET_NAMES.meadow, at: [275, MEADOW_Z.meadow] },
  { text: MEADOW_STREET_NAMES.sorrel, at: [MEADOW_X.sorrel, -270], vertical: true },
  // Heron Fields
  { text: MEADOW_STREET_NAMES.heron, at: [HERON_FIELDS_X.heron, -370], vertical: true },
  { text: MEADOW_STREET_NAMES.wren, at: [HERON_FIELDS_X.wren, -370], vertical: true },
  { text: MEADOW_STREET_NAMES.bluebell, at: [HERON_FIELDS_X.bluebell, -370], vertical: true },
  { text: MEADOW_STREET_NAMES.fieldstone, at: [-200, MEADOW_Z.fieldstone] },
  { text: MEADOW_STREET_NAMES.clover, at: [-76, MEADOW_Z.clover] },
  { text: MEADOW_STREET_NAMES.meadow, at: [-200, MEADOW_Z.meadow] },
  { text: MEADOW_STREET_NAMES.court, at: [MEADOW_X.court, -300], vertical: true },
  { text: "Quarry Lane", at: [MEADOW_X.quarry, -270], vertical: true },
  { text: "Heron Bridge Road", at: [BRIDGES[0].x, -420], vertical: true },
];

const FONT = '"Inter", "Segoe UI", system-ui, sans-serif';

/** Place and street names for the zoom level, larger ones first, skipping any that would overlap one already drawn. */
function drawLabels(ctx: CanvasRenderingContext2D, w: number, h: number, v: MapView, P: (x: number, z: number) => [number, number]) {
  const taken: [number, number, number, number][] = [];
  const claim = (x0: number, y0: number, x1: number, y1: number) => {
    if (x1 < 0 || y1 < 0 || x0 > w || y0 > h) return false;
    for (const r of taken) if (x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1]) return false;
    taken.push([x0, y0, x1, y1]);
    return true;
  };
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const write = (text: string, x: number, y: number, fill: string) => {
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "rgba(249, 248, 244, 0.92)";
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  };
  for (const tier of [0, 1, 2] as const) {
    const [from, to] = TIER_SHOWN[tier];
    if (v.mpp < from || v.mpp > to) continue;
    const size = [15, 12, 11][tier];
    for (const l of LABELS) {
      if (l.tier !== tier) continue;
      ctx.font = `${l.water ? "italic " : ""}${tier === 2 ? 500 : 600} ${size}px ${FONT}`;
      const [x, y] = P(...l.at);
      const half = ctx.measureText(l.text).width / 2 + 3;
      if (!claim(x - half, y - size / 2 - 2, x + half, y + size / 2 + 2)) continue;
      write(l.text, x, y, l.water ? "#3c7ea6" : ["#34312b", PALETTE.label, "#5d5950"][tier]);
    }
  }
  if (v.mpp > STREETS_SHOWN) return;
  ctx.font = `600 9.5px ${FONT}`;
  for (const l of STREET_LABELS) {
    const text = l.text.toUpperCase();
    const [x, y] = P(...l.at);
    const half = ctx.measureText(text).width / 2 + 2;
    if (!(l.vertical ? claim(x - 6, y - half, x + 6, y + half) : claim(x - half, y - 6, x + half, y + 6))) continue;
    ctx.save();
    ctx.translate(x, y);
    if (l.vertical) ctx.rotate(-Math.PI / 2);
    write(text, 0, 0.5, "#7a7468");
    ctx.restore();
  }
}

/** Draws the map for a view. `full` adds place and street names. */
export function drawMap(ctx: CanvasRenderingContext2D, w: number, h: number, v: MapView, st: MapState, full: boolean) {
  const img = baseMap(st.stages);
  ctx.save();
  // Beyond the edge of the region: the same quiet countryside.
  ctx.fillStyle = `rgb(${PALETTE.hillLow.map((c) => Math.round(c * 0.95)).join(",")})`;
  ctx.fillRect(0, 0, w, h);
  // Base layer: world metres → canvas pixels.
  const s = 1 / (v.mpp * PPM);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, w / 2 - (v.cx + PLAY_HALF) * PPM * s, h / 2 - (v.cz + PLAY_HALF) * PPM * s, SIZE * s, SIZE * s);

  const P = (x: number, z: number) => toScreen(v, w, h, x, z);
  if (full) drawLabels(ctx, w, h, v, P);

  // Search areas: Peanut in the hills once Rosa has asked, and where Elias's tackle box drifted.
  for (const area of [st.elephant === "asked" && ELEPHANT_SEARCH, st.elias === "asked" && TACKLE_SEARCH]) {
    if (!area) continue;
    const [x, y] = P(...area.centre);
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = PALETTE.side;
    ctx.fillStyle = "rgba(47,143,136,0.1)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, area.radius / v.mpp, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Goats still on the loose.
  for (const g of runtime.goats) {
    if (g.home || st.goatsHome.includes(g.id)) continue;
    const [x, y] = P(g.x, g.z);
    ctx.fillStyle = PALETTE.goat;
    ctx.strokeStyle = PALETTE.youEdge;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Your vehicles and animals, where you left them.
  const sim = host.sim;
  if (sim) {
    const spots: [number, number][] = [];
    for (const veh of Object.values(sim.vehicles)) if (veh) spots.push([veh.position.x, veh.position.z]);
    for (const [id, a] of Object.entries(sim.animals)) if (a && (id !== "elephant" || st.owned.elephant)) spots.push([a.x, a.z]);
    if (sim.heli) spots.push([sim.heli.x, sim.heli.z]);
    for (const h of Object.values(sim.helis)) spots.push([h.x, h.z]);
    for (const b of Object.values(sim.boats)) spots.push([b.x, b.z]);
    for (const p of Object.values(sim.planes)) spots.push([p.x, p.z]);
    const b = runtime.body;
    for (const [x, z] of spots) if (Math.hypot(x - b.x, z - b.z) > 3) marker(ctx, ...P(x, z), "vehicle");
  }

  // Shops and services, once you're zoomed in far enough to tell them apart.
  if (v.mpp < 2.6) {
    marker(ctx, ...P(...GEAR_GARAGE), "shop", 6);
    for (const id of PLACE_IDS) marker(ctx, ...P(...PLACES[id].door), "shop", 6);
    marker(ctx, ...P(OFFICE.centre[0], OFFICE.centre[1] + OFFICE.d / 2 + 1), "shop", 6);
  }

  // People with a job for you (a "!"), then where the jobs you're on go next.
  const v6 = useV6.getState();
  const free = (gig: string) => !v6.gigsDone.includes(gig) && v6.gig?.id !== gig;
  if (!st.delivery) marker(ctx, ...P(...DEPOT), "quest", 7);
  if (st.elephant === "none") marker(ctx, ...P(...ROSA.position), "quest", 7);
  if (st.elias === "none") marker(ctx, ...P(...ELIAS.at), "quest", 7);
  if (st.coop === "none") marker(ctx, ...P(...TRAN.at), "quest", 7);
  if (free("camp-firewood")) marker(ctx, ...P(...CAMP_HOST), "quest", 7);
  for (const l of LOCALS) if (free(l.gig)) marker(ctx, ...P(...l.at), "quest", 7);
  const targets: V2[] = [];
  if (st.delivery) targets.push(st.delivery.drop.at);
  for (const q of activeQuests(st)) if (q.label !== "Tackle box") targets.push(q.at);
  const gigStep = v6.gig ? gigById(v6.gig.id)?.steps[v6.gig.step] : undefined;
  if (gigStep) targets.push(gigStep.at);
  for (const t of targets) {
    const [x, y] = P(...t);
    if (!edgeArrow(ctx, w, h, x, y, PALETTE.side)) marker(ctx, x, y, "side", 7);
  }

  // Your pin.
  if (st.pin) {
    const [x, y] = P(...st.pin);
    if (!edgeArrow(ctx, w, h, x, y, PALETTE.pin)) marker(ctx, x, y, "pin", full ? 8 : 6.5);
  }

  // The story objective: on the map, or an arrow at the edge pointing at it.
  const step = currentStep(st.progress);
  if (step) {
    const [x, y] = P(...stepTarget(step));
    if (!edgeArrow(ctx, w, h, x, y, PALETTE.objective)) marker(ctx, x, y, "objective", 6);
  }

  const b = runtime.body;
  you(ctx, ...P(b.x, b.z), b.heading, full ? 1.15 : 1);
  ctx.restore();
}

/** Symbols for the legend, drawn with the same code as the map. */
export function drawLegendSymbol(ctx: CanvasRenderingContext2D, kind: string, w: number, h: number) {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2;
  switch (kind) {
    case "you":
      you(ctx, cx, cy, -Math.PI / 4, 0.9);
      break;
    case "objective":
      marker(ctx, cx, cy, "objective", 5);
      break;
    case "side":
      marker(ctx, cx, cy, "side", 5);
      break;
    case "quest":
      marker(ctx, cx, cy, "quest", 7);
      break;
    case "pin":
      marker(ctx, cx, cy + 8, "pin", 4.6);
      break;
    case "shop":
      marker(ctx, cx, cy, "shop", 6);
      break;
    case "vehicle":
      marker(ctx, cx, cy, "vehicle", 7);
      break;
    case "goat":
      ctx.fillStyle = PALETTE.goat;
      ctx.strokeStyle = PALETTE.youEdge;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case "search":
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = PALETTE.side;
      ctx.fillStyle = "rgba(47,143,136,0.12)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    case "road":
    case "country":
      ctx.fillStyle = PALETTE.roadCase;
      ctx.fillRect(2, cy - 4, w - 4, 8);
      ctx.fillStyle = kind === "road" ? PALETTE.road : PALETTE.country;
      ctx.fillRect(3, cy - 2.5, w - 6, 5);
      break;
    case "home":
    case "build":
    case "landmark":
      ctx.fillStyle = kind === "home" ? PALETTE.building : kind === "build" ? PALETTE.construction : PALETTE.landmark;
      ctx.strokeStyle = PALETTE.buildingEdge;
      ctx.lineWidth = 1;
      ctx.fillRect(cx - 7, cy - 5, 14, 10);
      ctx.strokeRect(cx - 7, cy - 5, 14, 10);
      break;
    case "woods":
      ctx.fillStyle = PALETTE.woods;
      for (const [dx, dy] of [
        [-4, -1],
        [3, -3],
        [1, 3],
        [-2, 4],
        [5, 2],
      ]) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "water":
      ctx.fillStyle = PALETTE.water;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 8, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "hills": {
      const g = ctx.createLinearGradient(2, 0, w - 2, 0);
      g.addColorStop(0, `rgb(${PALETTE.hillLow.join(",")})`);
      g.addColorStop(1, `rgb(${PALETTE.hillHigh.map((c) => c * 0.8).join(",")})`);
      ctx.fillStyle = g;
      ctx.fillRect(2, cy - 5, w - 4, 10);
      break;
    }
  }
}

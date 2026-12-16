import type { Collider, EventQueue, RigidBody, World } from "@dimforge/rapier3d-compat";
import type { StageId } from "@/lib/models/construction";
import type { GarageSide } from "../houses/design";
import { collisionBoxes, FLAT_GROUND_HALF, LANDMARKS, ROAD, TOWER, TRAFFIC_LOOPS, WALK_LOOPS, type Box } from "../world/map";
import { CITY_Y, inLake, LAKE, LAKE_Y, PLAY_HALF, TERRAIN_STEP, terrainHeight } from "../world/terrain";
import { BAY_BOUNDS } from "../world/bay";
import { SWIM_DEPTH, SWIM_OUT } from "./character";
import { riverZ,riverWidth,PORTS } from "../world/v6";
import { CITY_TRAFFIC, CITY_WALKS, OWAWA_ROADS } from "../world/owawa";
import { CITY_LOOPS, NORTH_ROADS } from "../world/v6";
import { CITY_RESERVE } from "../world/owawaCity";
import { signalPoints } from "../world/signals";
import { BOAT_SPOT, deckAt } from "../world/lake";
import {HELIPAD,PlaneController,PLANE_SPOTS,type PlaneId} from "./plane";
import { BoatController,BOAT,JETSKI } from "./boat";
import { AnimalController, ANIMALS, type AnimalId } from "./animal";
import { Breakables, BREAK_SPEED, type BreakEvent, type TreeInput } from "./breakables";
import { CharacterController, JETPACK, NO_INTENT, type MoveIntent } from "./character";
import { HelicopterController } from "./helicopter";
import { quatFromHeading, rotate, type Quat, type Vec3 } from "./math";
import { groups, LAYER, loadRapier, type Rapier } from "./rapier";
import { Town, type Obstacle } from "./town";
import { focusThreat } from "./people";
import { PARKED, VEHICLES, VehicleController, type VehicleId } from "./vehicle";

/** Who the player is controlling right now. */
export type Control = { kind: "foot" } | { kind: "vehicle"; id: VehicleId } | { kind: "animal"; id: AnimalId } | { kind: "heli"; id?: string } | { kind: "boat"; id?:string } | {kind:"plane";id:PlaneId};

/** One frame of player input; the simulation routes it to whatever is being controlled. */
export interface SimInput extends MoveIntent {
  /** Space held while driving = handbrake. */
  handbrake: boolean;
}

export const IDLE_INPUT: SimInput = { ...NO_INTENT, handbrake: false };

export type SimEvent =
  | BreakEvent
  | { kind: "landed-hard"; x: number; z: number; speed: number }
  | { kind: "crash"; id: VehicleId; speed: number }
  | { kind: "sunk"; id: VehicleId }
  /** A police cruiser you hit is after you (siren on), or has given up. */
  | { kind: "police"; phase: "chase" | "gave-up" };

/** What the camera, HUD and story follow: the player, or what they're driving, riding or flying. */
export interface Focus {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** m/s, signed (negative when reversing). */
  speed: number;
  vy: number;
  grounded: boolean;
  fuel: number;
  fuelMax: number;
  thrusting: boolean;
  control: Control;
}

export interface Pose {
  x: number;
  y: number;
  z: number;
  q: Quat;
}

const FIXED_DT = 1 / 60;
const MAX_STEPS = 8;
/** How close you need to be to get in or on something. */
export const BOARD_RANGE = 4;

/** Something you can get in or on. */
export type Ride = { kind: "vehicle"; id: VehicleId } | { kind: "animal"; id: AnimalId } | { kind: "heli"; id?: string } | { kind: "boat"; id?:string } | {kind:"plane";id:PlaneId};

export interface SimOptions {
  stages: Record<string, StageId>;
  trees: TreeInput[];
  spawn: { position: [number, number]; heading: number };
  /** Traffic and pedestrians (off in most unit tests). */
  town?: boolean;
}

/**
 * The whole physical world, independent of rendering: terrain and static
 * colliders built from the map, the player's character, vehicles, animals and
 * the helicopter (separate bodies that stay where you leave them), everything
 * breakable, and the town's traffic and pedestrians. It runs at a fixed 60 Hz
 * and exposes interpolated poses for drawing.
 */
export class Simulation {
  readonly player: CharacterController;
  readonly vehicles: Partial<Record<VehicleId, VehicleController>> = {};
  readonly animals: Partial<Record<AnimalId, AnimalController>> = {};
  /** Your Skylark (once bought), and helicopters that live somewhere (the airport's), by id. */
  heli: HelicopterController | null = null;
  readonly helis: Record<string, HelicopterController> = {};
  /** The Heron Lake motorboat (always there, free to use). */
  boat: BoatController;
  readonly boats:Record<string,BoatController>={};
  readonly planes={} as Record<PlaneId,PlaneController>;
  readonly breakables: Breakables;
  readonly town: Town | null;
  /** Downtown Owawa's traffic and people. */
  readonly cityTown: Town | null;
  control: Control = { kind: "foot" };
  readonly events: SimEvent[] = [];
  time = 0;

  readonly world: World;
  private readonly queue: EventQueue;
  private readonly staticBody: RigidBody;
  private houseColliders: Collider[] = [];
  private acc = 0;
  private readonly prev = new Map<string, Pose>();
  private readonly vehicleByCollider = new Map<number, VehicleId>();

  static async create(opts: SimOptions): Promise<Simulation> {
    const R = await loadRapier();
    return new Simulation(R, opts);
  }

  constructor(
    readonly R: Rapier,
    opts: SimOptions,
  ) {
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = FIXED_DT;
    this.queue = new R.EventQueue(true);
    this.staticBody = this.world.createRigidBody(R.RigidBodyDesc.fixed());
    const g = groups(LAYER.STATIC);
    const add = (desc: ReturnType<typeof R.ColliderDesc.cuboid>) => this.world.createCollider(desc.setCollisionGroups(g), this.staticBody);

    // Flat community slab, and the hills as a heightfield matching what's drawn.
    add(R.ColliderDesc.cuboid(FLAT_GROUND_HALF, 0.5, FLAT_GROUND_HALF).setTranslation(0, -0.5, 0).setFriction(1));
    const n = Math.round((PLAY_HALF * 2) / TERRAIN_STEP);
    const heights = new Float32Array((n + 1) * (n + 1));
    // Rapier's heightfield: rows run along z, columns along x, stored column by column.
    for (let c = 0; c <= n; c++) for (let r = 0; r <= n; r++) heights[r + c * (n + 1)] = terrainHeight(-PLAY_HALF + c * TERRAIN_STEP, -PLAY_HALF + r * TERRAIN_STEP);
    this.world.createCollider(R.ColliderDesc.heightfield(n, n, heights, { x: PLAY_HALF * 2, y: 1, z: PLAY_HALF * 2 }).setCollisionGroups(g).setFriction(1), this.staticBody);
    // Invisible walls at the edge of the playable land.
    const H = PLAY_HALF - 4;
    for (const [x, z, hx, hz] of [
      [H + 1, 0, 1, H + 2],
      [-H - 1, 0, 1, H + 2],
      [0, H + 1, H + 2, 1],
      [0, -H - 1, H + 2, 1],
    ])
      add(R.ColliderDesc.cuboid(hx, 200, hz).setTranslation(x, 100, z));
    // Heron Lake: a floor a little under the surface that only people and animals stand on (they wade); vehicles sink.
    this.world.createCollider(
      R.ColliderDesc.cuboid(LAKE.rx, 0.1, LAKE.rz)
        .setTranslation(LAKE.centre[0], LAKE_Y - 1.2, LAKE.centre[1])
        .setCollisionGroups(groups(LAYER.WATER, LAYER.PLAYER | LAYER.ANIMAL)),
      this.staticBody,
    );
    // Heron Bay's wading floor (under the land around it, where it does nothing).
    this.world.createCollider(
      R.ColliderDesc.cuboid((BAY_BOUNDS.x1 - BAY_BOUNDS.x0) / 2, 0.1, (BAY_BOUNDS.z1 - BAY_BOUNDS.z0) / 2)
        .setTranslation((BAY_BOUNDS.x0 + BAY_BOUNDS.x1) / 2, LAKE_Y - 1.2, (BAY_BOUNDS.z0 + BAY_BOUNDS.z1) / 2)
        .setCollisionGroups(groups(LAYER.WATER, LAYER.PLAYER | LAYER.ANIMAL)),
      this.staticBody,
    );
    // River wading floor, with the same vehicle exclusions as Heron Lake.
    for(let x=-1000;x<1000;x+=16)this.world.createCollider(R.ColliderDesc.cuboid(8,.1,riverWidth(x)/2).setTranslation(x,LAKE_Y-1.2,riverZ(x)).setCollisionGroups(groups(LAYER.WATER,LAYER.PLAYER|LAYER.ANIMAL)),this.staticBody);
    // The water tank: a drum you can land on (its deck) and stand under.
    const [tx, tz] = LANDMARKS.tower.position;
    const tankHalf = (TOWER.deckY - TOWER.tankBottom) / 2;
    add(R.ColliderDesc.cylinder(tankHalf, TOWER.tankRadius).setTranslation(tx, TOWER.tankBottom + tankHalf, tz));

    this.breakables = new Breakables(R, this.world, opts.trees);
    this.setStages(opts.stages);

    const [sx, sz] = opts.spawn.position;
    this.player = new CharacterController(R, this.world, sx, sz, opts.spawn.heading);
    this.town = opts.town ? new Town(R, this.world, TRAFFIC_LOOPS, WALK_LOOPS, { carsPerLoop: [3, 3, 2, 5, 2], walkersPerLoop: 3, laneOffset: ROAD.width / 4 }) : null;
    // Owawa: Downtown and the north-shore grid, with traffic lights and a few police cruisers in the traffic.
    const cityWalks = CITY_LOOPS.map((l) => { const k = CITY_RESERVE - 0.8, [[x0, z0], , [x1, z1]] = l; return [[x0 + k, z0 + k], [x1 - k, z0 + k], [x1 - k, z1 - k], [x0 + k, z1 - k]] as [number, number][]; });
    this.cityTown = opts.town ? new Town(R, this.world, [...CITY_TRAFFIC, ...CITY_LOOPS], [...CITY_WALKS, ...cityWalks], { carsPerLoop: [5, 4, ...CITY_LOOPS.map(() => 5)], walkersPerLoop: 10, laneOffset: ROAD.width / 4, y: CITY_Y, signals: signalPoints([...NORTH_ROADS, ...OWAWA_ROADS.map((r) => ({ ...r, from: r.from as [number, number], to: r.to as [number, number] }))]), policeEvery: 6 }) : null;
    this.boat = new BoatController(R, this.world, BOAT_SPOT.at[0], BOAT_SPOT.at[1], BOAT_SPOT.heading, LAKE_Y);
    this.boats["lake-boat"]=this.boat;
    for(const port of PORTS)for(const kind of ["boat","jetski"] as const){
      const id=port.id+"-"+kind;if(id==="lake-boat")continue;
      const p=port[kind];this.boats[id]=new BoatController(R,this.world,p[0],p[1],port.heading,LAKE_Y,kind==="jetski"?JETSKI:BOAT);
    }
    for(const id of Object.keys(PLANE_SPOTS) as PlaneId[])this.planes[id]=new PlaneController(R,this.world,id);
    this.helis[HELIPAD.id]=new HelicopterController(R,this.world,HELIPAD.x,HELIPAD.z,HELIPAD.heading,terrainHeight(HELIPAD.x,HELIPAD.z));

  }

  /** Rebuilds house colliders for new construction stages (framing lots become breakable frames). */
  /** Rebuilds the homes' colliders for these stages (and the walk-in homes' garage sides). */
  setStages(stages: Record<string, StageId>, homes: Record<string, GarageSide> = {}) {
    for (const c of this.houseColliders) this.world.removeCollider(c, true);
    this.houseColliders = [];
    const boxes = collisionBoxes(stages, homes);
    for (const b of boxes) {
      if (b.kind === "frame") continue;
      this.houseColliders.push(this.addBox(b));
    }
    this.breakables.setFrames(boxes);
  }

  private addBox(b: Box) {
    const hx = (b.x1 - b.x0) / 2;
    const hz = (b.z1 - b.z0) / 2;
    return this.world.createCollider(
      this.R.ColliderDesc.cuboid(hx, b.h / 2, hz)
        .setTranslation(b.x0 + hx, (b.y ?? 0) + b.h / 2, b.z0 + hz)
        // A turned box (campus buildings, skybridges): rot about y, three.js/Rapier angle is −rot.
        .setRotation(b.rot ? { x: 0, y: Math.sin(-b.rot / 2), z: 0, w: Math.cos(-b.rot / 2) } : { x: 0, y: 0, z: 0, w: 1 })
        .setCollisionGroups(groups(LAYER.STATIC)),
      this.staticBody,
    );
  }

  // ── Spawning ──────────────────────────────────────────────────────────

  spawnVehicle(id: VehicleId, x: number, z: number, heading: number) {
    let v = this.vehicles[id];
    if (!v) {
      v = new VehicleController(this.R, this.world, VEHICLES[id], x, z, heading);
      this.vehicles[id] = v;
      this.vehicleByCollider.set(v.collider.handle, id);
    }
    v.place(x, z, heading, terrainHeight(x, z));
    this.snapshot();
    return v;
  }

  spawnAnimal(id: AnimalId, x: number, z: number, heading: number) {
    let a = this.animals[id];
    if (!a) {
      a = new AnimalController(this.R, this.world, ANIMALS[id], x, z, heading, terrainHeight(x, z));
      this.animals[id] = a;
    } else a.place(x, z, heading, terrainHeight(x, z));
    this.snapshot();
    return a;
  }

  /** The helicopter being flown: your Skylark, or one of the parked ones (the airport's). */
  flying(): HelicopterController | null {
    const c = this.control;
    return c.kind === "heli" ? (c.id ? this.helis[c.id] ?? null : this.heli) : null;
  }

  spawnHeli(x: number, z: number, heading: number) {
    if (!this.heli) this.heli = new HelicopterController(this.R, this.world, x, z, heading, terrainHeight(x, z));
    else this.heli.place(x, z, heading, terrainHeight(x, z));
    this.snapshot();
    return this.heli;
  }

  /** Kept for older callers: the horse is just an animal. */
  get horse() {
    return this.animals.horse ?? null;
  }

  // ── Getting in and out ────────────────────────────────────────────────

  /** The closest thing you could get in or on, within reach (and allowed by `can`). */
  nearestRide(can: (r: Ride) => boolean = () => true): (Ride & { distance: number }) | null {
    if (this.control.kind !== "foot") return null;
    const p = this.player;
    let best: (Ride & { distance: number }) | null = null;
    const consider = (r: Ride, d: number) => {
      if (d < BOARD_RANGE - 1.5 && (!best || d < best.distance) && can(r)) best = { ...r, distance: d };
    };
    for (const [id, v] of Object.entries(this.vehicles) as [VehicleId, VehicleController][]) {
      const t = v.position;
      const q = v.rotation;
      const local = rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, { x: p.x - t.x, y: 0, z: p.z - t.z });
      const [hx, , hz] = v.spec.half;
      consider({ kind: "vehicle", id }, Math.hypot(Math.max(0, Math.abs(local.x) - hx), Math.max(0, Math.abs(local.z) - hz)));
    }
    // Big animals are climbed from a little further away (Peanut kneels for you).
    for (const [id, a] of Object.entries(this.animals) as [AnimalId, AnimalController][]) consider({ kind: "animal", id }, Math.hypot(a.x - p.x, a.z - p.z) - a.spec.radius * 1.6 - 0.4);
    if (this.heli) consider({ kind: "heli" }, Math.hypot(this.heli.x - p.x, this.heli.z - p.z) - 2);
    for (const [id, h] of Object.entries(this.helis)) consider({ kind: "heli", id }, Math.hypot(h.x - p.x, h.z - p.z) - 2);
    for(const [id,b] of Object.entries(this.boats))consider({kind:"boat",id},Math.hypot(b.x-p.x,b.z-p.z)-(id.endsWith("jetski")?1.6:2.4));
    for(const [id,a] of Object.entries(this.planes) as [PlaneId,PlaneController][])consider({kind:"plane",id},Math.hypot(a.x-p.x,a.z-p.z)-4);
    return best;
  }

  /** Gets in or on something. */
  board(r: Ride) {
    if (this.control.kind !== "foot") return false;
    if (r.kind === "vehicle" && !this.vehicles[r.id]) return false;
    if (r.kind === "animal" && !this.animals[r.id]) return false;
    if (r.kind === "heli" && !(r.id ? this.helis[r.id] : this.heli)) return false;
    if(r.kind==="plane"&&!this.planes[r.id])return false;
    if(r.kind==="boat"){const b=this.boats[r.id??"lake-boat"];if(!b)return false;this.boat=b;}
    this.player.jetpack = false;
    this.player.setActive(false);
    this.control = r.kind === "vehicle" ? { kind: "vehicle", id: r.id } : r.kind === "animal" ? { kind: "animal", id: r.id } : r.kind === "boat" ? { kind: "boat",id:r.id??"lake-boat" } : r.kind==="plane"?{kind:"plane",id:r.id}:{ kind: "heli", id: r.id };
    return true;
  }

  enterVehicle(id: VehicleId) {
    return this.board({ kind: "vehicle", id });
  }

  mountHorse() {
    return this.board({ kind: "animal", id: "horse" });
  }

  /**
   * Gets out at the driver's door (or the nearest free side). From a boat:
   * ashore or onto a jetty if there's footing close by, else (with
   * `intoWater`) over the side into the lake to swim.
   */
  exit(opts: { intoWater?: boolean } = {}) {
    const c = this.control;
    if (c.kind === "foot") return false;
    if (c.kind === "boat") return this.exitBoat(opts.intoWater ?? false);
    // Out of a plane only on the ground (at any speed: it brakes to a stop without you).
    if (c.kind === "plane" && !this.planes[c.id].grounded) return false;
    let origin: Vec3;
    let heading: number;
    let sides: Vec3[];
    if (c.kind === "vehicle") {
      const v = this.vehicles[c.id]!;
      origin = v.position;
      heading = v.heading;
      const hz = v.spec.half[2] + 0.9;
      const hx = v.spec.half[0] + 1;
      sides = [
        { x: 0.3, y: 0, z: -hz },
        { x: 0.3, y: 0, z: hz },
        { x: -hx, y: 0, z: 0 },
        { x: hx, y: 0, z: 0 },
      ].map((o) => rotate(v.rotation, o));
      v.step(FIXED_DT, PARKED);
    } else {
      const body = c.kind === "animal" ? this.animals[c.id]! : c.kind==="plane"?this.planes[c.id]:this.flying()!;
      origin = { x: body.x, y: body.y, z: body.z };
      heading = body.heading;
      if (c.kind === "animal") (body as AnimalController).speed = 0;
      if (c.kind === "plane") {
        const plane = body as PlaneController;
        plane.speed = 0;
        plane.throttle = 0;
      }
      const out = c.kind==="plane"?7:c.kind === "animal" ? (body as AnimalController).spec.radius + 1.1 : 2.8;
      const l = { x: Math.sin(heading) * out, y: 0, z: -Math.cos(heading) * out };
      sides = [l, { x: -l.x, y: 0, z: -l.z }, { x: -Math.cos(heading) * (out + 1.5), y: 0, z: -Math.sin(heading) * (out + 1.5) }];
    }
    const spot = sides.map((o) => ({ x: origin.x + o.x, z: origin.z + o.z })).find((s) => this.isFree(s.x, s.z)) ?? { x: origin.x, z: origin.z };
    const ground = terrainHeight(spot.x, spot.z);
    const y = this.isFree(spot.x, spot.z) ? Math.max(ground, c.kind === "heli" ? origin.y : ground) : origin.y + 2.6;
    this.player.setActive(true);
    this.player.place(spot.x, spot.z, y, heading);
    this.control = { kind: "foot" };
    this.snapshot();
    return true;
  }

  /** Steps ashore (or onto a jetty) from the boat if there's dry footing close by; else, if allowed, over the side to swim. */
  private exitBoat(intoWater: boolean) {
    const b = this.boat;
    const leave = (x: number, z: number, y: number) => {
      b.speed = 0;
      this.player.setActive(true);
      this.player.place(x, z, y, b.heading);
      this.control = { kind: "foot" };
      this.snapshot();
      return true;
    };
    for (const dist of [2.6, 3.6, 4.8, 6]) {
      for (let k = 0; k < 8; k++) {
        const a = b.heading + Math.PI / 2 + (k * Math.PI) / 4;
        const x = b.x + Math.cos(a) * dist;
        const z = b.z + Math.sin(a) * dist;
        const ground = deckAt(x, z) ?? terrainHeight(x, z);
        if (ground < LAKE_Y + 0.15 || !this.isFree(x, z, ground)) continue;
        return leave(x, z, ground);
      }
    }
    if (!intoWater) return false;
    // Over the side, on the wading floor (or the lake bed where it's shallower): you're swimming.
    for (const dist of [2.4, 3.2, 4.2]) {
      for (let k = 0; k < 8; k++) {
        const a = b.heading + Math.PI / 2 + (k * Math.PI) / 4;
        const x = b.x + Math.cos(a) * dist;
        const z = b.z + Math.sin(a) * dist;
        if (!inLake(x, z) || deckAt(x, z) !== null) continue;
        const y = Math.max(terrainHeight(x, z), LAKE_Y - 1.1);
        if (this.isFree(x, z, y)) return leave(x, z, y);
      }
    }
    return false;
  }

  /** Is there room to stand at (x, z), on ground at height y (the terrain by default)? */
  isFree(x: number, z: number, y = terrainHeight(x, z)) {
    let hit = false;
    this.world.intersectionsWithShape(
      { x, y: y + 0.95, z },
      { x: 0, y: 0, z: 0, w: 1 },
      new this.R.Capsule(0.55, 0.36),
      () => {
        hit = true;
        return false;
      },
      undefined,
      groups(LAYER.PLAYER, LAYER.STATIC | LAYER.BREAKABLE | LAYER.VEHICLE | LAYER.ANIMAL),
      this.player.collider,
    );
    return !hit;
  }

  setJetpack(on: boolean) {
    if (this.control.kind !== "foot") return false;
    this.player.jetpack = on;
    return true;
  }

  /** Brings something you own to the player: a few metres to their side, on free ground. */
  call(kind: VehicleId | AnimalId | "heli") {
    const f = this.focus();
    const right = { x: -Math.sin(f.heading), z: Math.cos(f.heading) };
    const back = { x: -Math.cos(f.heading), z: -Math.sin(f.heading) };
    const far = kind === "heli" ? 2 : 1;
    const tries = [
      [right.x * 5 * far, right.z * 5 * far],
      [-right.x * 5 * far, -right.z * 5 * far],
      [back.x * 7 * far, back.z * 7 * far],
      [right.x * 9 * far, right.z * 9 * far],
      [-right.x * 9 * far, -right.z * 9 * far],
    ];
    const spot = tries.map(([dx, dz]) => ({ x: f.x + dx, z: f.z + dz })).find((s) => this.isFreeWide(s.x, s.z, kind === "heli" ? 4 : 2.9)) ?? { x: f.x + back.x * 8 * far, z: f.z + back.z * 8 * far };
    if (kind === "heli") this.spawnHeli(spot.x, spot.z, f.heading);
    else if (kind === "horse" || kind === "elephant") this.spawnAnimal(kind, spot.x, spot.z, f.heading);
    else this.spawnVehicle(kind, spot.x, spot.z, f.heading);
  }

  private isFreeWide(x: number, z: number, half: number) {
    let hit = false;
    this.world.intersectionsWithShape(
      { x, y: terrainHeight(x, z) + 1.3, z },
      quatFromHeading(0),
      new this.R.Cuboid(half, 1, half * 0.5),
      () => {
        hit = true;
        return false;
      },
      undefined,
      groups(LAYER.PLAYER, LAYER.STATIC | LAYER.BREAKABLE | LAYER.VEHICLE | LAYER.ANIMAL),
    );
    return !hit && Math.abs(x) < PLAY_HALF - 10 && Math.abs(z) < PLAY_HALF - 10;
  }

  /** Moves whatever the player controls (for tests, respawns and story beats). y is height above the ground. */
  teleport(x: number, z: number, y = 0, heading?: number) {
    const c = this.control;
    const ground = terrainHeight(x, z);
    if (c.kind === "vehicle") {
      const v = this.vehicles[c.id]!;
      v.place(x, z, heading ?? v.heading, ground);
      if (y > 0) v.body.setTranslation({ x, y: ground + y + 1, z }, true);
    } else if (c.kind === "animal") this.animals[c.id]!.place(x, z, heading, ground + y);
    else if (c.kind === "heli") this.flying()!.place(x, z, heading, ground + y);
    else if (c.kind === "boat") this.boat.place(x, z, heading);
    else if(c.kind==="plane")this.planes[c.id].place(x,z,heading,ground+y);
    else this.player.place(x, z, ground + y, heading);
    this.snapshot();
  }

  // ── Stepping ──────────────────────────────────────────────────────────

  step(frameDt: number, input: SimInput): number {
    this.acc += Math.min(frameDt, MAX_STEPS * FIXED_DT);
    let first = true;
    while (this.acc >= FIXED_DT) {
      this.fixedStep(first ? input : { ...input, jump: false });
      first = false;
      this.acc -= FIXED_DT;
    }
    return this.acc / FIXED_DT;
  }

  fixedStep(input: SimInput) {
    const dt = FIXED_DT;
    this.snapshot();
    const c = this.control;

    for (const [id, v] of Object.entries(this.vehicles) as [VehicleId, VehicleController][]) {
      const driving = c.kind === "vehicle" && c.id === id;
      v.step(dt, driving ? { throttle: input.forward, steer: input.side, handbrake: input.handbrake } : PARKED);
    }
    for (const [id, a] of Object.entries(this.animals) as [AnimalId, AnimalController][]) a.step(dt, c.kind === "animal" && c.id === id ? input : null);
    const heliInput = { forward: input.forward, side: input.side, up: input.jumpHeld, down: input.sprint };
    if (this.heli) this.heli.step(dt, c.kind === "heli" && !c.id ? heliInput : null);
    for (const [id, h] of Object.entries(this.helis)) h.step(dt, c.kind === "heli" && c.id === id ? heliInput : null);
    for(const b of Object.values(this.boats))b.step(dt,c.kind==="boat"&&b===this.boat?input:null);
    for(const [id,p] of Object.entries(this.planes))p.step(dt,c.kind==="plane"&&c.id===id?{forward:input.forward,side:input.side,up:input.jumpHeld,down:input.sprint,brake:input.handbrake&&p.grounded&&input.forward<0}:null);
    if (c.kind === "foot") {
      // Swimming: in the lake, the bay or the river with the water above the waist (the wading floor holds you at the surface).
      // You start swimming at SWIM_DEPTH and stand up again at SWIM_OUT, so the edge doesn't flicker between the two.
      const pl = this.player;
      const wet = inLake(pl.x, pl.z);
      const depth = wet ? Math.max(0, LAKE_Y - pl.y) : 0;
      const bed = LAKE_Y - terrainHeight(pl.x, pl.z);
      const needs = pl.swimming ? SWIM_OUT : SWIM_DEPTH;
      pl.swimming = wet && depth > needs && bed > needs;
      pl.waterDepth = depth;
      pl.step(dt, input);
    }
    else this.syncRider();

    if (this.town || this.cityTown) {
      const obstacles = this.obstacles();
      this.town?.step(dt, obstacles);
      this.cityTown?.step(dt, obstacles);
      for (const t of [this.town, this.cityTown]) for (const a of t?.alarms.splice(0) ?? []) this.events.push({ kind: "police", phase: a.phase });
    }
    // A car driven into the lake sinks; the game tows it out.
    for (const [id, v] of Object.entries(this.vehicles) as [VehicleId, VehicleController][]) {
      const t = v.position;
      if (t.y < LAKE_Y - 1.4 && inLake(t.x, t.z)) this.events.push({ kind: "sunk", id });
    }

    this.world.step(this.queue);
    this.time += dt;

    // Impacts: a fast vehicle knocks over trees and street lights, flattens frames, and keeps most of its speed.
    this.queue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = this.world.getCollider(h1);
      const b = this.world.getCollider(h2);
      if (!a || !b) return;
      const vid = this.vehicleByCollider.get(a.handle) ?? this.vehicleByCollider.get(b.handle);
      if (!vid) return;
      const other = this.vehicleByCollider.has(a.handle) ? b : a;
      const v = this.vehicles[vid]!;
      const pv = v.preVel;
      const speed = Math.hypot(pv.x, pv.z);
      // Your car hit a police cruiser in the traffic: it gives chase.
      const cruiser = this.control.kind === "vehicle" && this.control.id === vid && speed > 1.5 ? (this.town?.carByCollider(other.handle) ?? this.cityTown?.carByCollider(other.handle)) : undefined;
      if (cruiser?.model === "police") (this.town?.cars.includes(cruiser) ? this.town : this.cityTown)!.alarm(cruiser);
      const owner = this.breakables.ownerOf(other);
      const dir = speed > 0.01 ? { x: pv.x / speed, y: 0, z: pv.z / speed } : { x: 1, y: 0, z: 0 };
      if (owner?.kind === "tree") {
        const pole = this.breakables.trees[owner.index]?.variant === 3;
        if (speed >= (pole ? BREAK_SPEED.pole : BREAK_SPEED.tree) && this.breakables.breakTree(owner.index, dir, speed)) v.body.setLinvel({ x: pv.x * (pole ? 0.92 : 0.8), y: pv.y, z: pv.z * (pole ? 0.92 : 0.8) }, true);
      } else if (owner?.kind === "frame" && speed >= BREAK_SPEED.frame) {
        if (this.breakables.breakFrame(owner.lotId, v.position, dir, speed)) v.body.setLinvel({ x: pv.x * 0.7, y: pv.y, z: pv.z * 0.7 }, true);
      } else if (!owner && speed > 9 && (other.collisionGroups() >>> 16) & LAYER.STATIC) {
        this.events.push({ kind: "crash", id: vid, speed });
      }
    });

    // Bodies moved by character controllers break things they run into: a fast jetpack pilot,
    // a helicopter, or Peanut the elephant leaning on a tree.
    const smash = (hits: Collider[], speed: number, threshold: number, dir: Vec3, at: Vec3) => {
      if (speed < threshold) return;
      for (const h of hits) {
        const owner = this.breakables.ownerOf(h);
        if (owner?.kind === "tree") this.breakables.breakTree(owner.index, dir, Math.max(speed, 8));
        else if (owner?.kind === "frame") this.breakables.breakFrame(owner.lotId, at, dir, Math.max(speed, 8));
      }
    };
    if (c.kind === "foot") {
      const p = this.player;
      const sp = Math.hypot(p.vel.x, p.vel.z) || 1;
      smash(
        p.hits.map((h) => h.collider),
        Math.hypot(p.vel.x, p.vel.y, p.vel.z),
        10,
        { x: p.vel.x / sp, y: 0, z: p.vel.z / sp },
        { x: p.x, y: p.y, z: p.z },
      );
      if (p.landedHard) this.events.push({ kind: "landed-hard", x: p.x, z: p.z, speed: p.landedHard });
    } else if (c.kind === "animal") {
      const a = this.animals[c.id]!;
      smash(a.hits, Math.abs(a.speed), a.spec.breaksAt, { x: Math.cos(a.heading), y: 0, z: Math.sin(a.heading) }, { x: a.x, y: a.y, z: a.z });
    } else if (c.kind === "heli" && this.flying()) {
      const h = this.flying()!;
      smash(h.hits, h.preSpeed, 8, { x: Math.cos(h.heading), y: 0, z: Math.sin(h.heading) }, { x: h.x, y: h.y, z: h.z });
    }

    const f = this.focus();
    this.breakables.update(dt, f);
    this.events.push(...this.breakables.events.splice(0));
  }

  /** Things traffic waits for and pedestrians step around: the player and anything nobody is riding. */
  private obstacles(): Obstacle[] {
    const f = this.focus();
    const you = focusThreat(f);
    // On foot, your actual velocity (you can be turning while you walk).
    if (this.control.kind === "foot") {
      you.vx = this.player.vel.x;
      you.vz = this.player.vel.z;
    }
    const out: Obstacle[] = [{ x: f.x, z: f.z, radius: this.control.kind === "foot" ? 0.6 : 2.5, speed: Math.abs(f.speed), threat: you }];
    for (const v of Object.values(this.vehicles)) {
      if (!v || (this.control.kind === "vehicle" && v === this.vehicles[this.control.id])) continue;
      const t = v.position, h = v.heading, sp = v.speed;
      out.push({ x: t.x, z: t.z, radius: 2.4, speed: Math.abs(sp), threat: { x: t.x, y: t.y - v.spec.half[1] - v.spec.wheelRadius, z: t.z, vx: Math.cos(h) * sp, vz: Math.sin(h) * sp, half: v.spec.half[2], long: v.spec.half[0], onFoot: false } });
    }
    return out;
  }

  private syncRider() {
    const c = this.control;
    const p = this.player;
    let src: { x: number; y: number; z: number; heading: number } | null = null;
    if (c.kind === "vehicle") {
      const v = this.vehicles[c.id]!;
      const t = v.position;
      src = { x: t.x, y: Math.max(0, t.y - 1), z: t.z, heading: v.heading };
    } else if (c.kind === "animal") src = this.animals[c.id]!;
    else if (c.kind === "heli" && this.flying()) src = this.flying();
    else if(c.kind==="plane")src=this.planes[c.id];
    else if (c.kind === "boat") src = { x: this.boat.x, y: this.boat.y, z: this.boat.z, heading: this.boat.heading };
    if (src) {
      p.x = src.x;
      p.y = src.y;
      p.z = src.z;
      p.heading = src.heading;
    }
    p.vel = { x: 0, y: 0, z: 0 };
    p.body.setNextKinematicTranslation({ x: p.x, y: -50, z: p.z });
  }

  focus(): Focus {
    const c = this.control;
    const p = this.player;
    const base = { fuel: 0, fuelMax: 0, thrusting: false, control: c };
    if (c.kind === "vehicle") {
      const v = this.vehicles[c.id]!;
      const t = v.position;
      return { ...base, x: t.x, y: t.y - v.spec.half[1] - v.spec.wheelRadius, z: t.z, heading: v.heading, speed: v.speed, vy: v.body.linvel().y, grounded: true };
    }
    if (c.kind === "animal") {
      const a = this.animals[c.id]!;
      return { ...base, x: a.x, y: a.y, z: a.z, heading: a.heading, speed: a.speed, vy: a.vy, grounded: a.grounded };
    }
    if (c.kind === "heli" && this.flying()) {
      const h = this.flying()!;
      return { ...base, x: h.x, y: h.y, z: h.z, heading: h.heading, speed: h.speed, vy: h.vel.y, grounded: h.grounded };
    }
    if(c.kind==="plane"){const a=this.planes[c.id];return {...base,x:a.x,y:a.y,z:a.z,heading:a.heading,speed:a.speed,vy:a.vel.y,grounded:a.grounded};}
    if (c.kind === "boat") {
      const b = this.boat;
      return { ...base, x: b.x, y: b.y, z: b.z, heading: b.heading, speed: b.speed, vy: 0, grounded: true };
    }
    return { x: p.x, y: p.y, z: p.z, heading: p.heading, speed: p.speed, vy: p.vel.y, grounded: p.grounded, fuel: p.jetpack ? p.fuel : 0, fuelMax: p.jetpack ? JETPACK.fuel : 0, thrusting: p.thrusting, control: c };
  }

  // ── Interpolated poses for drawing ────────────────────────────────────

  private snapshot() {
    this.prev.set("player", this.rawPose("player"));
    for (const id of Object.keys(this.animals)) this.prev.set(id, this.rawPose(id));
    for (const id of Object.keys(this.vehicles)) this.prev.set(id, this.rawPose(id));
    if (this.heli) this.prev.set("heli", this.rawPose("heli"));
    for (const id of Object.keys(this.helis)) this.prev.set("heli:" + id, this.rawPose("heli:" + id));
    if (this.boat) this.prev.set("boat", this.rawPose("boat"));
    for(const id of Object.keys(this.boats))this.prev.set("boat:"+id,this.rawPose("boat:"+id));
    for(const id of Object.keys(this.planes))this.prev.set("plane:"+id,this.rawPose("plane:"+id));
  }

  private rawPose(name: string): Pose {
    if (name === "player") return { x: this.player.x, y: this.player.y, z: this.player.z, q: quatFromHeading(this.player.heading) };
    if (name === "heli" && this.heli) return { x: this.heli.x, y: this.heli.y, z: this.heli.z, q: quatFromHeading(this.heli.heading) };
    if (name.startsWith("heli:")) { const h = this.helis[name.slice(5)]; if (h) return { x: h.x, y: h.y, z: h.z, q: quatFromHeading(h.heading) }; }
    if (name === "boat") return { x: this.boat.x, y: this.boat.y, z: this.boat.z, q: quatFromHeading(this.boat.heading) };
    if(name.startsWith("boat:")){const b=this.boats[name.slice(5)];if(b)return {x:b.x,y:b.y,z:b.z,q:quatFromHeading(b.heading)};}
    if(name.startsWith("plane:")){const a=this.planes[name.slice(6) as PlaneId];if(a)return {x:a.x,y:a.y,z:a.z,q:quatFromHeading(a.heading)};}
    const a = this.animals[name as AnimalId];
    if (a) return { x: a.x, y: a.y, z: a.z, q: quatFromHeading(a.heading) };
    const v = this.vehicles[name as VehicleId];
    if (v) {
      const t = v.position;
      return { x: t.x, y: t.y, z: t.z, q: { ...v.rotation } };
    }
    return { x: 0, y: 0, z: 0, q: { x: 0, y: 0, z: 0, w: 1 } };
  }

  /** Pose of "player", an animal, a vehicle or "heli", blended `alpha` of the way from the previous step. */
  pose(name: string, alpha: number): Pose {
    const now = this.rawPose(name);
    const before = this.prev.get(name);
    if (!before) return now;
    return { x: before.x + (now.x - before.x) * alpha, y: before.y + (now.y - before.y) * alpha, z: before.z + (now.z - before.z) * alpha, q: slerp(before.q, now.q, alpha) };
  }

  /** Name of what the player is controlling, for pose() and the camera. */
  focusName(): string {
    const c = this.control;
    return c.kind==="plane"?"plane:"+c.id:c.kind === "vehicle" || c.kind === "animal" ? c.id : c.kind === "heli" ? (c.id ? "heli:" + c.id : "heli") : c.kind === "boat" ? c.kind : "player";
  }

  /** Free distance from `from` toward `to` before hitting solid world (for the camera). */
  cameraRay(from: Vec3, to: Vec3): number {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-3) return len;
    const ray = new this.R.Ray(from, { x: dx / len, y: dy / len, z: dz / len });
    const hit = this.world.castRay(ray, len, true, undefined, groups(LAYER.PLAYER, LAYER.STATIC | LAYER.BREAKABLE));
    return hit ? hit.timeOfImpact : len;
  }
}

function slerp(a: Quat, b: Quat, t: number): Quat {
  let cos = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  let bx = b.x,
    by = b.y,
    bz = b.z,
    bw = b.w;
  if (cos < 0) {
    cos = -cos;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (cos > 0.9995) {
    const r = { x: a.x + (bx - a.x) * t, y: a.y + (by - a.y) * t, z: a.z + (bz - a.z) * t, w: a.w + (bw - a.w) * t };
    const n = Math.hypot(r.x, r.y, r.z, r.w);
    return { x: r.x / n, y: r.y / n, z: r.z / n, w: r.w / n };
  }
  const th = Math.acos(cos);
  const s = Math.sin(th);
  const ka = Math.sin((1 - t) * th) / s;
  const kb = Math.sin(t * th) / s;
  return { x: a.x * ka + bx * kb, y: a.y * ka + by * kb, z: a.z * ka + bz * kb, w: a.w * ka + bw * kb };
}

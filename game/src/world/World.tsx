import { useEffect, useMemo } from "react";
import { DesignedHomes, useDesignedLots } from "./DesignedHomes";
import { DISTRICT_BOUNDS, Streamed } from "./Streamed";
import { buildSite, GrowIn, type DrivewaySpec } from "@/components/viewer/CommunityScene";
import { House3D, useHouseGeometry } from "@/components/viewer/House3D";
import { ViewerContextProvider } from "@/components/viewer/ViewerContext";
import type { Lot } from "@/lib/models/community";
import { placeholderFor } from "@/lib/geometry/placeholderHouse";
import { buildSiteHomes } from "@/lib/geometry/siteGeometry";
import { PLAN_36 } from "@/lib/sample/plan36";
import { houseOffsetOnLot } from "@/lib/viewer/placement";
import { useSimVersion } from "../core/simVersion";
import { concreteSurface, groundAsphalt, groundConcrete, groundGrass, siteHomeMaterial } from "../render/materials";
import { useGame } from "../story/store";
import { CaivanHomes, type HouseState } from "../houses/CaivanHomes";
import { REALISTIC } from "../assets/crowd";
import { buildState, type StageId } from "@/lib/models/construction";
import { Grass } from "./Grass";
import { Landmarks } from "./Landmarks";
import { CAIVAN_RIDGE, collisionBoxes, HERO_LOT_ID, lotById, progressFor } from "./map";
import { Countryside } from "./Countryside";
import { StreetDetails } from "./StreetDetails";
import { COUNTRY_ENDS, RIDGE_BULBS, RIDGE_STREETS } from "./ridgeStreets";
import { Vegetation } from "./Vegetation";
import { CottageScene } from "./Cottage";
import { District } from "./District";
import { StreetLights } from "./StreetLights";
import { Places } from "./Places";
import { LakeScene } from "./LakeScene";
import { OwawaScene } from "./OwawaScene";
import { V6Scene } from "./V6Scene";
import { WildsScene } from "./WildsScene";
import { EastPhase } from "./EastPhase";

/** Lawns, roads, curbs, sidewalks and driveways from Home Studio's community site builder, with PBR surfaces; corners, tapers and paint from StreetDetails. */
function Ground() {
  const site = useMemo(() => {
    const driveways: DrivewaySpec[] = CAIVAN_RIDGE.lots.map((lot) => {
      const g = placeholderFor(lot);
      const off = houseOffsetOnLot(lot, g);
      return { lot, start: [g.garageDoor.x + off[0], g.garageDoor.y + off[2]], startY: 0.05, width: 5.4 };
    });
    // Ring Road is drawn by the campus as one loop; its side streets stop at its edge (campus.ts siteRoads).
    return buildSite({ ...CAIVAN_RIDGE, roads: RIDGE_STREETS }, driveways);
  }, []);
  useEffect(() => () => Object.values(site).forEach((g) => g.dispose()), [site]);
  return (
    <group name="Ground">
      <mesh geometry={site.ground} material={groundGrass()} receiveShadow />
      <mesh geometry={site.asphalt} material={groundAsphalt()} receiveShadow />
      <mesh geometry={site.concrete} material={groundConcrete()} receiveShadow />
      <mesh geometry={site.curb} material={concreteSurface()} receiveShadow />
      <StreetDetails streets={RIDGE_STREETS} roadEnds={COUNTRY_ENDS} bulbs={RIDGE_BULBS} />
    </group>
  );
}

/** Home Studio's build-stage houses for a set of lots, merged into a few draw calls. */
function HomeBatch({ lots, stages, skip, knockedDown = false }: { lots: Lot[]; stages: Record<string, string>; skip?: string; knockedDown?: boolean }) {
  const homes = useMemo(() => buildSiteHomes(lots, progressFor(stages as never), skip), [lots, stages, skip]);
  useEffect(() => () => homes.meshes.forEach((m) => m.geometry.dispose()), [homes]);
  // A knocked-down frame keeps only its dirt pad and floor deck (the walls are loose planks now).
  const deck = knockedDown && lots[0] ? frameDeck(lots[0], stages) : null;
  return (
    <>
      {homes.meshes.map((m) =>
        knockedDown && (m.surface === "lumber" || m.surface === "sheathing") ? null : (
          <mesh key={m.key} geometry={m.geometry} material={siteHomeMaterial(m.surface, m.color)} castShadow receiveShadow />
        ),
      )}
      {deck && (
        <mesh position={deck.position} material={siteHomeMaterial("sheathing")} castShadow receiveShadow>
          <boxGeometry args={deck.size} />
        </mesh>
      )}
    </>
  );
}

/** The floor deck left standing when a frame is knocked down (matches the physics deck collider). */
function frameDeck(lot: Lot, stages: Record<string, string>) {
  const b = collisionBoxes(stages as never).find((x) => x.id === lot.id);
  if (!b) return null;
  return { position: [(b.x0 + b.x1) / 2, 0.15, (b.z0 + b.z1) / 2] as [number, number, number], size: [b.x1 - b.x0, 0.3, b.z1 - b.z0] as [number, number, number] };
}

/** Construction state of a lot's home, as Home Studio's site builder reads it. */
function lotState(lot: Lot, stages: Record<string, StageId>) {
  const stage = stages[lot.id];
  return stage ? buildState({ stage }) : lot.status === "sold" || lot.status === "model-home" ? "complete" : "none";
}

/**
 * Every home at its construction stage. Finished and closed-in homes are
 * realistic Caivan elevations (houses/); excavations, foundations and wood
 * frames stay Home Studio's build-stage models. Wood frames are drawn per lot
 * so a frame knocked flat by a vehicle can disappear (its studs become
 * physics planks) and reappear when the crew re-frames it. `?classic` draws
 * the old massing models everywhere.
 */
function Homes() {
  const stages = useGame((s) => s.stages);
  const heroRevealed = useGame((s) => s.heroRevealed);
  const broken = useSimVersion((s) => s.brokenFrames);
  // The model home, your home and the designer's preview are drawn from their designs (DesignedHomes).
  const designed = useDesignedLots();
  const { solid, frames, caivan } = useMemo(() => {
    const lots = CAIVAN_RIDGE.lots.filter((l) => !designed[l.id]);
    const frames = lots.filter((l) => stages[l.id] === "framing");
    const caivan = new Map<string, HouseState>();
    if (REALISTIC)
      for (const l of lots) {
        if (heroRevealed && l.id === HERO_LOT_ID) continue;
        const st = lotState(l, stages);
        if (st === "complete" || st === "closed-in") caivan.set(l.id, st);
      }
    const solid = lots.filter((l) => stages[l.id] !== "framing" && !caivan.has(l.id));
    return { solid, frames, caivan };
  }, [stages, heroRevealed, designed]);
  return (
    <group name="Homes">
      <HomeBatch lots={solid} stages={stages} skip={heroRevealed ? HERO_LOT_ID : undefined} />
      {frames.map((lot) => (
        <HomeBatch key={lot.id} lots={[lot]} stages={stages} knockedDown={broken.includes(lot.id)} />
      ))}
      {REALISTIC && <CaivanHomes allLots={CAIVAN_RIDGE.lots} states={caivan} />}
    </group>
  );
}

/** The Nguyens' Plan 36 home: Home Studio's full procedural house, revealed at the Grand Opening. */
function HeroHouse() {
  const heroRevealed = useGame((s) => s.heroRevealed);
  const geometry = useHouseGeometry(PLAN_36);
  const lot = lotById(HERO_LOT_ID);
  const offset = useMemo(() => houseOffsetOnLot(lot, geometry), [lot, geometry]);
  return (
    <ViewerContextProvider value={{ projectId: "", interactive: false }}>
      <group position={lot.position} rotation={lot.rotation} name="HeroHouse">
        <GrowIn visible={heroRevealed}>
          <group position={offset}>
            <House3D geometry={geometry} />
          </group>
        </GrowIn>
      </group>
    </ViewerContextProvider>
  );
}

export function World() {
  return (
    <group name="World">
      <Ground />
      <Countryside />
      <Homes />
      <HeroHouse />
      <DesignedHomes />
      <Vegetation />
      <Grass />
      <Landmarks />
      <District />
      <Places />
      <CottageScene />
      <StreetLights />
      <LakeScene />
      {/* Downtown and the south-west woods are drawn only while the camera is in reach (world/Streamed.tsx). */}
      <Streamed bounds={DISTRICT_BOUNDS.downtown}>
        <OwawaScene />
      </Streamed>
      <EastPhase />
      <V6Scene />
      <Streamed bounds={DISTRICT_BOUNDS.woods}>
        <WildsScene />
      </Streamed>
    </group>
  );
}

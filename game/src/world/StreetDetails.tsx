import { useEffect, useMemo } from "react";
import { concreteSurface, groundAsphalt, groundConcrete, roadPaint } from "../render/materials";
import { centreLines, junctionGeometry, type Bulb, type RoadEnd, type Street } from "./streetJunctions";
import { ribbonGeometry, type RibbonDims, type RibbonJunction } from "./streetRibbon";
import type { Point } from "./v6";

/**
 * What the site builder leaves out where streets meet: paved corners, curbs
 * and sidewalks that turn the corner, tapers, and centre lines and stop bars
 * that stop at junctions, turning circles at dead ends (streetJunctions.ts).
 * Drawn at the site's height.
 */
export function StreetDetails({ streets, roadEnds = [], bulbs = [], lines = true, clear = 1.5 }: { streets: Street[]; roadEnds?: RoadEnd[]; bulbs?: Bulb[]; lines?: boolean; clear?: number }) {
  const geo = useMemo(() => ({ ...junctionGeometry(streets, roadEnds, 0.0195, bulbs), ...(lines ? centreLines(streets, streets, 0.028, clear) : { yellow: null, white: null }) }), [streets, roadEnds, bulbs, lines, clear]);
  useEffect(() => () => Object.values(geo).forEach((g) => g?.dispose()), [geo]);
  return (
    <group name="Street details">
      <mesh geometry={geo.asphalt} material={groundAsphalt()} receiveShadow />
      <mesh geometry={geo.curb} material={concreteSurface()} receiveShadow />
      <mesh geometry={geo.walk} material={groundConcrete()} receiveShadow />
      {geo.yellow && <mesh geometry={geo.yellow} material={roadPaint("#e0ad2a")} receiveShadow />}
      {geo.white && <mesh geometry={geo.white} material={roadPaint("#ecebe4")} receiveShadow />}
    </group>
  );
}

/** A street that bends, drawn as one ribbon with its junctions (streetRibbon.ts). */
export function RibbonStreet({ name, points, closed, dims, junctions }: { name: string; points: Point[]; closed: boolean; dims: RibbonDims; junctions: RibbonJunction[] }) {
  const g = useMemo(() => ribbonGeometry(points, closed, dims, junctions), [points, closed, dims, junctions]);
  useEffect(() => () => Object.values(g).forEach((x) => x.dispose()), [g]);
  return (
    <group name={name}>
      <mesh geometry={g.asphalt} material={groundAsphalt()} receiveShadow />
      <mesh geometry={g.curb} material={concreteSurface()} receiveShadow />
      <mesh geometry={g.walk} material={groundConcrete()} receiveShadow />
      <mesh geometry={g.dash} material={roadPaint("#e0ad2a")} receiveShadow />
    </group>
  );
}

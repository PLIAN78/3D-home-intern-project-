import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { House3D, useHouseGeometry } from "@/components/viewer/House3D";
import { ViewerContextProvider } from "@/components/viewer/ViewerContext";
import { houseOffsetOnLot } from "@/lib/viewer/placement";
import { useProjectStore } from "@/stores/projectStore";
import type { Lot } from "@/lib/models/community";
import { designModel, MODEL_HOME_DESIGN, validDesign, type HomeDesign } from "../houses/design";
import { useDesigner, walkInHomes } from "../houses/designer";
import { useGame } from "../story/store";
import { host } from "../core/simHost";
import { lotById, MODEL_HOME_LOT_ID } from "./map";

/**
 * Homes drawn from a design (Home Studio's Plan 36, its front and finishes):
 * the model home on Maple Run, your own home once it's built, and whichever
 * lot the designer is previewing. They are walk-in (houses/design.ts gives
 * the physics their walls), lit inside when you're close.
 */

/** Lots drawn here rather than by the regular homes. */
export function useDesignedLots(): Record<string, HomeDesign> {
  const land = useGame((s) => s.land);
  const home = useGame((s) => s.home);
  const preview = useDesigner((s) => (s.open ? s.lot : null));
  const draft = useDesigner((s) => s.draft);
  return useMemo(() => {
    const out: Record<string, HomeDesign> = {};
    for (const id of Object.keys(walkInHomes({ land, home }))) out[id] = id === MODEL_HOME_LOT_ID ? MODEL_HOME_DESIGN : validDesign(home);
    if (preview) out[preview] = draft;
    return out;
  }, [land, home, preview, draft]);
}

export function DesignedHomes() {
  const lots = useDesignedLots();
  return (
    <group name="Designed homes">
      {Object.entries(lots).map(([id, design]) => (
        <DesignedHome key={id} lot={lotById(id)} design={design} />
      ))}
    </group>
  );
}

/** Two warm ceiling lights inside (plan metres: the great room and the foyer). */
const LIGHTS: [number, number][] = [
  [3, 2.9],
  [8.1, 9.2],
];

function DesignedHome({ lot, design }: { lot: Lot; design: HomeDesign }) {
  const model = designModel(design.front);
  const geometry = useHouseGeometry(model);
  const projectId = `game-home-${lot.id}`;
  useEffect(() => useProjectStore.getState().applySelections(projectId, design.finishes), [projectId, design.finishes]);
  const offset = useMemo(() => houseOffsetOnLot(lot, geometry), [lot, geometry]);
  const mirror = design.garage === "right" ? -1 : 1;
  // Lit inside only when the player is near (each light costs every surface it reaches).
  const [near, setNear] = useState(false);
  const tick = useRef(0);
  useFrame((_, dt) => {
    tick.current += dt;
    if (tick.current < 0.5) return;
    tick.current = 0;
    const p = host.sim?.player;
    const close = !!p && Math.hypot(p.x - lot.position[0], p.z - lot.position[2]) < 24;
    if (close !== near) setNear(close);
  });
  const floorY = model.floors.find((f) => f.id === "ground")?.elevation ?? 0.3;
  return (
    <ViewerContextProvider value={{ projectId, interactive: false }}>
      <group position={lot.position} rotation={lot.rotation} name={`Designed home ${lot.number}`}>
        <group scale={[mirror, 1, 1]}>
          <group position={offset}>
            <House3D geometry={geometry} />
            {near &&
              LIGHTS.map(([x, y], i) => (
                <pointLight key={i} position={[x, floorY + 2.4, y]} intensity={9} distance={11} decay={1.5} color="#fff2df" />
              ))}
          </group>
        </group>
      </group>
    </ViewerContextProvider>
  );
}

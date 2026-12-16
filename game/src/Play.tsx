import { Blueprints, Goats, Npcs, ObjectiveMarker } from "./entities/Npcs";
import { Player } from "./entities/Player";
import { Vehicles } from "./entities/Vehicles";
import { EngineAudio } from "./entities/EngineAudio";
import { Ambience, PlayerSounds } from "./audio/WorldSounds";
import { Town } from "./entities/Town";
import { FollowCamera } from "./render/FollowCamera";
import { Director } from "./story/Director";
import { LoadProbe } from "./ui/Loading";
import { Hud } from "./ui/Hud";
import { FullMap } from "./ui/MapView";
import { PlacePanel } from "./ui/PlacePanels";
import { JobOverlay } from "./ui/WorkGames";
import { V6Panel } from "./ui/V6Panel";
import { HomeDesigner } from "./ui/HomeDesigner";
import { World } from "./world/World";
import { Locals } from "./world/Locals";
import { Greeters } from "./world/Greeters";

/**
 * Everything that only exists once you're playing: the world, its people and
 * vehicles, the camera and story, and the in-game panels. Loaded on its own
 * (App.tsx), so the title screen comes up without waiting for it; the title
 * fetches it in the background.
 */

/** Inside the canvas. Frame order is set by priorities: physics (−30), camera (−20), rules (−10), then drawing. */
export function PlayScene({ loaded }: { loaded: boolean }) {
  return (
    <>
      <World />
      <Npcs />
      <Goats />
      <Blueprints />
      <ObjectiveMarker />
      <Locals />
      <Greeters />
      <Player />
      <Vehicles />
      <Town />
      <FollowCamera />
      <Director />
      <EngineAudio />
      <PlayerSounds />
      <Ambience />
      {!loaded && <LoadProbe />}
    </>
  );
}

/** Over the canvas: the HUD and the in-game panels. */
export function PlayUi() {
  return (
    <>
      <Hud />
      <FullMap />
      <PlacePanel />
      <JobOverlay />
      <V6Panel />
      <HomeDesigner />
    </>
  );
}

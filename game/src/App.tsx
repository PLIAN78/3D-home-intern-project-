import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { AssetSystem } from "./assets/AssetSystem";
import { BENCH, BenchResults, Benchmark, finishBench } from "./assets/Benchmark";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";
import { bindInput } from "./core/input";
import { SoundDirector } from "./audio/WorldSounds";
import { music } from "./audio/music";
import { useAudio } from "./core/audio";
import { PostFX } from "./render/PostFX";
import { useAssetTuning, useQuality } from "./render/quality";
import { useGame } from "./story/store";
import { cheatMatcher } from "./story/economy";
import { DialogBox, Ending, MiniGame, Shop, Title } from "./ui/Overlays";
import { LoadingScreen } from "./ui/Loading";
import { GameEnvironment } from "./world/Environment";
import { sayWelcomeBack, startAutosave } from "./story/save";
import { GALLERY, HouseGallery } from "./houses/Gallery";
import { CreatorStage } from "./ui/CreatorStage";
import { useTitle } from "./ui/titleState";
import { actionKey, isKey, useSettings } from "./core/settings";
import { Settings, useApplySettings } from "./ui/Settings";
import { useV6 } from "./story/v6Store";
import { loadRapier } from "./sim/rapier";
import { useDesigner } from "./houses/designer";

/** Dev builds: the scene and renderer on window.__game, for automated play-tests. */
/** The world and the in-game panels load on their own (Play.tsx); the title fetches them in the background. */
const loadPlay = () => import("./Play");
const PlayScene = lazy(() => loadPlay().then((m) => ({ default: m.PlayScene })));
const PlayUi = lazy(() => loadPlay().then((m) => ({ default: m.PlayUi })));

function exposeScene(state: { scene: THREE.Scene; gl: THREE.WebGLRenderer; camera: THREE.Camera }) {
  if (!import.meta.env.DEV) return;
  const g = (window as unknown as { __game?: Record<string, unknown> }).__game;
  if (g) Object.assign(g, { scene: state.scene, gl: state.gl, camera: state.camera, THREE });
}

export function App() {
  const phase = useGame((s) => s.phase);
  const creator = useTitle((s) => s.creator);
  const toggleHelp = useGame((s) => s.toggleHelp);
  useApplySettings();
  const quality = useQuality();
  const wrap = useRef<HTMLDivElement>(null);
  // The loading screen stands between the title and play, once (not in the benchmark or the gallery).
  const [loaded, setLoaded] = useState(BENCH || GALLERY);

  // Your game saves itself on this device while you play (story/save.ts).
  useEffect(() => startAutosave(), []);
  // Fetch the physics engine and the world while the title screen is up, so Play doesn't wait for them.
  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadRapier();
      void loadPlay();
    }, 1500);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const unbind = bindInput(el);
    const cheat = cheatMatcher();
    const onKey = (e: KeyboardEvent) => {
      if (useGame.getState().phase !== "playing") return;
      // Typing C-A-S-H during play toggles unlimited money. Not listed anywhere in the game.
      if (/^Key[A-Z]$/.test(e.code) && cheat(e.code.slice(3))) {
        useGame.getState().toggleCheat();
        return; // the last letter (H) shouldn't also hide the controls
      }
      if (isKey("help", e.code)) toggleHelp();
      if (isKey("map", e.code)) {
        const g = useGame.getState();
        if (!g.dialog && !g.minigame && !g.shopOpen && !g.panel && !g.job) g.toggleMap();
      }
      if (isKey("mute", e.code)) {
        useAudio.getState().toggleMute();
        useGame.getState().toast(useAudio.getState().muted ? `Sound off (${actionKey("mute")} to turn it back on)` : "Sound on");
      }
      if (isKey("music", e.code)) {
        useAudio.getState().toggleMusic();
        useGame.getState().toast(useAudio.getState().music ? "Music on" : `Music off (${actionKey("music")} to turn it back on)`);
      }
      if (isKey("nextTrack", e.code) && useAudio.getState().music) {
        music.next();
        useGame.getState().toast("Next track");
      }
      if (isKey("graphics", e.code)) {
        const next = useQuality.getState().level === "high" ? "low" : "high";
        useSettings.getState().set({ graphics: next });
        useGame.getState().toast(`Graphics: ${next === "high" ? "high" : "fast"}`);
      }
    };
    // Escape opens settings when nothing else is open (heard before the panels close themselves on it).
    const onEscape = (e: KeyboardEvent) => {
      if (e.code !== "Escape" || useSettings.getState().open) return;
      const g = useGame.getState();
      if (g.dialog || g.minigame || g.shopOpen || g.panel || g.job || g.mapOpen || useV6.getState().panel || useDesigner.getState().open) return;
      if (g.phase === "title" && useTitle.getState().creator) return;
      useSettings.getState().set({ open: true });
      // The panel starts listening at once; this press shouldn't also reach it and close it again.
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onEscape, true);
    window.addEventListener("keydown", onKey);
    return () => {
      unbind();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onEscape, true);
    };
  }, [toggleHelp]);

  const high = quality.level === "high";
  // At the "minimum" step (still under 30 fps on fast graphics) the picture is drawn at 3/4 resolution too.
  const minimum = useAssetTuning((s) => s.step === "minimum");
  return (
    <div className="app">
      <div ref={wrap} className="stage">
        <Canvas
          shadows="soft"
          dpr={high ? [1, 1.75] : minimum ? 0.75 : 1}
          gl={{ antialias: false, powerPreference: "high-performance", toneMapping: THREE.NoToneMapping, stencil: false, logarithmicDepthBuffer: true }}
          camera={{ position: [-190, 8, 18], fov: 55, near: 0.15, far: 6000 }}
          onCreated={exposeScene}
        >
          {/* Drop to fast graphics automatically if the frame rate can't keep up (once loading's stutters are over). */}
          {loaded && <PerformanceMonitor onDecline={() => quality.auto && useQuality.getState().set("low", true)} flipflops={2} />}
          <AssetSystem />
          {BENCH && <Benchmark onDone={finishBench} />}
          <Suspense fallback={null}>
            <GameEnvironment />
            {GALLERY && <HouseGallery />}
            {phase === "title" && creator && <CreatorStage />}
            {phase !== "title" && !GALLERY && <PlayScene loaded={loaded} />}
            <PostFX />
          </Suspense>
        </Canvas>
      </div>
      <SoundDirector />
      {phase !== "title" && (
        <Suspense fallback={null}>
          <PlayUi />
        </Suspense>
      )}
      <DialogBox />
      <MiniGame />
      <Shop />
      <Ending />
      {phase === "title" && !BENCH && !GALLERY && <Title />}
      {phase !== "title" && !loaded && <LoadingScreen onDone={() => { setLoaded(true); sayWelcomeBack(); }} />}
      <Settings />
      <BenchResults />
    </div>
  );
}

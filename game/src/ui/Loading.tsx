import { useEffect, useRef, useState } from "react";
import { actionKey } from "../core/settings";
import { useFrame } from "@react-three/fiber";
import { loadingStatus, type LoadKind } from "../assets/loader";
import { releaseAll } from "../core/input";
import { startTrack, stepTrack } from "./loadingProgress";
import { Scenery } from "./Scenery";

/** Frames the world has drawn since it was put in the scene (the loading screen waits for a few). */
let frames = 0;

/** Sits in the world's Suspense boundary and counts its frames once it's there. */
export function LoadProbe() {
  useEffect(() => {
    frames = 0;
  }, []);
  useFrame(() => {
    frames++;
  });
  return null;
}

const LABEL: Record<LoadKind, string> = {
  textures: "Loading homes, roads and trees",
  people: "Loading people",
  vehicles: "Loading cars",
  animals: "Loading animals",
};

/** Loading tips, with the keys the player has chosen. */
const TIPS: (() => string)[] = [
  () => `Hold ${actionKey("sprint")} to run.`,
  () => `Walk up to someone and press ${actionKey("use")} to talk.`,
  () => `Press ${actionKey("enter")} next to a car to get in, and again to get out.`,
  () => `Press ${actionKey("map")} for the map, and click on it to drop a pin.`,
  () => "People with a teal ! over their head have a job for you.",
  () => "A gold coin over someone's head means a shop: talk to them to buy. A blue coin is a station.",
  () => "Your game saves itself on this device. Pick it up again with Continue on the title screen.",
  () => "Keys 1 to 6 pick your gear.",
  () => `Press ${actionKey("graphics")} to switch between high and fast graphics.`,
  () => `Press ${actionKey("help")} to hide the list of controls.`,
  () => `Press ${actionKey("mute")} to turn the sound off, ${actionKey("music")} for the music and ${actionKey("nextTrack")} for the next track.`,
  () => "Press Escape for settings: keys, text size, sound captions and more.",
];

/** Offered after this long (s): start before everything near you has loaded. */
const SKIP_AFTER = 10;
const TIP_EVERY = 6;

/**
 * The loading screen, between the title and the first frame of play: the
 * title's drifting scenes carry on behind the wordmark, a gold bar along the
 * bottom fills as the textures and the models around you arrive, and the
 * screen fades away onto Caivan Ridge.
 */
export function LoadingScreen({ onDone }: { onDone: () => void }) {
  const [view, setView] = useState<{ progress: number; kind: LoadKind | null; ready: boolean; skip: boolean }>({ progress: 0, kind: null, ready: false, skip: false });
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));
  const [opening, setOpening] = useState(false);
  const force = useRef(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  // Track the loads; when the world is ready, open the doors.
  useEffect(() => {
    const now = () => performance.now() / 1000;
    const track = startTrack(now(), loadingStatus().finished);
    let finish = 0;
    const id = window.setInterval(() => {
      const status = loadingStatus();
      const step = stepTrack(track, status, frames, now());
      const ready = step.ready || force.current;
      setView({ progress: ready ? 1 : step.progress, kind: status.kind, ready, skip: now() - track.start >= SKIP_AFTER });
      if (!ready) return;
      window.clearInterval(id);
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // The bar fills, a beat at 100%, then the doors open; the game takes over once they're gone.
      finish = window.setTimeout(() => {
        setOpening(true);
        finish = window.setTimeout(() => {
          releaseAll();
          done.current();
        }, still ? 300 : 900);
      }, 500);
    }, 100);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(finish);
    };
  }, []);

  // A new tip every few seconds.
  useEffect(() => {
    const id = window.setInterval(() => setTip((t) => (t + 1) % TIPS.length), TIP_EVERY * 1000);
    return () => window.clearInterval(id);
  }, []);

  // Keys don't reach the game behind the screen (it would walk off unseen); the buttons here still work.
  useEffect(() => {
    const block = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLButtonElement && (e.code === "Enter" || e.code === "Space" || e.code === "Tab")) return;
      e.stopPropagation();
    };
    window.addEventListener("keydown", block, true);
    return () => window.removeEventListener("keydown", block, true);
  }, []);

  const pct = Math.round(view.progress * 100);
  const label = view.ready ? "Ready" : view.kind ? LABEL[view.kind] : "Setting up Caivan Ridge";
  return (
    <div className={`load-screen${opening ? " opening" : ""}`} aria-busy={!view.ready}>
      <Scenery />
      <div className="load-main">
        <h1 className="wordmark">
          <span className="wm-caivan">Caivan</span>
          <span className="wm-go">Go</span>
        </h1>
      </div>
      <div className="load-tip">
        <p className="load-tip-label">Tip</p>
        <p key={tip} className="load-tip-text">
          {TIPS[tip]()}
        </p>
      </div>
      <div className="load-copy">
        <p className="load-status">
          <span role="status">{label}</span>
          <span className="load-pct" aria-hidden="true">
            {pct}%
          </span>
        </p>
        {view.skip && !view.ready && (
          <p className="load-skip">
            <button onClick={() => (force.current = true)}>Start now</button>
            <span>The rest loads as you play.</span>
          </p>
        )}
      </div>
      <div className="load-bar" role="progressbar" aria-label="Loading the game" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ transform: `scaleX(${view.progress})` }} />
      </div>
    </div>
  );
}

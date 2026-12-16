import { create } from "zustand";
import { runtime } from "../core/runtime";
import { PEN } from "../world/map";
import { terrainHeight } from "../world/terrain";
import type { Outfit } from "../models/human";
import { lookOf, validLook } from "./looks";
import { useGame, type GameState } from "./store";
import { useV6 } from "./v6Store";

/**
 * Your name and your saved game, on this device (no accounts). The name is
 * asked for on the title screen and used in the HUD and by the people you
 * meet; the game saves itself every few seconds while you play (and when you
 * leave the page), so "Continue" picks up where you left off: your money and
 * bank, gear, missions, homes built, side jobs, and where you were standing.
 * The rail, university and Owawa progress was already kept (v6Store).
 */
const PROFILE_KEY = "caivan-profile";
const SAVE_KEY = "caivan-save";
const SAVE_VERSION = 1;
/** Used until you give a name. */
export const DEFAULT_NAME = "Builder";
export const NAME_MAX = 18;

/** The parts of the game state that make up your progress (not dialogs, panels or toasts). */
const KEPT = [
  "cash", "earned", "owned", "mode", "progress", "stages", "heroRevealed", "blueprints", "goatsHome", "metGail",
  "elephant", "deliveries", "car", "unlimited", "account", "outfit", "office", "elias", "coop", "land", "home", "talked", "pin",
] as const satisfies readonly (keyof GameState)[];
type Kept = Pick<GameState, (typeof KEPT)[number]>;

export interface SaveFile {
  version: number;
  savedAt: number;
  name: string;
  state: Kept;
  /** Where you were (on the ground), and which way you faced. */
  at: { x: number; z: number; heading: number } | null;
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
function read<T>(key: string): T | null {
  try {
    const raw = storage()?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked (private browsing): play on without saving.
  }
}

/** A name as stored: trimmed, single-spaced, no more than NAME_MAX characters. */
export const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);

interface Profile {
  name: string | null;
  /** The look made in the character creator (null: never made one). */
  look: Outfit | null;
}
const stored = read<Partial<Profile>>(PROFILE_KEY);

/** The name and look, for the HUD, the title screen and dialogs. */
export const useProfile = create<Profile & { setName: (name: string) => void; setLook: (look: Outfit) => void }>((set, get) => ({
  name: stored?.name ?? null,
  look: validLook(stored?.look) ? stored.look : null,
  setName: (raw) => {
    const name = cleanName(raw) || DEFAULT_NAME;
    write(PROFILE_KEY, { name, look: get().look });
    set({ name });
  },
  setLook: (raw) => {
    const look = lookOf(raw);
    write(PROFILE_KEY, { name: get().name, look });
    set({ look });
    // A saved game picks up the new look too (Continue shows it).
    const save = readSave();
    if (save) write(SAVE_KEY, { ...save, state: { ...save.state, outfit: look } });
  },
}));
export const playerName = () => useProfile.getState().name ?? DEFAULT_NAME;

/** The saved game on this device, if there is one. */
export function readSave(): SaveFile | null {
  const s = read<SaveFile>(SAVE_KEY);
  return s && s.version === SAVE_VERSION && s.state ? s : null;
}

/** Where to resume: only a spot on the ground (not a roof, a bridge deck, the air or a building's upper floor). */
let lastGround: SaveFile["at"] = null;

/** Saves now (only while playing). */
export function saveNow() {
  const g = useGame.getState();
  if (g.phase !== "playing" && g.phase !== "ending") return;
  const b = runtime.body, v = useV6.getState();
  if (v.ride === null && !v.interior && Number.isFinite(b.x) && Math.abs(b.y - terrainHeight(b.x, b.z)) < 1.5 && b.control.kind !== "heli" && b.control.kind !== "boat" && b.control.kind !== "plane")
    lastGround = { x: b.x, z: b.z, heading: b.heading };
  const state = Object.fromEntries(KEPT.map((k) => [k, g[k]])) as Kept;
  write(SAVE_KEY, { version: SAVE_VERSION, savedAt: Date.now(), name: playerName(), state, at: lastGround ?? readSave()?.at ?? null } satisfies SaveFile);
}

/** Saves every few seconds and when the page is hidden or closed. Returns a stop function. */
export function startAutosave(every = 5000) {
  const id = window.setInterval(saveNow, every);
  const onHide = () => document.visibilityState === "hidden" && saveNow();
  window.addEventListener("pagehide", saveNow);
  document.addEventListener("visibilitychange", onHide);
  return () => {
    window.clearInterval(id);
    window.removeEventListener("pagehide", saveNow);
    document.removeEventListener("visibilitychange", onHide);
  };
}

/** Picks up the saved game: progress restored, goats back in the pen, you where you left off. */
export function continueGame() {
  const save = readSave();
  if (!save) return startFresh();
  lastGround = save.at;
  useGame.getState().start();
  const s = save.state;
  useGame.setState({
    ...s,
    // Timers ran on the last session's clock: they start again from now.
    account: { ...s.account, lastInterest: 0 },
    land: { ...s.land, since: 0 },
    rentLast: 0,
    // The physics picks up the homes' building stages.
    stagesVersion: Date.now(),
    showHelp: false,
  });
  // Goats you already brought home are in Gail's pen.
  runtime.goats.forEach((goat, i) => {
    if (!s.goatsHome.includes(goat.id)) return;
    const x = PEN.centre[0] + (i - 1) * 4, z = PEN.centre[1] + (i % 2 ? 3 : -3);
    Object.assign(goat, { home: true, following: false, x, z, tx: x, tz: z });
  });
  if (save.at) {
    runtime.resume = save.at;
    runtime.body = { ...runtime.body, x: save.at.x, z: save.at.z, heading: save.at.heading };
    runtime.cameraYaw = save.at.heading;
  }
  welcome = `Welcome back, ${playerName()}. Picking up where you left off.`;
}

/** Said once you're in (after the loading screen), so it isn't missed. */
let welcome: string | null = null;
export function sayWelcomeBack() {
  if (welcome) useGame.getState().toast(welcome);
  welcome = null;
}

/** Starts over: the saved game and the rail, university and Owawa progress are wiped (your name stays). */
export function newGame() {
  lastGround = null;
  try {
    storage()?.removeItem(SAVE_KEY);
  } catch {
    // Nothing to remove.
  }
  useV6.setState({ lessons: [], coops: {}, loanVisit: "none", condo: false, workSeconds: 0, rentSeconds: 0, gig: null, gigsDone: [], mallVisits: [], chopped: 0, investments: 0, panel: null, ride: null, interior: null });
  startFresh();
}

/** A new day one, dressed in the look from the character creator (if you made one). */
export function startFresh() {
  useGame.getState().start();
  const look = useProfile.getState().look;
  if (look) useGame.setState({ outfit: lookOf(look) });
}

/** The look to start the character creator from: your saved game's, else the one you made, else the default. */
export function currentLook(): Outfit {
  const saved = readSave()?.state.outfit;
  return lookOf(validLook(saved) ? saved : (useProfile.getState().look ?? useGame.getState().outfit));
}

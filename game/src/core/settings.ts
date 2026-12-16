import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Player settings, remembered on this device: graphics, the keys for each
 * action, camera feel and accessibility (text size, sound captions,
 * colour-blind-safe map markers, reduced motion). Volume lives with the
 * mixer in core/audio.ts.
 */

export type Action =
  | "forward" | "back" | "left" | "right" | "jump" | "sprint"
  | "use" | "enter"
  | "lookLeft" | "lookRight" | "lookUp" | "lookDown"
  | "map" | "help" | "graphics" | "mute" | "music" | "nextTrack";

export const ACTIONS: { id: Action; label: string; group: "Move" | "Look" | "Do" | "Menus" }[] = [
  { id: "forward", label: "Forward", group: "Move" },
  { id: "back", label: "Back", group: "Move" },
  { id: "left", label: "Left", group: "Move" },
  { id: "right", label: "Right", group: "Move" },
  { id: "jump", label: "Jump, thrust, handbrake", group: "Move" },
  { id: "sprint", label: "Sprint, gallop, descend", group: "Move" },
  { id: "use", label: "Talk or use", group: "Do" },
  { id: "enter", label: "Get in or out", group: "Do" },
  { id: "lookLeft", label: "Look left", group: "Look" },
  { id: "lookRight", label: "Look right", group: "Look" },
  { id: "lookUp", label: "Look up", group: "Look" },
  { id: "lookDown", label: "Look down", group: "Look" },
  { id: "map", label: "Map", group: "Menus" },
  { id: "help", label: "Show or hide controls", group: "Menus" },
  { id: "graphics", label: "Switch graphics", group: "Menus" },
  { id: "mute", label: "Sound on or off", group: "Menus" },
  { id: "music", label: "Music on or off", group: "Menus" },
  { id: "nextTrack", label: "Next track", group: "Menus" },
];

export const DEFAULT_KEYS: Record<Action, string> = {
  forward: "KeyW", back: "KeyS", left: "KeyA", right: "KeyD", jump: "Space", sprint: "ShiftLeft",
  use: "KeyE", enter: "KeyF",
  lookLeft: "ArrowLeft", lookRight: "ArrowRight", lookUp: "ArrowUp", lookDown: "ArrowDown",
  map: "KeyM", help: "KeyH", graphics: "KeyG", mute: "KeyV", music: "KeyB", nextTrack: "KeyN",
};

/** Keys that can't be given to an action: Escape opens settings, 1–9 call your gear, and the system keys can swallow other keys' releases. */
export function canBind(code: string) {
  return !/^(Escape|Digit[1-9]|Meta|OS|Alt|Control|ContextMenu|Tab|F\d+)/.test(code);
}

/** How a key code reads on a key cap: KeyW → W, ArrowUp → ↑, ShiftLeft → Shift. */
export function keyLabel(code: string) {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return `Num ${code.slice(6)}`;
  const named: Record<string, string> = {
    ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", ShiftLeft: "Shift", ShiftRight: "Shift",
    Space: "Space", Enter: "Enter", Backspace: "Backspace", CapsLock: "Caps Lock", Comma: ",", Period: ".",
    Slash: "/", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Minus: "-",
    Equal: "=", Backquote: "`", NumpadEnter: "Num Enter", NumpadAdd: "Num +", NumpadSubtract: "Num -",
  };
  return named[code] ?? code;
}

export type GraphicsChoice = "auto" | "high" | "low";
export const TEXT_SIZES = [
  { value: 1, label: "Normal" },
  { value: 1.15, label: "Large" },
  { value: 1.3, label: "Larger" },
] as const;
export type SettingsTab = "graphics" | "sound" | "controls" | "access";

interface Settings {
  graphics: GraphicsChoice;
  keys: Record<Action, string>;
  /** Camera turn speed for the mouse, 0.5–2 (1 = as before). */
  lookSpeed: number;
  invertY: boolean;
  /** UI text scale: 1, 1.15 or 1.3. */
  textSize: number;
  /** Show a caption when something important makes a sound. */
  captions: boolean;
  /** Map markers in colours that stay distinct for colour-blind players. */
  safeColours: boolean;
  /** No camera shake, drifting backgrounds or bouncing panels. */
  reducedMotion: boolean;
  /** The settings panel (not remembered). */
  open: boolean;
  tab: SettingsTab;
  set: (patch: Partial<Omit<Settings, "set" | "bind" | "resetKeys" | "keys">>) => void;
  /** Give an action a key; the action that had it takes this one's old key. */
  bind: (action: Action, code: string) => void;
  resetKeys: () => void;
}

const prefersReducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export const useSettings = create<Settings>()(
  persist(
    (set, get) => ({
      graphics: "auto",
      keys: { ...DEFAULT_KEYS },
      lookSpeed: 1,
      invertY: false,
      textSize: 1,
      captions: false,
      safeColours: false,
      reducedMotion: prefersReducedMotion(),
      open: false,
      tab: "graphics",
      set: (patch) => set(patch),
      bind: (action, code) => {
        if (!canBind(code)) return;
        const keys = { ...get().keys };
        const old = keys[action];
        for (const a of Object.keys(keys) as Action[]) if (a !== action && sameKey(keys[a], code)) keys[a] = old;
        keys[action] = code;
        set({ keys });
      },
      resetKeys: () => set({ keys: { ...DEFAULT_KEYS } }),
    }),
    {
      name: "caivan-settings",
      version: 1,
      partialize: (s) => ({ graphics: s.graphics, keys: s.keys, lookSpeed: s.lookSpeed, invertY: s.invertY, textSize: s.textSize, captions: s.captions, safeColours: s.safeColours, reducedMotion: s.reducedMotion }),
      // A saved set from before an action existed gets that action's default key.
      merge: (saved, current) => {
        const s = (saved ?? {}) as Partial<Settings>;
        return { ...current, ...s, keys: { ...DEFAULT_KEYS, ...(s.keys ?? {}) } };
      },
    },
  ),
);

/** Left and right Shift count as one key. */
function sameKey(a: string, b: string) {
  return a === b || (a.startsWith("Shift") && b.startsWith("Shift"));
}

/** The key code bound to an action now. */
export const keyFor = (a: Action) => useSettings.getState().keys[a];

/** Whether a key event's code is the one bound to this action. */
export const isKey = (a: Action, code: string) => sameKey(keyFor(a), code);

/** The key cap text for an action, for prompts and help. */
export const actionKey = (a: Action) => keyLabel(keyFor(a));

import type { SimInput } from "../sim/simulation";
import { keyFor, type Action } from "./settings";

/**
 * Keyboard and mouse state. By default WASD moves (or drives), Space jumps /
 * thrusts the jetpack / handbrake, Shift sprints, E talks or uses, F gets in
 * and out, 1–9 call your gear, M opens the map, arrow keys or mouse drag turn
 * the camera, wheel zooms. Every action's key can be changed in settings.
 */

const held = new Set<string>();
const pressed = new Set<string>();
export const mouse = { dx: 0, dy: 0, wheel: 0, dragging: false, lastMove: 0 };

const GAME_KEYS = new Set(["Space", "ShiftLeft", "ShiftRight", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
/** Actions whose keys the page shouldn't also use (scrolling, typing into the page). */
const MOVE_ACTIONS: Action[] = ["forward", "back", "left", "right", "jump", "sprint", "lookLeft", "lookRight", "lookUp", "lookDown"];

export function isHeld(code: string) {
  return held.has(code);
}

/** True once per key press (cleared by `endFrame`). */
export function wasPressed(code: string) {
  return pressed.has(code);
}

/** The codes that count for an action: its key, and either Shift for a Shift key. */
function codes(a: Action): string[] {
  const c = keyFor(a);
  return c.startsWith("Shift") ? ["ShiftLeft", "ShiftRight"] : [c];
}

/** The action's key is down. */
export function actionHeld(a: Action) {
  return codes(a).some((c) => held.has(c));
}

/** The action's key was pressed this frame. */
export function actionPressed(a: Action) {
  return codes(a).some((c) => pressed.has(c));
}

/** Keys a browser or the system can swallow the release of: while one is down, the others' key-ups may never arrive. */
const SHORTCUT_KEYS = new Set(["MetaLeft", "MetaRight", "OSLeft", "OSRight", "AltLeft", "AltRight", "ControlLeft", "ControlRight", "ContextMenu"]);

export function endFrame() {
  // The page lost the keyboard (another window, the browser's own UI, an embedded frame) without a blur
  // event: let go of everything, or a key whose release we never saw keeps walking you.
  if (held.size && typeof document !== "undefined" && !document.hasFocus()) held.clear();
  pressed.clear();
  mouse.dx = 0;
  mouse.dy = 0;
  mouse.wheel = 0;
}

export function releaseAll() {
  held.clear();
  pressed.clear();
}

/** This frame's controls for whatever the player is moving (on foot, driving or riding). */
export function simInput(cameraYaw: number): SimInput {
  const f = (actionHeld("forward") ? 1 : 0) - (actionHeld("back") ? 1 : 0);
  const s = (actionHeld("right") ? 1 : 0) - (actionHeld("left") ? 1 : 0);
  return {
    forward: f,
    side: s,
    jump: actionPressed("jump"),
    jumpHeld: actionHeld("jump"),
    handbrake: actionHeld("jump"),
    sprint: actionHeld("sprint"),
    cameraYaw,
  };
}

/** Camera turn from arrow keys (rad/s units, −1…1). */
export function cameraKeys() {
  return { yaw: (actionHeld("lookRight") ? 1 : 0) - (actionHeld("lookLeft") ? 1 : 0), pitch: (actionHeld("lookUp") ? 1 : 0) - (actionHeld("lookDown") ? 1 : 0) };
}

export function bindInput(canvas: HTMLElement) {
  const down = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    // Shortcuts (Ctrl, Alt, the Windows or Command key): the system may eat the other keys' key-ups
    // (on a Mac, none arrive while Command is down), so stop moving rather than risk a stuck key.
    if (SHORTCUT_KEYS.has(e.code)) {
      held.clear();
      return;
    }
    // A fresh press (not keyboard auto-repeat) counts once, even if a key-up was ever missed.
    if (!e.repeat) pressed.add(e.code);
    held.add(e.code);
    if (GAME_KEYS.has(e.code) || MOVE_ACTIONS.some((a) => codes(a).includes(e.code))) e.preventDefault();
  };
  const up = (e: KeyboardEvent) => {
    if (SHORTCUT_KEYS.has(e.code)) held.clear();
    else held.delete(e.code);
  };
  const blur = () => releaseAll();
  const hidden = () => document.visibilityState === "hidden" && releaseAll();
  // Typing in a text box, or the right-click menu, takes the keyboard too.
  const focusIn = (e: FocusEvent) => (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) && releaseAll();
  const mdown = (e: PointerEvent) => {
    mouse.dragging = true;
    canvas.setPointerCapture?.(e.pointerId);
  };
  const mup = () => {
    mouse.dragging = false;
  };
  const mmove = (e: PointerEvent) => {
    // A release that happened outside the page (or after the capture was lost) leaves no pointerup.
    if (mouse.dragging && e.buttons === 0 && e.pointerType === "mouse") mouse.dragging = false;
    if (!mouse.dragging && document.pointerLockElement !== canvas) return;
    mouse.dx += e.movementX;
    mouse.dy += e.movementY;
    mouse.lastMove = performance.now();
  };
  const wheel = (e: WheelEvent) => {
    mouse.wheel += Math.sign(e.deltaY);
    e.preventDefault();
  };
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", blur);
  window.addEventListener("pagehide", blur);
  window.addEventListener("contextmenu", blur);
  document.addEventListener("visibilitychange", hidden);
  document.addEventListener("focusin", focusIn);
  canvas.addEventListener("pointerdown", mdown);
  window.addEventListener("pointerup", mup);
  window.addEventListener("pointermove", mmove);
  canvas.addEventListener("wheel", wheel, { passive: false });
  return () => {
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", blur);
    window.removeEventListener("pagehide", blur);
    window.removeEventListener("contextmenu", blur);
    document.removeEventListener("visibilitychange", hidden);
    document.removeEventListener("focusin", focusIn);
    canvas.removeEventListener("pointerdown", mdown);
    window.removeEventListener("pointerup", mup);
    window.removeEventListener("pointermove", mmove);
    canvas.removeEventListener("wheel", wheel);
  };
}

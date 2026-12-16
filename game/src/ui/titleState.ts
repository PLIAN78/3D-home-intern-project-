import { create } from "zustand";

/**
 * The title screen's state, shared by its page (ui/Overlays.tsx Title, ui/Creator.tsx)
 * and the 3D stage behind it (ui/CreatorStage.tsx): whether the character
 * creator is open, and for what ("new": a new game, played from it; "edit":
 * changing your look for a saved game).
 */
export type CreatorMode = "new" | "edit";
export const useTitle = create<{ creator: CreatorMode | null; open: (mode: CreatorMode) => void; close: () => void }>((set) => ({
  creator: null,
  open: (mode) => set({ creator: mode }),
  close: () => set({ creator: null }),
}));

/**
 * The creator's turntable, read by the 3D stage every frame (no re-renders):
 * the character's turn (radians: it sways gently to show you from both sides
 * until you drag it round yourself), how close the camera is (0: the whole
 * body, 1: head and shoulders), and when the hello wave ends.
 */
export const turntable = { yaw: 0, sway: true, zoom: 0, dragging: false, waveUntil: 0 };

import { create } from "zustand";
import { DEFAULT_DESIGN, MODEL_HOME_DESIGN, validDesign, type HomeDesign } from "./design";
import { MODEL_HOME_LOT_ID } from "../world/map";
import { useGame } from "../story/store";

/**
 * The home designer panel: which lot it previews on (your land, or the model
 * home), and the design being edited. The lot shows the draft live while the
 * panel is open, and the camera looks at it.
 */
export interface DesignerState {
  open: boolean;
  /** "own": your land; "model": trying ideas on the model home. */
  mode: "own" | "model";
  lot: string | null;
  draft: HomeDesign;
  openFor: (mode: "own" | "model") => void;
  setDraft: (patch: Partial<HomeDesign>) => void;
  /** Keep the draft as your home's design (your land only). */
  save: () => void;
  close: () => void;
}

export const useDesigner = create<DesignerState>()((set, get) => ({
  open: false,
  mode: "own",
  lot: null,
  draft: DEFAULT_DESIGN,
  openFor: (mode) => {
    const g = useGame.getState();
    if (mode === "own" && !g.land.lot) return;
    const start = mode === "own" ? validDesign(g.home ?? DEFAULT_DESIGN) : g.home ? validDesign(g.home) : MODEL_HOME_DESIGN;
    set({ open: true, mode, lot: mode === "own" ? g.land.lot : MODEL_HOME_LOT_ID, draft: start });
    g.setPrompt(null);
  },
  setDraft: (patch) => set({ draft: { ...get().draft, ...patch } }),
  save: () => {
    const g = useGame.getState();
    if (!g.land.lot) return;
    g.setHome(get().draft);
  },
  close: () => set({ open: false }),
}));

/** The walk-in homes' garage sides, for the physics: the model home, and your home once it's finished. */
export function walkInHomes(g: { land: { lot: string | null; step: string }; home: HomeDesign | null }): Record<string, HomeDesign["garage"]> {
  const out: Record<string, HomeDesign["garage"]> = { [MODEL_HOME_LOT_ID]: MODEL_HOME_DESIGN.garage };
  if (g.land.lot && g.land.step === "done") out[g.land.lot] = validDesign(g.home).garage;
  return out;
}

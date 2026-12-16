import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Outfit } from "../models/human";
import { HAIR, HATS, hatIndex, PANTS, randomLook, SHIRTS, SHOES, SKIN, VEST } from "../story/looks";
import { currentLook, DEFAULT_NAME, NAME_MAX, newGame, startFresh, useProfile } from "../story/save";
import { useGame } from "../story/store";
import { ArrowIcon, ChevronIcon, MinusIcon, PlusIcon, ShuffleIcon, UndoIcon } from "./icons";
import { turntable, type CreatorMode } from "./titleState";

type Tab = "body" | "hair" | "outfit" | "gear";
const TABS: { id: Tab; label: string }[] = [
  { id: "body", label: "Body" },
  { id: "hair", label: "Hair" },
  { id: "outfit", label: "Outfit" },
  { id: "gear", label: "Gear" },
];

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="creator-row">
      <div className="creator-label">{label}</div>
      {children}
    </div>
  );
}

function Swatches({ label, colors, value, onPick }: { label: string; colors: string[]; value: string | undefined; onPick: (c: string) => void }) {
  return (
    <Row label={label}>
      <div className="creator-swatches" role="radiogroup" aria-label={label}>
        {colors.map((c) => (
          <button key={c} role="radio" aria-checked={value === c} aria-label={c} className={value === c ? "on" : undefined} style={{ background: c }} onClick={() => onPick(c)} />
        ))}
      </div>
    </Row>
  );
}

/** ‹ value › : steps through a short list of options. */
function Stepper({ label, options, index, onStep }: { label: string; options: string[]; index: number; onStep: (i: number) => void }) {
  const n = options.length;
  return (
    <div className="creator-stepper">
      <div className="creator-label">{label}</div>
      <button aria-label={`Previous ${label.toLowerCase()}`} onClick={() => onStep((index - 1 + n) % n)}>
        <ChevronIcon dir="left" />
      </button>
      <output aria-live="polite">{options[index]}</output>
      <button aria-label={`Next ${label.toLowerCase()}`} onClick={() => onStep((index + 1) % n)}>
        <ChevronIcon />
      </button>
    </div>
  );
}

/**
 * Create your character (after Enter on the title, or "Change name or look"):
 * your look on a turntable on the left (ui/CreatorStage.tsx draws it in the
 * game's canvas), the choices on the right in tabs, your name, and Play.
 * The look is free here; later, Northline Outfitters sells changes.
 */
export function Creator({ mode, hasSave, onBack }: { mode: CreatorMode; hasSave: boolean; onBack: () => void }) {
  const name = useProfile((s) => s.name);
  const setName = useProfile((s) => s.setName);
  const setLook = useProfile((s) => s.setLook);
  const outfit = useGame((s) => s.outfit);
  const [draftName, setDraftName] = useState(name ?? "");
  const [tab, setTab] = useState<Tab>("body");
  const [undo, setUndo] = useState<Outfit[]>([]);
  const drag = useRef<{ x: number; yaw: number } | null>(null);

  // Start from the look you have (or made last time); wave hello.
  useEffect(() => {
    useGame.setState({ outfit: currentLook() });
    turntable.zoom = 0;
    turntable.yaw = 0;
    turntable.sway = true;
    turntable.waveUntil = performance.now() + 2600;
  }, []);

  const change = (patch: Partial<Outfit>) => {
    setUndo((u) => [...u.slice(-30), outfit]);
    useGame.setState({ outfit: { ...outfit, ...patch } });
  };
  const back = () => {
    if (!undo.length) return;
    useGame.setState({ outfit: undo[undo.length - 1] });
    setUndo((u) => u.slice(0, -1));
  };
  const finish = () => {
    setName(draftName || name || DEFAULT_NAME);
    setLook(useGame.getState().outfit);
    if (mode === "edit") return onBack();
    onBack();
    // Starting over from the title erases the saved game; otherwise this is your first day.
    if (hasSave) newGame();
    else startFresh();
  };
  const hat = hatIndex(outfit);

  return (
    <div className="creator" role="dialog" aria-label={mode === "edit" ? "Change your name or look" : "Create your character"}>
      <div
        className="creator-stage"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, yaw: turntable.yaw };
          turntable.dragging = true;
          turntable.sway = false;
        }}
        onPointerMove={(e) => {
          if (drag.current) turntable.yaw = drag.current.yaw + (e.clientX - drag.current.x) * 0.012;
        }}
        onPointerUp={() => {
          drag.current = null;
          turntable.dragging = false;
        }}
        onPointerCancel={() => {
          drag.current = null;
          turntable.dragging = false;
        }}
        onWheel={(e) => (turntable.zoom = e.deltaY < 0 ? 1 : 0)}
      >
        <p className="creator-place">Caivan Go</p>
        <div className="creator-tools">
          <button aria-label="Undo" title="Undo" disabled={!undo.length} onClick={back}>
            <UndoIcon size={18} />
          </button>
          <button aria-label="Random look" title="Random look" onClick={() => change(randomLook())}>
            <ShuffleIcon size={18} />
          </button>
        </div>
        <div className="creator-zoom">
          <button aria-label="Show your whole body" title="Whole body" onClick={() => (turntable.zoom = 0)}>
            <MinusIcon size={18} />
          </button>
          <span>Drag to turn</span>
          <button aria-label="Close-up of your face" title="Close-up" onClick={() => (turntable.zoom = 1)}>
            <PlusIcon size={18} />
          </button>
        </div>
      </div>

      <aside className="creator-panel">
        <h2 className="creator-title">{mode === "edit" ? "Your character" : "Create your character"}</h2>
        <div className="creator-tabs" role="tablist" aria-label="What to change">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : undefined} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="creator-fields" role="tabpanel">
          {tab === "body" && <Swatches label="Skin tone" colors={SKIN} value={outfit.skin} onPick={(c) => change({ skin: c })} />}
          {tab === "hair" && (
            <>
              <Stepper label="Hairstyle" options={["Short", "Long"]} index={outfit.longHair ? 1 : 0} onStep={(i) => change({ longHair: i === 1 })} />
              {outfit.hat?.kind === "hardhat" && <p className="creator-note">Your hard hat covers your hair. Take it off under Gear to see it.</p>}
              <Swatches label="Hair colour" colors={HAIR} value={outfit.hair} onPick={(c) => change({ hair: c })} />
            </>
          )}
          {tab === "outfit" && (
            <>
              <Swatches label="Top" colors={SHIRTS} value={outfit.shirt} onPick={(c) => change({ shirt: c })} />
              <Swatches label="Trousers" colors={PANTS} value={outfit.pants} onPick={(c) => change({ pants: c })} />
              <Swatches label="Shoes" colors={SHOES} value={outfit.shoes} onPick={(c) => change({ shoes: c })} />
            </>
          )}
          {tab === "gear" && (
            <>
              <Stepper label="Headwear" options={HATS.map((h) => h.label)} index={hat} onStep={(i) => change({ hat: HATS[i].hat ? { ...HATS[i].hat! } : undefined })} />
              <Stepper label="Safety vest" options={["Off", "On"]} index={outfit.vest ? 1 : 0} onStep={(i) => change({ vest: i ? VEST : undefined })} />
            </>
          )}
        </div>
        <form
          className="creator-join"
          onSubmit={(e) => {
            e.preventDefault();
            finish();
          }}
        >
          <label htmlFor="player-name">
            Your name <span>Shown in the game</span>
          </label>
          <input
            id="player-name"
            value={draftName}
            maxLength={NAME_MAX}
            placeholder={DEFAULT_NAME}
            autoComplete="nickname"
            spellCheck={false}
            onChange={(e) => setDraftName(e.target.value)}
            // Typing here isn't playing: keep the keys from the game (B toggles music, M the map…).
            onKeyDown={(e) => e.stopPropagation()}
          />
          <button className="creator-play" type="submit">
            {mode === "edit" ? "Save" : hasSave ? "Start over" : "Play"} <ArrowIcon size={18} />
          </button>
          <button className="creator-back" type="button" onClick={onBack}>
            Back
          </button>
        </form>
      </aside>
    </div>
  );
}

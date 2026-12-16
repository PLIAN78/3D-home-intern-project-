import { useEffect, useState } from "react";
import { releaseAll } from "../core/input";
import { ACTIONS, TEXT_SIZES, canBind, keyLabel, useSettings, type Action, type GraphicsChoice, type SettingsTab } from "../core/settings";
import { useAudio } from "../core/audio";
import { useQuality } from "../render/quality";
import { CloseIcon } from "./icons";

/**
 * Settings (Escape, or the gear in the corner): graphics, sound, controls and
 * accessibility. Everything is remembered on this device.
 */

const TABS: { id: SettingsTab; label: string }[] = [
  { id: "graphics", label: "Graphics" },
  { id: "sound", label: "Sound" },
  { id: "controls", label: "Controls" },
  { id: "access", label: "Accessibility" },
];

/** Applies the remembered settings to the game: graphics level, text size and reduced motion (the map follows its marker colours itself). */
export function useApplySettings() {
  const graphics = useSettings((s) => s.graphics);
  const textSize = useSettings((s) => s.textSize);
  const reduced = useSettings((s) => s.reducedMotion);
  useEffect(() => {
    const q = useQuality.getState();
    if (graphics === "auto") q.set(q.level, true);
    else q.set(graphics, false);
  }, [graphics]);
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--ui-scale", String(textSize));
    root.classList.toggle("reduce-motion", reduced);
  }, [textSize, reduced]);
}

function Choice<T extends string | number>({ value, options, onChange, label }: { value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="settings-choice" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`settings-toggle ${on ? "on" : ""}`} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}

function Row({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="settings-row">
      <div>
        <div className="settings-label">{title}</div>
        {note && <div className="settings-note">{note}</div>}
      </div>
      <div className="settings-control">{children}</div>
    </div>
  );
}

function Slider({ value, onChange, label, min = 0, max = 100, step = 5, shown }: { value: number; onChange: (v: number) => void; label: string; min?: number; max?: number; step?: number; shown: string }) {
  return (
    <div className="settings-slider">
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
      <output>{shown}</output>
    </div>
  );
}

const GRAPHICS: { value: GraphicsChoice; label: string }[] = [
  { value: "auto", label: "Automatic" },
  { value: "high", label: "High" },
  { value: "low", label: "Fast" },
];

function GraphicsTab() {
  const s = useSettings();
  const level = useQuality((q) => q.level);
  return (
    <>
      <Row title="Graphics" note={s.graphics === "auto" ? `Picks the best your device can run smoothly. Now: ${level === "high" ? "high" : "fast"}.` : "High has softer shadows and denser grass. Fast keeps older devices smooth."}>
        <Choice label="Graphics" value={s.graphics} options={GRAPHICS} onChange={(graphics) => s.set({ graphics })} />
      </Row>
    </>
  );
}

function SoundTab() {
  const a = useAudio();
  const captions = useSettings((s) => s.captions);
  const set = useSettings((s) => s.set);
  return (
    <>
      <Row title="Volume">
        <Slider label="Volume" value={a.muted ? 0 : Math.round(a.volume * 100)} onChange={(v) => a.setVolume(v / 100)} shown={a.muted ? "Off" : `${Math.round(a.volume * 100)}`} />
      </Row>
      <Row title="Music">
        <Slider label="Music volume" value={a.music ? Math.round(a.musicVolume * 100) : 0} onChange={(v) => a.setMusicVolume(v / 100)} shown={a.music ? `${Math.round(a.musicVolume * 100)}` : "Off"} />
      </Row>
      <Row title="Sound captions" note="A short caption when something important makes a sound, like a splash or coins.">
        <Toggle label="Sound captions" on={captions} onChange={(v) => set({ captions: v })} />
      </Row>
    </>
  );
}

function ControlsTab() {
  const keys = useSettings((s) => s.keys);
  const bind = useSettings((s) => s.bind);
  const resetKeys = useSettings((s) => s.resetKeys);
  const lookSpeed = useSettings((s) => s.lookSpeed);
  const invertY = useSettings((s) => s.invertY);
  const set = useSettings((s) => s.set);
  const [waiting, setWaiting] = useState<Action | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  // Listening for the new key: heard first, so the game never sees it.
  useEffect(() => {
    if (!waiting) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === "Escape") return setWaiting(null);
      if (!canBind(e.code)) return setRefused(`${keyLabel(e.code)} is kept for the game. Pick another key.`);
      bind(waiting, e.code);
      setRefused(null);
      setWaiting(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [waiting, bind]);

  const groups = ["Move", "Look", "Do", "Menus"] as const;
  return (
    <>
      <Row title="Mouse look speed">
        <Slider label="Mouse look speed" min={50} max={200} step={10} value={Math.round(lookSpeed * 100)} onChange={(v) => set({ lookSpeed: v / 100 })} shown={`${lookSpeed.toFixed(1)}×`} />
      </Row>
      <Row title="Invert look up and down">
        <Toggle label="Invert look up and down" on={invertY} onChange={(v) => set({ invertY: v })} />
      </Row>
      {groups.map((g) => (
        <div key={g} className="settings-keys">
          <div className="settings-group">{g}</div>
          {ACTIONS.filter((a) => a.group === g).map((a) => (
            <div key={a.id} className="settings-key-row">
              <span>{a.label}</span>
              <button type="button" className={waiting === a.id ? "listening" : ""} onClick={() => { setRefused(null); setWaiting(waiting === a.id ? null : a.id); }} aria-label={`${a.label}: ${keyLabel(keys[a.id])}. Change key`}>
                {waiting === a.id ? "Press a key" : keyLabel(keys[a.id])}
              </button>
            </div>
          ))}
        </div>
      ))}
      <div className="settings-foot">
        <span className="settings-note">{refused ?? (waiting ? "Press the new key, or Escape to keep the old one." : "1 to 9 call your gear, and Escape opens this menu.")}</span>
        <button type="button" className="settings-link" onClick={resetKeys}>Reset keys</button>
      </div>
    </>
  );
}

function AccessTab() {
  const s = useSettings();
  return (
    <>
      <Row title="Text size" note="Panels, prompts and the map list.">
        <Choice label="Text size" value={s.textSize} options={TEXT_SIZES} onChange={(textSize) => s.set({ textSize })} />
      </Row>
      <Row title="Sound captions" note="A short caption when something important makes a sound.">
        <Toggle label="Sound captions" on={s.captions} onChange={(captions) => s.set({ captions })} />
      </Row>
      <Row title="Colour-blind-safe map" note="Map markers in orange, blue and purple, which stay distinct for colour-blind players.">
        <Toggle label="Colour-blind-safe map" on={s.safeColours} onChange={(safeColours) => s.set({ safeColours })} />
      </Row>
      <Row title="Reduce motion" note="No camera shake, drifting backgrounds or sliding panels.">
        <Toggle label="Reduce motion" on={s.reducedMotion} onChange={(reducedMotion) => s.set({ reducedMotion })} />
      </Row>
    </>
  );
}

export function Settings() {
  const open = useSettings((s) => s.open);
  const tab = useSettings((s) => s.tab);
  const set = useSettings((s) => s.set);

  useEffect(() => {
    if (!open) return;
    releaseAll();
    // While settings are open the game hears no keys; Escape closes them.
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== "range") return;
      if (e.code === "Escape") set({ open: false });
      if (e.code !== "Tab" && e.code !== "Space" && e.code !== "Enter" && !e.code.startsWith("Arrow")) e.preventDefault();
      e.stopImmediatePropagation();
    };
    // On the document, so a key being picked for an action (heard on the window first) never reaches it.
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, set]);

  if (!open) return null;
  return (
    <div className="settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" onPointerDown={(e) => e.target === e.currentTarget && set({ open: false })}>
      <div className="settings-panel">
        <div className="settings-head">
          <h2 id="settings-title">Settings</h2>
          <button type="button" className="settings-close" onClick={() => set({ open: false })} aria-label="Close settings">
            <CloseIcon size={18} />
          </button>
        </div>
        <div className="settings-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => set({ tab: t.id })}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="settings-body">
          {tab === "graphics" && <GraphicsTab />}
          {tab === "sound" && <SoundTab />}
          {tab === "controls" && <ControlsTab />}
          {tab === "access" && <AccessTab />}
        </div>
      </div>
    </div>
  );
}

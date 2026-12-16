import { useEffect, useRef, useState } from "react";
import { releaseAll } from "../core/input";
import { runtime } from "../core/runtime";
import { useGame } from "../story/store";
import { PLAY_HALF } from "../world/terrain";
import { DESTINATION_GROUPS, fastTravel, findDestinations, type Destination } from "../story/destinations";
import { ChevronIcon, CloseIcon, CrosshairIcon, MinusIcon, PinIcon, PlusIcon, SearchIcon } from "./icons";
import { drawLegendSymbol, drawMap, type MapState, type MapView } from "./mapRender";

/** Everything the map needs from the game store, read fresh each frame (no re-renders). */
function mapState(): MapState {
  const g = useGame.getState();
  return { stages: g.stages, progress: g.progress, owned: g.owned, elephant: g.elephant, delivery: g.delivery, goatsHome: g.goatsHome, elias: g.elias, coop: g.coop, land: g.land, pin: g.pin };
}

/** Sizes a canvas for the screen's pixel density; returns the CSS size. */
function fit(canvas: HTMLCanvasElement) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { w: r.width, h: r.height, dpr };
}

/** Minimap zoom steps: metres per pixel. */
const MINI_ZOOM = [0.6, 1.2, 2.4, 4.8];

export function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(zoom);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;
    let last = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 33) return; // ~30 fps is plenty for a minimap
      last = now;
      const { w, h, dpr } = fit(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const b = runtime.body;
      const view: MapView = { cx: b.x, cz: b.z, mpp: MINI_ZOOM[zoomRef.current] };
      drawMap(ctx, w, h, view, mapState(), false);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="minimap">
      <canvas ref={ref} />
      <span className="north">N</span>
      <div className="map-zoom">
        <button aria-label="Zoom in" disabled={zoom === 0} onClick={() => setZoom((z) => Math.max(0, z - 1))}>
          <PlusIcon size={14} />
        </button>
        <button aria-label="Zoom out" disabled={zoom === MINI_ZOOM.length - 1} onClick={() => setZoom((z) => Math.min(MINI_ZOOM.length - 1, z + 1))}>
          <MinusIcon size={14} />
        </button>
      </div>
    </div>
  );
}

/** The markers, explained in the corner of the full map. */
const KEY: [string, string][] = [
  ["you", "You"],
  ["objective", "Story"],
  ["quest", "Someone with a job for you"],
  ["side", "Where your job goes next"],
  ["pin", "Your pin"],
  ["shop", "Shop or service"],
  ["vehicle", "Your rides"],
];

function KeySymbol({ kind }: { kind: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = 22 * dpr;
    c.height = 20 * dpr;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // The objective marker pulses; one static frame is enough here.
    drawLegendSymbol(ctx, kind, 22, 20);
  }, [kind]);
  return <canvas ref={ref} className="key-symbol" />;
}

const FULL_MIN = 0.25;
/** Zoomed right out, the whole region fits the frame. */
const fullMax = (canvas: HTMLCanvasElement | null) => {
  const r = canvas?.getBoundingClientRect();
  return r ? (PLAY_HALF * 2 * 1.04) / Math.max(1, Math.min(r.width, r.height)) : 6;
};

function clampView(v: MapView, canvas: HTMLCanvasElement | null) {
  v.mpp = Math.min(fullMax(canvas), Math.max(FULL_MIN, v.mpp));
  v.cx = Math.min(PLAY_HALF, Math.max(-PLAY_HALF, v.cx));
  v.cz = Math.min(PLAY_HALF, Math.max(-PLAY_HALF, v.cz));
}

/** Zooms a view by a factor, keeping the world point under (sx, sy) fixed (the canvas centre by default). */
function zoomAt(canvas: HTMLCanvasElement | null, v: MapView, k: number, sx?: number, sy?: number) {
  if (!canvas) return;
  const r = canvas.getBoundingClientRect();
  const px = (sx ?? r.left + r.width / 2) - r.left - r.width / 2;
  const py = (sy ?? r.top + r.height / 2) - r.top - r.height / 2;
  const wx = v.cx + px * v.mpp;
  const wz = v.cz + py * v.mpp;
  v.mpp = Math.min(fullMax(canvas), Math.max(FULL_MIN, v.mpp * k));
  v.cx = wx - px * v.mpp;
  v.cz = wz - py * v.mpp;
  clampView(v, canvas);
}

/** The world point under a screen point. */
function worldAt(canvas: HTMLCanvasElement, v: MapView, sx: number, sy: number): [number, number] {
  const r = canvas.getBoundingClientRect();
  return [v.cx + (sx - r.left - r.width / 2) * v.mpp, v.cz + (sy - r.top - r.height / 2) * v.mpp];
}

/** A drag shorter than this (px) is a click: it drops the pin. */
const CLICK = 5;

/**
 * Find a place: a search box over a list of destinations (story/destinations.ts),
 * grouped when there's nothing typed. Picking one moves the map to it and
 * drops the pin there.
 */
/** Whether the place list is unfolded; kept while the game is open. Starts folded on small screens. */
let listOpen = typeof window === "undefined" || window.innerWidth > 760;
const small = () => typeof window !== "undefined" && window.innerWidth <= 760;

function Destinations({ selected, onPick }: { selected: Destination | null; onPick: (d: Destination) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpenState] = useState(listOpen);
  const setOpen = (v: boolean) => {
    listOpen = v;
    setOpenState(v);
  };
  const found = findDestinations(query);
  const groups = query.trim() ? [null] : DESTINATION_GROUPS;
  // On a phone, picking a place folds the list so the map shows.
  const choose = (d: Destination) => {
    onPick(d);
    if (small()) setOpen(false);
  };
  return (
    <section className={`fullmap-places${open ? "" : " folded"}`} aria-label="Find a place">
      <div className="fullmap-searchrow">
        <label className="fullmap-search">
          <SearchIcon size={17} />
          <input
            value={query}
            placeholder="Find a place"
            aria-label="Find a place"
            spellCheck={false}
            onFocus={() => !open && setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!open) setOpen(true);
            }}
            // Typing here isn't playing (M would close the map).
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") (e.target as HTMLInputElement).blur();
              if (e.key === "Enter" && found[0]) choose(found[0]);
            }}
          />
        </label>
        <button type="button" className="fullmap-fold" aria-expanded={open} aria-controls="fullmap-list" title={open ? "Hide the list" : "Show the list"} aria-label={open ? "Hide the list of places" : "Show the list of places"} onClick={() => setOpen(!open)}>
          <ChevronIcon size={18} dir={open ? "up" : "down"} />
        </button>
      </div>
      {open && (
        <div id="fullmap-list" className="fullmap-list" role="list" aria-label="Destinations">
          {!found.length && <p className="fullmap-none">Nothing called that. Try a shop, a building or a neighbourhood.</p>}
          {groups.map((g) => {
            const items = g ? found.filter((d) => d.group === g) : found;
            if (!items.length) return null;
            return (
              <div key={g ?? "results"}>
                {g && <p className="fullmap-group">{g}</p>}
                {items.map((d) => (
                  <button key={d.id} role="listitem" className={selected?.id === d.id ? "on" : undefined} onClick={() => choose(d)}>
                    <span>{d.name}</span>
                    {!g && <small>{d.group}</small>}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** The full map (M): drag to move, scroll or +/− to zoom, click to drop a pin (click it again to remove it), find a place and fast travel. */
export function FullMap() {
  const open = useGame((s) => s.mapOpen);
  const setMap = useGame((s) => s.setMap);
  const pin = useGame((s) => s.pin);
  const setPin = useGame((s) => s.setPin);
  const [selected, setSelected] = useState<Destination | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useRef<MapView>({ cx: 0, cz: 0, mpp: 2 });
  const drag = useRef<{ x: number; y: number; cx: number; cz: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    releaseAll();
    // Open centred on the player, zoomed to show the neighbourhood around them.
    const b = runtime.body;
    view.current = { cx: b.x, cz: b.z, mpp: 1.4 };
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const { w, h, dpr } = fit(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawMap(ctx, w, h, view.current, mapState(), true);
    };
    raf = requestAnimationFrame(draw);
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") setMap(false);
      if (e.code === "Equal" || e.code === "NumpadAdd") zoomAt(canvas, view.current, 1 / 1.4);
      if (e.code === "Minus" || e.code === "NumpadSubtract") zoomAt(canvas, view.current, 1.4);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, setMap]);

  if (!open) return null;
  const pick = (d: Destination) => {
    setSelected(d);
    setPin(d.at);
    view.current.cx = d.at[0];
    view.current.cz = d.at[1];
    view.current.mpp = Math.min(view.current.mpp, 0.9);
    clampView(view.current, ref.current);
  };
  // Fast travel goes to the place you picked, or to your pin.
  const target = selected && pin && pin[0] === selected.at[0] && pin[1] === selected.at[1] ? { at: selected.at, name: selected.name } : pin ? { at: pin, name: "your pin" } : null;
  const travel = () => {
    if (target && fastTravel(target.at, target.name)) {
      setSelected(null);
      setMap(false);
    }
  };
  const click = (sx: number, sy: number) => {
    const canvas = ref.current;
    if (!canvas) return;
    const at = worldAt(canvas, view.current, sx, sy);
    const current = useGame.getState().pin;
    // Clicking the pin (its head stands about 15 px above the point) takes it away.
    setSelected(null);
    if (current && Math.hypot((current[0] - at[0]) / view.current.mpp, (current[1] - at[1]) / view.current.mpp - 12) < 14) setPin(null);
    else setPin([Math.min(PLAY_HALF, Math.max(-PLAY_HALF, at[0])), Math.min(PLAY_HALF, Math.max(-PLAY_HALF, at[1]))]);
  };
  return (
    <div className="fullmap" role="dialog" aria-label="Map">
      <div className="fullmap-frame">
        <canvas
          ref={ref}
          className={dragging ? "dragging" : undefined}
          onWheel={(e) => zoomAt(ref.current, view.current, Math.exp(e.deltaY * 0.0015), e.clientX, e.clientY)}
          onPointerDown={(e) => {
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, cx: view.current.cx, cz: view.current.cz, moved: false };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < CLICK) return;
            if (!d.moved) setDragging(true);
            d.moved = true;
            view.current.cx = d.cx - (e.clientX - d.x) * view.current.mpp;
            view.current.cz = d.cz - (e.clientY - d.y) * view.current.mpp;
            clampView(view.current, ref.current);
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            setDragging(false);
            if (d && !d.moved) click(e.clientX, e.clientY);
          }}
          onPointerCancel={() => {
            drag.current = null;
            setDragging(false);
          }}
        />
        <div className="fullmap-title">
          <strong>Map</strong>
          <span>{pin ? "Click the pin to remove it, or anywhere to move it" : "Click anywhere to drop a pin"}</span>
        </div>
        <button className="fullmap-close" aria-label="Close map" onClick={() => setMap(false)}>
          <CloseIcon />
        </button>
        <ul className="fullmap-key" aria-label="Map key">
          {KEY.map(([kind, label]) => (
            <li key={kind}>
              <KeySymbol kind={kind} />
              {label}
            </li>
          ))}
        </ul>
        <div className="fullmap-tools">
          <button aria-label="Zoom in" onClick={() => zoomAt(ref.current, view.current, 1 / 1.4)}>
            <PlusIcon />
          </button>
          <button aria-label="Zoom out" onClick={() => zoomAt(ref.current, view.current, 1.4)}>
            <MinusIcon />
          </button>
          <button
            aria-label="Centre on me"
            onClick={() => {
              view.current.cx = runtime.body.x;
              view.current.cz = runtime.body.z;
            }}
          >
            <CrosshairIcon />
          </button>
        </div>
        <Destinations selected={selected} onPick={pick} />
        <div className="fullmap-travel">
          <p>
            <PinIcon size={16} />
            {target ? <strong>{target.name === "your pin" ? "Your pin" : target.name}</strong> : <span>Pick a place, or click the map to drop a pin</span>}
          </p>
          {pin && (
            <button className="fullmap-unpin" onClick={() => (setPin(null), setSelected(null))}>
              Remove pin
            </button>
          )}
          <button className="fullmap-go" disabled={!target} onClick={travel}>
            Fast travel
          </button>
        </div>
        <p className="fullmap-foot">
          <kbd>Drag</kbd> move <kbd>Scroll</kbd> zoom <kbd>M</kbd> close
        </p>
      </div>
    </div>
  );
}

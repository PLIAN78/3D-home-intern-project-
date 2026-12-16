import { DEFAULT_NAME, useProfile } from "../story/save";
import { useEffect, useMemo, useState } from "react";
import { host } from "../core/simHost";
import { runtime } from "../core/runtime";
import { BLUEPRINTS } from "../story/collectibles";
import { GEAR, HOTBAR_ORDER, money, slotOf, slotOwned, type ModeId } from "../story/economy";
import { currentStep, stepTarget } from "../story/missions";
import { DEPOT } from "../story/sidequests";
import { activeQuests } from "../story/quests";
import { objective, useGame } from "../story/store";
import { CloseIcon, CogIcon, GearIcon, LockIcon, MapIcon, MusicIcon, NextIcon, SpeakerIcon } from "./icons";
import { actionKey, keyLabel, useSettings } from "../core/settings";
import { expireCaptions, useCaptions } from "../core/captions";
import { useAudio } from "../core/audio";
import { music, useMusic } from "../audio/music";
import { trackAuthor } from "../audio/catalog";
import { useV6 } from "../story/v6Store";
import { gigById } from "../story/gigs";
import { Minimap } from "./MapView";

const NAMES: Record<ModeId, string> = { walk: "On foot", boat: "Watercraft", plane:"Training plane", ...Object.fromEntries(Object.values(GEAR).map((g) => [g.id, g.name])) } as Record<ModeId, string>;

/** Live readout for the current way of getting around: speed, jetpack fuel, or altitude. */
function Gauge() {
  const mode = useGame((s) => s.mode);
  const [v, setV] = useState({ speed: 0, fuel: 1, alt: 0 });
  useEffect(() => {
    const id = setInterval(() => {
      const b = runtime.body;
      setV({ speed: Math.abs(b.speed) * 3.6, fuel: b.fuelMax ? b.fuel / b.fuelMax : 0, alt: b.y });
    }, 120);
    return () => clearInterval(id);
  }, []);
  if (mode === "walk") return null;
  if (mode === "jetpack")
    return (
      <div className="gauge panel">
        <div className="eyebrow">Fuel</div>
        <div className="fuel">
          <div style={{ width: `${Math.round(v.fuel * 100)}%` }} />
        </div>
        <div className="gauge-sub">{Math.round(v.alt)} m above ground</div>
      </div>
    );
  return (
    <div className="gauge panel">
      <div className="speed">
        {Math.round(v.speed)}
        <span>km/h</span>
      </div>
      {(mode === "heli"||mode==="plane") && <div className="gauge-sub">Altitude {Math.round(v.alt)} m</div>}
    </div>
  );
}

/** A meal boost, while it lasts. */
function Boost() {
  const boost = useGame((s) => s.boost);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!boost) return;
    const tick = () => setLeft(Math.max(0, boost.until - (host.sim?.time ?? 0)));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [boost]);
  if (!boost) return null;
  return (
    <div className="boost panel">
      <span className="eyebrow">{boost.kind === "run" ? "Energy" : boost.kind === "fuel" ? "Jetpack fuel" : "Energy + fuel"}</span>
      <span>
        {Math.floor(left / 60)}:{String(Math.floor(left % 60)).padStart(2, "0")}
      </span>
    </div>
  );
}

function distanceText(d: number) {
  return d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`;
}

function Distance({ target }: { target: [number, number] }) {
  const [d, setD] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setD(Math.hypot(runtime.body.x - target[0], runtime.body.z - target[1])), 250);
    return () => clearInterval(id);
  }, [target]);
  return <span className="dist">{distanceText(d)}</span>;
}

/** Side jobs in progress: the delivery clock, the search for Peanut, and the other side quests. */
function SideJobs() {
  const delivery = useGame((s) => s.delivery);
  const elephant = useGame((s) => s.elephant);
  const elias = useGame((s) => s.elias);
  const coop = useGame((s) => s.coop);
  const land = useGame((s) => s.land);
  const quests = useMemo(() => activeQuests({ elias, coop, land }), [elias, coop, land]);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!delivery) return;
    const tick = () => setLeft(delivery.limit - ((host.sim?.time ?? 0) - delivery.started));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [delivery]);
  if (!delivery && elephant !== "asked" && quests.length === 0) return null;
  const clock = (s: number) => `${Math.floor(Math.abs(s) / 60)}:${String(Math.floor(Math.abs(s) % 60)).padStart(2, "0")}`;
  return (
    <div className="panel sidejobs">
      {delivery && (
        <div className="sidejob">
          <div className="eyebrow">Delivery</div>
          <div className="task">
            Panels to {delivery.drop.label} <Distance target={delivery.drop.at} />
          </div>
          <div className={`timer ${left < 0 ? "late" : ""}`}>{left >= 0 ? `${clock(left)} for the on-time bonus` : `${clock(left)} over, no bonus`}</div>
        </div>
      )}
      {elephant === "asked" && (
        <div className="sidejob">
          <div className="eyebrow">Side job</div>
          <div className="task">Find Peanut in the woods west of Rosa’s cottage</div>
        </div>
      )}
      {quests.map((q) => (
        <div key={q.label} className="sidejob">
          <div className="eyebrow">Side job</div>
          <div className="task">
            {q.text} <Distance target={q.at} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The side job from an Owawa business, the mall's info desk or the camp host, with the distance to its next spot. */
function SideGig() {
  const gig = useV6((s) => s.gig);
  const visits = useV6((s) => s.mallVisits.length);
  const chopped = useV6((s) => s.chopped);
  const g = gig ? gigById(gig.id) : null;
  const st = g?.steps[gig!.step];
  if (!g || !st) return null;
  return (
    <div className="panel side-job">
      <div className="card-row">
        <div className="eyebrow">Side job · {g.title} · ${g.reward}</div>
        <button className="hud-x" aria-label={`Drop the side job: ${g.title}`} title="Drop this side job" onClick={(e) => { useV6.getState().dropGig(); e.currentTarget.blur(); }}>
          <CloseIcon size={11} />
        </button>
      </div>
      <div className="task">
        {st.hint}
        {st.visits ? ` (${visits}/${st.visits})` : st.chops ? <> ({chopped}/{st.chops})<Distance target={st.at} /></> : <Distance target={st.at} />}
      </div>
    </div>
  );
}

/** The pin you dropped on the map, with how far it is. */
function PinCard() {
  const pin = useGame((s) => s.pin);
  const setPin = useGame((s) => s.setPin);
  if (!pin) return null;
  return (
    <div className="panel pin-card">
      <div className="card-row">
        <div className="eyebrow">Your pin</div>
        <button className="hud-x" aria-label="Remove the pin" title="Remove the pin" onClick={(e) => { setPin(null); e.currentTarget.blur(); }}>
          <CloseIcon size={11} />
        </button>
      </div>
      <div className="task">
        Follow the red beam <Distance target={pin} />
      </div>
    </div>
  );
}

/**
 * Sound, under the map: the master volume (slider, plus a mute button or V)
 * and the music (on/off, its own volume, skip to the next track). Remembered
 * between visits.
 */
function Volume() {
  const volume = useAudio((s) => s.volume);
  const muted = useAudio((s) => s.muted);
  const setVolume = useAudio((s) => s.setVolume);
  const toggleMute = useAudio((s) => s.toggleMute);
  const musicOn = useAudio((s) => s.music);
  const musicVolume = useAudio((s) => s.musicVolume);
  const setMusicVolume = useAudio((s) => s.setMusicVolume);
  const toggleMusic = useAudio((s) => s.toggleMusic);
  const track = useMusic((s) => s.track);
  const shown = muted ? 0 : Math.round(volume * 100);
  const musicShown = musicOn ? Math.round(musicVolume * 100) : 0;
  const nowPlaying = track ? `Now playing: ${track.title} by ${trackAuthor(track)}` : musicOn ? "Music: a quiet spell between tracks" : "Music off";
  return (
    <div className="volume panel">
      <div className="volume-row">
        <button type="button" onClick={(e) => { toggleMute(); e.currentTarget.blur(); }} title={muted ? `Sound on (${actionKey("mute")})` : `Mute (${actionKey("mute")})`} aria-label={muted ? "Sound on" : "Mute"}>
          <SpeakerIcon size={15} off={shown === 0} />
        </button>
        <input type="range" min={0} max={100} step={5} value={shown} aria-label="Volume" onChange={(e) => setVolume(Number(e.target.value) / 100)} onPointerUp={(e) => e.currentTarget.blur()} />
        <span className="volume-value">{shown}</span>
      </div>
      <div className="volume-row" title={nowPlaying}>
        <button type="button" onClick={(e) => { toggleMusic(); e.currentTarget.blur(); }} title={musicOn ? `Music off (${actionKey("music")})` : `Music on (${actionKey("music")})`} aria-label={musicOn ? "Music off" : "Music on"}>
          <MusicIcon size={15} off={!musicOn} />
        </button>
        <input type="range" min={0} max={100} step={5} value={musicShown} aria-label="Music volume" onChange={(e) => setMusicVolume(Number(e.target.value) / 100)} onPointerUp={(e) => e.currentTarget.blur()} />
        <button type="button" disabled={!musicOn} onClick={(e) => { music.next(); e.currentTarget.blur(); }} title={`Next track (${actionKey("nextTrack")})`} aria-label="Next track">
          <NextIcon size={13} />
        </button>
      </div>
    </div>
  );
}

/** Sound captions (settings), just above the prompt. */
function Captions() {
  const list = useCaptions((s) => s.list);
  useEffect(() => {
    if (!list.length) return;
    const t = setInterval(() => expireCaptions(), 250);
    return () => clearInterval(t);
  }, [list.length]);
  if (!list.length) return null;
  return (
    <div className="captions" role="status" aria-live="polite">
      {list.map((c) => (
        <div key={c.id} className="caption">[{c.text}]</div>
      ))}
    </div>
  );
}

export function Hud() {
  const cash = useGame((s) => s.cash);
  const mode = useGame((s) => s.mode);
  const owned = useGame((s) => s.owned);
  const progress = useGame((s) => s.progress);
  const prompt = useGame((s) => s.prompt);
  const toasts = useGame((s) => s.toasts);
  const showHelp = useGame((s) => s.showHelp);
  const blueprints = useGame((s) => s.blueprints.length);
  const goats = useGame((s) => s.goatsHome.length);
  const deliveries = useGame((s) => s.deliveries);
  const car = useGame((s) => s.car);
  const unlimited = useGame((s) => s.unlimited);
  const name = useProfile((s) => s.name) ?? DEFAULT_NAME;
  const delivery = useGame((s) => s.delivery);
  const obj = objective(progress);
  const step = currentStep(progress);
  const keys = useSettings((s) => s.keys);
  const [rawKey, label] = prompt?.includes("|") ? (prompt.split("|") as [string, string]) : ["E", prompt ?? ""];
  // Prompts name the default keys; show the ones the player has chosen.
  const key = rawKey === "E" ? keyLabel(keys.use) : rawKey === "F" ? keyLabel(keys.enter) : rawKey;

  return (
    <div className="hud">
      <div className="top-left">
        <div className="panel objective">
          {obj && step ? (
            <>
              <div className="eyebrow">
                {obj.chapter} · {obj.title}
              </div>
              <div className="task">
                {obj.text} <Distance target={stepTarget(step)} />
              </div>
            </>
          ) : (
            <>
              <div className="eyebrow">Free roam</div>
              <div className="task">Story complete. Deliveries, blueprints and goats are still out there.</div>
            </>
          )}
        </div>
        <SideJobs />
        <SideGig />
        <PinCard />
        {mode==="plane"&&<div className="panel hint">Hold W to take off · S slows, then reverses on the ground · A/D steer · Space climb · Shift descend · F exit when stopped</div>}
        {!delivery && deliveries === 0 && obj && progress.mission >= 2 && (
          <div className="hint">
            Need cash? Bring a pickup to the factory dock for delivery runs. <Distance target={DEPOT} />
          </div>
        )}
      </div>

      <div className="top-right">
        <div className="cash panel">
          <span className="who">{name}</span>
          {unlimited ? "$ ∞" : money(cash)}
        </div>
        <Minimap />
        <div className="counters panel">
          <span>
            Blueprints
            <b>
              {blueprints}/{BLUEPRINTS.length}
            </b>
          </span>
          <span>
            Goats<b>{goats}/3</b>
          </span>
          <span>
            Deliveries<b>{deliveries}</b>
          </span>
        </div>
        <div className="map-hint">
          <MapIcon size={14} /> <kbd>{keyLabel(keys.map)}</kbd> Map
          <button type="button" className="settings-open" onClick={(e) => { useSettings.getState().set({ open: true }); e.currentTarget.blur(); }} title="Settings (Esc)" aria-label="Settings">
            <CogIcon size={15} />
          </button>
        </div>
        <Volume />
      </div>

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>

      <div className="bottom">
        <Captions />
        {prompt && (
          <div className="prompt">
            {key !== "i" && <kbd>{key}</kbd>}
            <span>{label}</span>
          </div>
        )}
        <div className="mode-name">{mode === "heli" && host.sim?.control.kind === "heli" && host.sim.control.id ? "Owawa Air helicopter" : NAMES[mode]}</div>
        <div className="hotbar">
          {HOTBAR_ORDER.map((slot, i) => {
            const locked = !slotOwned(slot, owned);
            const icon: ModeId = slot === "car" ? car : slot;
            const name = slot === "car" ? `${NAMES[car]} (2, press again to switch car)` : `${NAMES[slot]} (${i + 1})`;
            return (
              <div key={slot} className={`slot ${slotOf(mode) === slot ? "active" : ""} ${locked ? "locked" : ""}`} title={name}>
                <span className="num">{i + 1}</span>
                <GearIcon mode={icon} />
                {locked && (
                  <span className="lock">
                    <LockIcon size={11} />
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="bottom-left">
        <Boost />
        <Gauge />
      </div>

      {showHelp && (
        <div className="help panel">
          <div className="eyebrow">Controls</div>
          <dl>
            <dt>
              <kbd>{keyLabel(keys.forward)}</kbd>
              <kbd>{keyLabel(keys.left)}</kbd>
              <kbd>{keyLabel(keys.back)}</kbd>
              <kbd>{keyLabel(keys.right)}</kbd>
            </dt>
            <dd>Move, drive, fly</dd>
            <dt>
              <kbd>Drag</kbd>
            </dt>
            <dd>Look around, scroll to zoom</dd>
            <dt>
              <kbd>{keyLabel(keys.jump)}</kbd>
            </dt>
            <dd>Jump, jetpack thrust, handbrake, climb</dd>
            <dt>
              <kbd>{keyLabel(keys.sprint)}</kbd>
            </dt>
            <dd>Sprint, gallop, descend</dd>
            <dt>
              <kbd>{keyLabel(keys.use)}</kbd> <kbd>{keyLabel(keys.enter)}</kbd>
            </dt>
            <dd>Talk or use, get in or out</dd>
            <dt>
              <kbd>1</kbd>–<kbd>6</kbd>
            </dt>
            <dd>Your gear (2 again switches car)</dd>
            <dt>
              <kbd>{keyLabel(keys.map)}</kbd> <kbd>{keyLabel(keys.graphics)}</kbd> <kbd>{keyLabel(keys.help)}</kbd>
            </dt>
            <dd>Map, graphics, hide this</dd>
            <dt>
              <kbd>{keyLabel(keys.mute)}</kbd>
            </dt>
            <dd>Sound on or off (volume under the map)</dd>
            <dt>
              <kbd>{keyLabel(keys.music)}</kbd> <kbd>{keyLabel(keys.nextTrack)}</kbd>
            </dt>
            <dd>Music on or off, next track</dd>
            <dt>
              <kbd>Esc</kbd>
            </dt>
            <dd>Settings: keys, text size, captions and more</dd>
          </dl>
        </div>
      )}
    </div>
  );
}


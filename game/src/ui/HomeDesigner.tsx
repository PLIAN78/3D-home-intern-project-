import { useEffect, useMemo } from "react";
import { MATERIAL_SLOTS, type MaterialSlotId } from "@/lib/models/materials";
import { swatchDataUrl } from "@/lib/materials/swatches";
import { FRONTS, REGISTER_URL, finishOptions, planFacts, slotsFor } from "../houses/design";
import { useDesigner } from "../houses/designer";
import { useGame } from "../story/store";
import { lotById } from "../world/map";
import { releaseAll } from "../core/input";
import { CloseIcon } from "./icons";

/**
 * Design your home (or try ideas on the model home): Plan 36 with the garage
 * on either side, one of four fronts, and Home Studio's finishes outside and
 * in. The lot shows every change as you make it; the camera looks at it.
 */

function Swatches({ slot }: { slot: MaterialSlotId }) {
  const value = useDesigner((s) => s.draft.finishes[slot]);
  const setDraft = useDesigner((s) => s.setDraft);
  const options = useMemo(() => finishOptions(slot).map((o) => ({ ...o, url: swatchDataUrl(o, 72) })), [slot]);
  const label = MATERIAL_SLOTS.find((s) => s.id === slot)!.label;
  const chosen = options.find((o) => o.id === value);
  return (
    <div className="designer-row">
      <div className="designer-row-head">
        <span>{label}</span>
        <span className="designer-chosen">{chosen?.name}</span>
      </div>
      <div className="designer-swatches" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={o.id === value}
            aria-label={o.name}
            title={o.name}
            className={o.id === value ? "on" : ""}
            style={o.url ? { backgroundImage: `url(${o.url})` } : { background: o.color }}
            onClick={() => setDraft({ finishes: { ...useDesigner.getState().draft.finishes, [slot]: o.id } })}
          />
        ))}
      </div>
    </div>
  );
}

export function HomeDesigner() {
  const open = useDesigner((s) => s.open);
  const mode = useDesigner((s) => s.mode);
  const lotId = useDesigner((s) => s.lot);
  const draft = useDesigner((s) => s.draft);
  const setDraft = useDesigner((s) => s.setDraft);
  const close = useDesigner((s) => s.close);
  const save = useDesigner((s) => s.save);
  const hasLand = useGame((s) => !!s.land.lot);
  const facts = useMemo(() => planFacts(), []);

  useEffect(() => {
    if (!open) return;
    releaseAll();
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        e.stopImmediatePropagation();
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open || !lotId) return null;
  const lot = lotById(lotId);
  const slots = slotsFor(draft.front);
  const outside = slots.filter((s) => MATERIAL_SLOTS.find((m) => m.id === s)!.group === "exterior");
  const inside = slots.filter((s) => MATERIAL_SLOTS.find((m) => m.id === s)!.group === "interior");
  const done = () => {
    save();
    close();
  };
  return (
    <aside className="designer" aria-labelledby="designer-title">
      <div className="designer-head">
        <h2 id="designer-title">{mode === "own" ? "Design your home" : "Try a design on the model home"}</h2>
        <button type="button" className="designer-close" onClick={close} aria-label="Close the designer">
          <CloseIcon size={18} />
        </button>
      </div>
      <p className="designer-sub">
        {mode === "own" ? `Lot ${lot.number}. Changes show on your lot as you make them.` : "Changes show on the model home while this is open."}
      </p>

      <div className="designer-body">
        <section>
          <h3>Plan</h3>
          <div className="designer-plan">
            <div className="designer-plan-name">Plan 36</div>
            <div className="designer-note">
              Two storeys, {facts.beds} bedrooms, {facts.baths} baths, about {facts.sqft.toLocaleString("en-CA")} sq ft, and a finished basement level.
            </div>
          </div>
          <div className="designer-row-head">
            <span>Garage</span>
          </div>
          <div className="designer-choice" role="radiogroup" aria-label="Garage side">
            {(["left", "right"] as const).map((g) => (
              <button key={g} type="button" role="radio" aria-checked={draft.garage === g} className={draft.garage === g ? "on" : ""} onClick={() => setDraft({ garage: g })}>
                On the {g}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>Front</h3>
          <div className="designer-fronts" role="radiogroup" aria-label="Front of the house">
            {FRONTS.map((f) => (
              <button key={f.id} type="button" role="radio" aria-checked={draft.front === f.id} className={draft.front === f.id ? "on" : ""} onClick={() => setDraft({ front: f.id })}>
                <span className="designer-front-name">{f.name}</span>
                <span className="designer-note">{f.note}</span>
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>Outside</h3>
          {outside.map((s) => (
            <Swatches key={s} slot={s} />
          ))}
        </section>

        <section>
          <h3>Inside</h3>
          {inside.map((s) => (
            <Swatches key={s} slot={s} />
          ))}
        </section>

        <p className="designer-note designer-fine">
          Plan 36 is Home Studio&rsquo;s sample home. For Caivan&rsquo;s real homes and communities, register with Caivan.
        </p>
      </div>

      <div className="designer-foot">
        <a className="designer-link" href={REGISTER_URL} target="_blank" rel="noopener noreferrer">
          Register with Caivan
        </a>
        {mode === "own" ? (
          <button type="button" className="designer-primary" onClick={done}>
            Save design
          </button>
        ) : hasLand ? (
          <button type="button" className="designer-primary" onClick={done}>
            Use for my home
          </button>
        ) : (
          <button type="button" className="designer-primary" onClick={close}>
            Done
          </button>
        )}
      </div>
    </aside>
  );
}

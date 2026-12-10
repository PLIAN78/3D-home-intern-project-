import { useState } from "react";
import { GEAR, type GearId } from "../story/economy";
import { useGame } from "../story/store";
import { CheckIcon, GearIcon } from "./icons";

/** Everything you can buy (not the company truck, Peanut or the school bus): the gear first, then the cars by price. */
export const STOCK: GearId[] = (Object.keys(GEAR) as GearId[])
  .filter((id) => (GEAR[id].price ?? 0) > 0)
  .sort((a, b) => Number(GEAR[a].seller === "dealer") - Number(GEAR[b].seller === "dealer") || (GEAR[a].price ?? 0) - (GEAR[b].price ?? 0));

/**
 * With unlimited money (the CASH cheat) every shop sells every ride and piece
 * of gear, the horse and the jetpack included, so you needn't go to the Gear
 * Garage or Ridge Motors. `sells`: what this shop stocks anyway (left out).
 */
export function CheatStock({ sells = [], open: openAtFirst = false }: { sells?: GearId[]; open?: boolean }) {
  const unlimited = useGame((s) => s.unlimited);
  const owned = useGame((s) => s.owned);
  const buyGear = useGame((s) => s.buyGear);
  const [open, setOpen] = useState(openAtFirst);
  if (!unlimited) return null;
  const items = STOCK.filter((id) => !sells.includes(id));
  return (
    <section className="cheat-stock">
      <button className="cheat-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>
          <b>Unlimited money is on.</b> Any ride or gear is yours from here, free.
        </span>
        <span className="cheat-toggle">{open ? "Hide" : "Show all"}</span>
      </button>
      {open && (
        <ul>
          {items.map((id) => (
            <li key={id}>
              <GearIcon mode={id} size={20} />
              <span className="cheat-name">{GEAR[id].name}</span>
              {owned[id] ? (
                <span className="cheat-owned">
                  <CheckIcon size={12} /> Yours
                </span>
              ) : (
                <button onClick={() => buyGear(id)}>Get it</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

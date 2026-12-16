import { create } from "zustand";
import { validDesign, type HomeDesign } from "../houses/design";
import { registerPlayerOutfit } from "../assets/crowd";
import type { StageId } from "@/lib/models/construction";
import type { ModeId } from "./economy";
import { STARTING_STAGES } from "../world/map";
import { DIALOGS, type DialogId } from "./dialogs";
import { BLUEPRINT_VALUE, buy, canBuy, DELIVERY_BONUS, DELIVERY_PAY, ELEPHANT_REWARD, GEAR, GOAT_VALUE, isVehicle, money, STARTING_OWNED, type GearId, type Owned } from "./economy";
import { accrue, borrow, deposit, OPEN_ACCOUNT, repay, splitPay, withdraw, type Account } from "./bank";
import { BOOST_SECONDS, COOP_PAY, earnedRank, ELIAS_REWARD, FISH_PAY, LAND_STAGE_SECONDS, LAND_STAGES, MEALS, RANKS, RENT, RENT_SECONDS, type BoostKind, type Kitchen } from "./work";
import type { PlaceId } from "./places";
import type { StaffId } from "../world/office";
import type { VehicleId } from "../sim/vehicle";
import { OUTFITS, type Outfit } from "../models/human";
import { deliveryLimit, nextDrop, type Delivery, type ElephantQuest } from "./sidequests";
import { advance, currentMission, currentStep, START, type MinigameKind, type Progress } from "./missions";
import { resetRuntime } from "../core/runtime";
import { sfx } from "../core/sfx";

export type Phase = "title" | "playing" | "ending";

export interface Toast {
  id: number;
  text: string;
  tone: "cash" | "info";
}

interface DialogState {
  id: DialogId;
  line: number;
  /** Reply shown after a choice, before moving on. */
  reply: string | null;
  good: number;
  /** Advance the mission when the dialog closes. */
  completesStep: boolean;
  /** Runs when the dialog closes. */
  then?: () => void;
}

/** A full-screen panel: one of the town's places, or your desk at the office. */
export type PanelId = PlaceId | "desk" | "resumes";

export type JobKind = "math" | "trivia" | "schedule" | "orders" | "fishing" | "crane";

export type EliasStep = "none" | "asked" | "found" | "done";
export type CoopStep = "none" | "reviewing" | "hired" | "riding" | "done";
export type LandStep = "none" | "bought" | "surveyed" | "building" | "done";

const OFFICE_JOBS: JobKind[] = ["math", "trivia", "schedule"];

export interface Job {
  kind: JobKind;
  kitchen?: Kitchen;
  seed: number;
}

export interface GameState {
  phase: Phase;
  cash: number;
  earned: number;
  owned: Owned;
  mode: ModeId;
  progress: Progress;
  stages: Record<string, StageId>;
  heroRevealed: boolean;
  blueprints: string[];
  goatsHome: string[];
  metGail: boolean;
  dialog: DialogState | null;
  minigame: { kind: MinigameKind; title: string } | null;
  shopOpen: boolean;
  /** Full-screen map (M). */
  mapOpen: boolean;
  /** A spot you marked on the map (cleared when you get there). */
  pin: [number, number] | null;
  /** Rosa's lost elephant. */
  elephant: ElephantQuest;
  /** The delivery run in progress, if any, and how many are done. */
  delivery: Delivery | null;
  deliveries: number;
  /** Your selected car (key 2). */
  car: VehicleId;
  /** The CASH cheat. */
  unlimited: boolean;
  account: Account;
  outfit: Outfit;
  boost: { kind: BoostKind; until: number } | null;
  panel: PanelId | null;
  job: Job | null;
  /** Office career: finished tasks, current rank, staff you've met. */
  office: { tasks: number; rank: number; met: StaffId[] };
  elias: EliasStep;
  coop: CoopStep;
  /** Your land in Caivan Ridge: which lot, how far along, and when the current step started (sim time). */
  land: { lot: string | null; step: LandStep; since: number; stage: number };
  /** The home you designed for your land (plan, front and finishes); null until you design one. */
  home: HomeDesign | null;
  rentLast: number;
  /** People you've already had a first chat with (side quests). */
  talked: string[];
  /** Stage changes the physics needs to pick up (the Director applies them). */
  stagesVersion: number;
  prompt: string | null;
  toasts: Toast[];
  showHelp: boolean;

  start: () => void;
  setMode: (mode: ModeId) => void;
  pay: (amount: number, why: string) => void;
  toast: (text: string, tone?: Toast["tone"]) => void;
  openDialog: (id: DialogId, completesStep?: boolean, then?: () => void) => void;
  nextLine: () => void;
  choose: (index: number) => void;
  completeStep: () => void;
  openMinigame: (kind: MinigameKind, title: string) => void;
  finishMinigame: (success: boolean) => void;
  setShop: (open: boolean) => void;
  setMap: (open: boolean) => void;
  toggleMap: () => void;
  setPin: (at: [number, number] | null) => void;
  askAboutElephant: () => void;
  findElephant: () => void;
  startDelivery: (now: number) => void;
  finishDelivery: (now: number) => void;
  cancelDelivery: () => void;
  selectCar: (id: VehicleId) => void;
  toggleCheat: () => void;
  setPanel: (panel: PanelId | null) => void;
  startJob: (kind: JobKind, kitchen?: Kitchen) => void;
  /** Ends a job; pays (already scaled) and counts office tasks. */
  finishJob: (pay: number, why: string, done?: boolean) => void;
  bankDeposit: (amount: number) => void;
  bankWithdraw: (amount: number) => void;
  bankBorrow: (amount: number) => void;
  bankRepay: (amount: number) => void;
  tickBank: (now: number) => void;
  buyMeal: (kitchen: Kitchen, now: number) => void;
  tickBoost: (now: number) => void;
  setOutfit: (outfit: Outfit, cost: number) => void;
  meetStaff: (id: StaffId) => void;
  /** Talk to the manager: promotes you if you've earned it. Returns true if promoted. */
  promote: () => boolean;
  /** Spend money (respects the cheat). Returns false if you can't afford it. */
  spend: (amount: number) => boolean;
  /** Remember a first chat; returns true if it's the first time. */
  talk: (who: string) => boolean;
  setElias: (step: EliasStep) => void;
  setCoop: (step: CoopStep) => void;
  /** Ends a fishing session; the first one (with Elias) also pays his reward. */
  finishFishing: (fish: number) => void;
  /** Sam arrives at the factory. */
  finishCoop: () => void;
  buyParcel: (lot: string, price: number, now: number) => void;
  surveyParcel: (now: number) => void;
  filePermit: (now: number) => void;
  /** Keep a design for your home (it shows on your lot once it's built). */
  setHome: (design: HomeDesign) => void;
  tickLand: (now: number) => void;
  buyGear: (id: GearId) => void;
  collectBlueprint: (id: string) => void;
  goatHome: (id: string) => void;
  meetGail: () => void;
  setPrompt: (text: string | null) => void;
  toggleHelp: () => void;
  keepExploring: () => void;
}

let toastId = 0;

const initial = () => ({
  phase: "title" as Phase,
  cash: 0,
  earned: 0,
  owned: { ...STARTING_OWNED },
  mode: "walk" as ModeId,
  progress: { ...START },
  stages: { ...STARTING_STAGES },
  heroRevealed: false,
  blueprints: [] as string[],
  goatsHome: [] as string[],
  metGail: false,
  dialog: null,
  minigame: null,
  shopOpen: false,
  mapOpen: false,
  pin: null,
  elephant: "none" as ElephantQuest,
  delivery: null as Delivery | null,
  deliveries: 0,
  car: "truck" as VehicleId,
  unlimited: false,
  account: { ...OPEN_ACCOUNT },
  outfit: { ...OUTFITS.player } as Outfit,
  boost: null as { kind: BoostKind; until: number } | null,
  panel: null as PanelId | null,
  job: null as Job | null,
  office: { tasks: 0, rank: 0, met: [] as StaffId[] },
  elias: "none" as EliasStep,
  coop: "none" as CoopStep,
  land: { lot: null as string | null, step: "none" as LandStep, since: 0, stage: -1 },
  home: null as HomeDesign | null,
  rentLast: 0,
  talked: [] as string[],
  stagesVersion: 0,
  prompt: null,
  toasts: [] as Toast[],
  showHelp: true,
});

export const useGame = create<GameState>((set, get) => ({
  ...initial(),

  start: () => {
    resetRuntime();
    set({ ...initial(), phase: "playing" });
  },

  setMode: (mode) => {
    if (get().mode === mode) return;
    sfx("switch");
    set({ mode });
  },

  pay: (amount, why) => {
    if (amount <= 0) return;
    sfx("cash");
    // Part of every payment repays the loan, if you have one.
    const { toWallet, toLoan, account } = splitPay(get().account, amount);
    set((s) => ({ cash: s.cash + toWallet, earned: s.earned + amount, account }));
    get().toast(`+${money(amount)} · ${why}${toLoan > 0 ? ` (${money(toLoan)} to your loan)` : ""}`, "cash");
  },

  toast: (text, tone = "info") => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3800);
  },

  openDialog: (id, completesStep = false, then) => {
    sfx("blip");
    set({ dialog: { id, line: 0, reply: null, good: 0, completesStep, then }, prompt: null });
  },

  nextLine: () => {
    const d = get().dialog;
    if (!d) return;
    const lines = DIALOGS[d.id];
    if (lines[d.line]?.choices && d.reply === null) return; // must choose first
    if (d.line + 1 < lines.length) {
      sfx("blip");
      set({ dialog: { ...d, line: d.line + 1, reply: null } });
      return;
    }
    set({ dialog: null });
    if (d.good > 0) get().pay(d.good * 100, d.good === 1 ? "1 helpful answer" : `${d.good} helpful answers`);
    if (d.completesStep) get().completeStep();
    d.then?.();
  },

  choose: (index) => {
    const d = get().dialog;
    if (!d || d.reply !== null) return;
    const choice = DIALOGS[d.id][d.line]?.choices?.[index];
    if (!choice) return;
    sfx(choice.good ? "good" : "bad");
    set({ dialog: { ...d, reply: choice.reply, good: d.good + (choice.good ? 1 : 0) } });
  },

  completeStep: () => {
    const { progress } = get();
    if (!currentStep(progress)) return;
    const { progress: next, finished, started } = advance(progress);
    set({ progress: next });
    if (!finished) {
      sfx("step");
      return;
    }
    if (finished.setsStages) set((s) => ({ stages: { ...s.stages, ...finished.setsStages } }));
    get().pay(finished.reward, finished.title);
    if (finished.ending) {
      sfx("fanfare");
      set({ phase: "ending" });
      return;
    }
    sfx("fanfare");
    get().toast(`${finished.chapter} complete: ${finished.title}`);
    const after = () => {
      if (!started) return;
      if (started.revealsHero) set({ heroRevealed: true });
      if (started.intro) get().openDialog(started.intro);
    };
    if (finished.outro) {
      get().openDialog(finished.outro);
      // Queue the next mission's call for when the outro closes.
      const unsub = useGame.subscribe((s) => {
        if (s.dialog === null) {
          unsub();
          setTimeout(after, 600);
        }
      });
    } else {
      setTimeout(after, 1200);
    }
  },

  openMinigame: (kind, title) => set({ minigame: { kind, title }, prompt: null }),

  finishMinigame: (success) => {
    set({ minigame: null });
    if (success) get().completeStep();
  },

  setShop: (open) => set({ shopOpen: open, prompt: open ? null : get().prompt }),

  setMap: (open) => set({ mapOpen: open }),
  toggleMap: () => set((s) => ({ mapOpen: !s.mapOpen })),
  setPin: (pin) => set({ pin }),

  askAboutElephant: () => {
    if (get().elephant === "none") set({ elephant: "asked" });
    get().openDialog(get().elephant === "found" ? "rosa_thanks" : "rosa_elephant");
  },

  findElephant: () => {
    if (get().elephant === "found") return;
    sfx("fanfare");
    set((s) => ({ elephant: "found", owned: { ...s.owned, elephant: true } }));
    get().pay(ELEPHANT_REWARD, "Found Peanut for Rosa");
    get().toast(`${GEAR.elephant.name} is yours to ride. Press ${GEAR.elephant.key} to call her.`);
  },

  startDelivery: (now) => {
    if (get().delivery) return;
    const drop = nextDrop(get().deliveries);
    sfx("pickup");
    set({ delivery: { drop, started: now, limit: deliveryLimit(drop) } });
    get().toast(`Panels loaded. Deliver to ${drop.label} within ${deliveryLimit(drop)} s for a bonus.`);
  },

  finishDelivery: (now) => {
    const d = get().delivery;
    if (!d) return;
    const onTime = now - d.started <= d.limit;
    set((s) => ({ delivery: null, deliveries: s.deliveries + 1 }));
    get().pay(DELIVERY_PAY + (onTime ? DELIVERY_BONUS : 0), onTime ? "Delivery, on time" : "Delivery");
  },

  cancelDelivery: () => {
    if (!get().delivery) return;
    set({ delivery: null });
    get().toast("Delivery cancelled. The panels went back to the factory.");
  },

  buyGear: (id) => {
    const s = get();
    const check = canBuy(s.cash, s.owned, id, s.unlimited);
    if (!check.ok) {
      sfx("bad");
      get().toast(check.reason ?? "Can't buy that yet");
      return;
    }
    const next = buy(s.cash, s.owned, id, s.unlimited);
    sfx("fanfare");
    set({ cash: next.cash, owned: next.owned, ...(isVehicle(id) ? { car: id } : {}) });
    get().toast(isVehicle(id) ? `${GEAR[id].name} is yours. Press 2 and it comes to you.` : `${GEAR[id].name} is yours. Press ${GEAR[id].key} to use it.`);
    // "Buy the jetpack" story step completes itself.
    const step = currentStep(get().progress);
    if (step?.kind === "own" && step.gear === id) get().completeStep();
  },

  collectBlueprint: (id) => {
    if (get().blueprints.includes(id)) return;
    set((s) => ({ blueprints: [...s.blueprints, id] }));
    get().pay(BLUEPRINT_VALUE, "Lost blueprint found");
  },

  goatHome: (id) => {
    if (get().goatsHome.includes(id)) return;
    set((s) => ({ goatsHome: [...s.goatsHome, id] }));
    get().pay(GOAT_VALUE, "Goat returned to Gail");
  },

  meetGail: () => set({ metGail: true }),

  setPrompt: (text) => {
    if (get().prompt !== text) set({ prompt: text });
  },

  toggleHelp: () => set((s) => ({ showHelp: !s.showHelp })),

  keepExploring: () => set({ phase: "playing" }),

  selectCar: (id) => set({ car: id }),

  toggleCheat: () => {
    const on = !get().unlimited;
    set({ unlimited: on });
    sfx(on ? "fanfare" : "switch");
    get().toast(on ? "Cheat on: unlimited money." : "Cheat off.");
  },

  spend: (amount) => {
    const s = get();
    if (s.unlimited) return true;
    if (s.cash < amount) {
      sfx("bad");
      get().toast(`You need ${money(amount - s.cash)} more`);
      return false;
    }
    set({ cash: s.cash - amount });
    return true;
  },

  setPanel: (panel) => set({ panel, prompt: null }),

  startJob: (kind, kitchen) => set({ job: { kind, kitchen, seed: Math.floor(Math.random() * 1e9) } }),

  finishJob: (amount, why, done = true) => {
    const job = get().job;
    set({ job: null });
    if (!job) return;
    if (done && OFFICE_JOBS.includes(job.kind)) set((s) => ({ office: { ...s.office, tasks: s.office.tasks + 1 } }));
    if (amount > 0) get().pay(amount, why);
    const o = get().office;
    if (OFFICE_JOBS.includes(job.kind) && earnedRank(o.tasks) > o.rank) get().toast("You've earned a promotion. Go and see Daniel.");
  },

  bankDeposit: (amount) => {
    const s = get();
    const r = deposit(s.unlimited ? Math.max(s.cash, amount) : s.cash, s.account, amount);
    set({ cash: s.unlimited ? s.cash : r.cash, account: r.account });
    sfx("blip");
  },
  bankWithdraw: (amount) => {
    const s = get();
    const r = withdraw(s.cash, s.account, amount);
    set({ cash: r.cash, account: r.account });
    sfx("cash");
  },
  bankBorrow: (amount) => {
    const s = get();
    const r = borrow(s.cash, s.account, s.earned, amount);
    if (r.borrowed <= 0) {
      sfx("bad");
      get().toast("The bank can't lend you more yet. Earn more, or pay down your loan.");
      return;
    }
    set({ cash: r.cash, account: r.account });
    sfx("cash");
    get().toast(`Borrowed ${money(r.borrowed)}. You owe ${money(r.account.owed)}.`);
  },
  bankRepay: (amount) => {
    const s = get();
    const r = repay(s.unlimited ? Math.max(s.cash, amount) : s.cash, s.account, amount);
    set({ cash: s.unlimited ? s.cash : r.cash, account: r.account });
    sfx("blip");
    if (r.account.owed === 0 && s.account.owed > 0) get().toast("Loan paid off.");
  },
  tickBank: (now) => {
    const { account, interest } = accrue(get().account, now);
    if (account === get().account) return;
    set({ account });
    if (interest > 0) get().toast(`Savings interest +${money(interest)}`, "cash");
  },

  buyMeal: (kitchen, now) => {
    const meal = MEALS[kitchen];
    if (!get().spend(meal.price)) return;
    sfx("pickup");
    set({ boost: { kind: meal.boost, until: now + BOOST_SECONDS } });
    get().toast(`${meal.name}: ${meal.blurb}`);
  },
  tickBoost: (now) => {
    const b = get().boost;
    if (b && now >= b.until) {
      set({ boost: null });
      get().toast(b.kind === "run" ? "Your energy boost has worn off." : b.kind === "fuel" ? "Your jetpack boost has worn off." : "Your shawarma boost has worn off.");
    }
  },

  setOutfit: (outfit, cost) => {
    if (cost > 0 && !get().spend(cost)) return;
    set({ outfit });
    sfx("fanfare");
    get().toast(cost > 0 ? `New look: ${money(cost)}. Looking sharp.` : "New look saved.");
  },

  meetStaff: (id) => {
    if (get().office.met.includes(id)) return;
    set((s) => ({ office: { ...s.office, met: [...s.office.met, id] } }));
  },

  talk: (who) => {
    if (get().talked.includes(who)) return false;
    set((s) => ({ talked: [...s.talked, who] }));
    return true;
  },
  setElias: (step) => set({ elias: step }),
  setCoop: (step) => set({ coop: step }),
  finishFishing: (fish) => {
    set({ job: null });
    if (fish > 0) get().pay(fish * FISH_PAY, fish === 1 ? "1 fish caught" : `${fish} fish caught`);
    if (get().elias === "found") {
      set({ elias: "done" });
      sfx("fanfare");
      get().pay(ELIAS_REWARD, "Elias's tackle box");
      get().toast("Elias says you can fish from his jetty any time.");
    }
  },
  finishCoop: () => {
    if (get().coop !== "riding") return;
    set({ coop: "done" });
    sfx("fanfare");
    get().pay(COOP_PAY, "Co-op student placed at the factory");
  },

  buyParcel: (lot, price, now) => {
    if (get().land.step !== "none") return;
    if (!get().spend(price)) return;
    sfx("fanfare");
    set({ land: { lot, step: "bought", since: now, stage: -1 } });
    get().toast("The land is yours. Go and walk the parcel to survey it; it's marked on your map.");
  },
  surveyParcel: (now) => {
    const l = get().land;
    if (l.step !== "bought") return;
    sfx("step");
    set({ land: { ...l, step: "surveyed", since: now } });
    get().toast("Survey done. Back to City Hall to apply for your building permit.");
  },
  filePermit: (now) => {
    const l = get().land;
    if (l.step !== "surveyed" || !l.lot) return;
    sfx("fanfare");
    set((s) => ({ land: { ...l, step: "building", since: now, stage: 0 }, stages: { ...s.stages, [l.lot!]: LAND_STAGES[0] }, stagesVersion: s.stagesVersion + 1 }));
    get().toast("Permit approved. Caivan's crew has started digging. Design your home while it goes up.");
  },
  setHome: (design) => {
    set((s) => ({ home: validDesign(design), stagesVersion: s.stagesVersion + 1 }));
    sfx("good");
    get().toast("Your home's design is saved. It shows on your lot once the crew finishes.");
  },
  tickLand: (now) => {
    const s = get();
    const l = s.land;
    if (l.step === "building" && l.lot && now - l.since >= LAND_STAGE_SECONDS) {
      const next = l.stage + 1;
      if (next >= LAND_STAGES.length) {
        // Finished: the house stands, ready for its tenants, and starts paying rent.
        set({ land: { ...l, step: "done", since: now, stage: next }, stages: { ...s.stages, [l.lot]: "ready" }, rentLast: now, stagesVersion: s.stagesVersion + 1 });
        sfx("fanfare");
        get().toast(`Your house is finished! Its tenants pay ${money(RENT)} every ${RENT_SECONDS / 60} minutes.`);
      } else {
        set({ land: { ...l, since: now, stage: next }, stages: { ...s.stages, [l.lot]: LAND_STAGES[next] }, stagesVersion: s.stagesVersion + 1 });
        get().toast(`Your house: ${LAND_STAGES[next]}.`);
      }
    }
    if (l.step === "done" && now - s.rentLast >= RENT_SECONDS) {
      set({ rentLast: now });
      get().pay(RENT, "Rent from your house");
    }
  },

  promote: () => {
    const o = get().office;
    const next = earnedRank(o.tasks);
    if (next <= o.rank) return false;
    set({ office: { ...o, rank: next } });
    sfx("fanfare");
    get().toast(`Promoted to ${RANKS[next].title}. Desk work now pays ×${RANKS[next].pay}.`);
    return true;
  },
}));

/** Title and chapter of the active mission, for the HUD. */
export function objective(progress: Progress) {
  const m = currentMission(progress);
  const step = currentStep(progress);
  return m && step ? { chapter: m.chapter, title: m.title, text: step.text } : null;
}

// Realistic people tint the player's model with the outfit from the wardrobe (models/PersonModel.tsx).
registerPlayerOutfit(() => useGame.getState().outfit);

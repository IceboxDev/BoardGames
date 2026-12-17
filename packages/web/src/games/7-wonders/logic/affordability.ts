import { getLeaderDef, LEADER_BY_NAME } from "@boardgames/core/games/7-wonders/expansions/defs";
import type {
  BuildWonderAction,
  CardId,
  DiscardAction,
  Fleet,
  Payment,
  PlayCardAction,
} from "@boardgames/core/games/7-wonders/types";
import { cardIdName, isLeaderCardId, leaderNameOf } from "@boardgames/core/games/7-wonders/types";
import { defOf } from "../card-utils";

/**
 * The build and wonder moves of one turn, already unwrapped from Babylon's
 * `play-seventh`; with Leaders also a Recruitment turn's `recruit` (as
 * `leader:<name>`, so a Leader in the hand is a card like any other).
 */
export type InnerAction =
  | PlayCardAction
  | BuildWonderAction
  | DiscardAction
  | { type: "recruit"; cardId: CardId; leader: string };

/** How a card in your hand can be built right now — read off the legal moves only. */
export type BuildPrice =
  | { kind: "chain" }
  | { kind: "free" }
  /** `coins` in all: `bank` of them the card's own printed coin cost, the rest to neighbours. */
  | { kind: "coins"; coins: number; bank?: number }
  | { kind: "olympia" }
  | { kind: "none"; reason: string };

export interface CardOptions {
  price: BuildPrice;
  /** Every way to pay for building it. */
  play: Payment[];
  /** Every way to pay for a wonder stage with it (participation dupes removed). */
  wonder: Payment[];
  canDiscard: boolean;
  canParticipate: boolean;
  // ── Leaders / Cities / Armada (empty / false / null in a base game) ──
  /** Every move this card has (for the expansion extras: a Fleet, a stage, a sale for Yellow). */
  actions: InnerAction[];
  /** Armada: the Fleet a build of this card may also advance (its colour's). */
  fleet: Fleet | null;
  /** Armada: the ways to build it AND advance `fleet` (a chained / free card pays the step alone). */
  fleetPlay: Payment[];
  /** Armada: what building it with the Fleet step costs in all (trade + printed coins + the step's). */
  fleetPrice: BuildPrice | null;
  /** Armada: the Fleet a wonder stage may also advance (the Shipyard's wonder track). */
  wonderFleet: Fleet | null;
  /** Armada: the ways to build a stage AND advance `wonderFleet`. */
  wonderFleetPay: Payment[];
  /** Armada: it may be sold for a free Yellow Fleet step instead of 3 coins. */
  canSellYellow: boolean;
  /** Siracusa: the stages it can build, in any order (empty for a board built in order). */
  stages: number[];
  /** Leaders: a Leader that can be recruited this turn. */
  recruit: boolean;
}

/** Coins a payment sends anywhere: the neighbours, two seats away, the reserve. */
export function paymentTotal(p: Payment): number {
  return p.kind === "resources"
    ? p.left + p.right + (p.farLeft ?? 0) + (p.farRight ?? 0) + (p.bank ?? 0)
    : 0;
}

/** Distinct payments, cheapest first (chains and free builds lead). */
export function sortPayments(payments: Payment[]): Payment[] {
  const seen = new Set<string>();
  const out: Payment[] = [];
  for (const p of payments) {
    const key = paymentKey(p);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  const rank = (p: Payment) => (p.kind === "chain" ? -2 : p.kind === "free-build" ? -1 : 0);
  return out.sort((a, b) => rank(a) - rank(b) || paymentTotal(a) - paymentTotal(b));
}

/** One payment's identity (the base split, plus the expansions' far and reserve coins). */
export function paymentKey(p: Payment): string {
  if (p.kind !== "resources") return p.kind;
  return `r:${p.left}:${p.right}:${p.farLeft ?? 0}:${p.farRight ?? 0}:${p.bank ?? 0}`;
}

/**
 * `bank` is the card's own coin cost (Clay Pit, Ore Vein… print 1 coin):
 * paid with any way of paying except a chain or Olympia's free build.
 */
export function priceOf(play: Payment[], alreadyBuilt: boolean, bank = 0): BuildPrice {
  if (play.some((p) => p.kind === "chain")) return { kind: "chain" };
  const coins = play.filter((p) => p.kind === "resources").map((p) => paymentTotal(p) + bank);
  const min = coins.length > 0 ? Math.min(...coins) : null;
  if (min === 0) return { kind: "free" };
  if (play.some((p) => p.kind === "free-build")) return { kind: "olympia" };
  if (min !== null)
    return bank > 0 ? { kind: "coins", coins: min, bank } : { kind: "coins", coins: min };
  return {
    kind: "none",
    reason: alreadyBuilt ? "Already in your city" : "Can't afford it, even buying from neighbours",
  };
}

/** Everything each hand card can do this turn, keyed by card. */
export function cardOptions(
  hand: readonly CardId[],
  actions: readonly InnerAction[],
  tableau: readonly CardId[],
  /** Armada: the coins printed on each Fleet's next step (0 when unknown). */
  stepCoins: (fleet: Fleet) => number = () => 0,
  /** Leaders: the Age, for a Leader whose printed cost is the Age. */
  age = 1,
): Map<CardId, CardOptions> {
  const built = new Set(tableau.map(cardIdName));
  const out = new Map<CardId, CardOptions>();
  for (const id of hand) {
    const mine = actions.filter((a) => a.cardId === id);
    const plays = mine.flatMap((a) => (a.type === "play-card" ? [a] : []));
    const builds = mine.flatMap((a) => (a.type === "build-wonder" ? [a] : []));
    const play = sortPayments(plays.filter((a) => !a.fleet).map((a) => a.payment));
    const wonder = sortPayments(builds.filter((a) => !a.fleet).map((a) => a.payment));
    const fleetPlays = plays.filter((a) => a.fleet);
    const fleet = fleetPlays[0]?.fleet ?? null;
    const wonderFleet = builds.find((a) => a.fleet)?.fleet ?? null;
    const bank = isLeaderCardId(id) ? 0 : (defOf(id).cost.coins ?? 0);
    const stages = [
      ...new Set(builds.flatMap((a) => (a.stage === undefined ? [] : [a.stage]))),
    ].sort();
    out.set(id, {
      price: isLeaderCardId(id)
        ? leaderPrice(
            id,
            mine.some((a) => a.type === "recruit"),
            age,
          )
        : priceOf(play, built.has(cardIdName(id)), bank),
      play,
      wonder,
      canDiscard: mine.some((a) => a.type === "discard" && !a.sellFor),
      canParticipate: mine.some((a) => a.type === "build-wonder" && a.participate === true),
      actions: mine,
      fleet,
      fleetPlay: sortPayments(fleetPlays.map((a) => a.payment)),
      fleetPrice:
        fleet && fleetPlays.length > 0 ? fleetPriceOf(fleetPlays, bank, stepCoins(fleet)) : null,
      wonderFleet,
      wonderFleetPay: sortPayments(builds.filter((a) => a.fleet).map((a) => a.payment)),
      canSellYellow: mine.some((a) => a.type === "discard" && a.sellFor === "yellow"),
      stages,
      recruit: mine.some((a) => a.type === "recruit"),
    });
  }
  return out;
}

/** A Leader's printed price on a Recruitment turn (discounts are applied when recruited). */
function leaderPrice(id: CardId, recruit: boolean, age: number): BuildPrice {
  if (!recruit) return { kind: "none", reason: "Can't pay to recruit this Leader" };
  const name = leaderNameOf(id);
  const cost = LEADER_BY_NAME.has(name) ? getLeaderDef(name).cost : 0;
  const coins = cost === "age" ? age : cost;
  return coins === 0 ? { kind: "free" } : { kind: "coins", coins, bank: coins };
}

/** The cheapest way to build a card with its Fleet's step: trade, the card's coins (unless chained or free), the step's coins. */
function fleetPriceOf(plays: readonly PlayCardAction[], bank: number, step: number): BuildPrice {
  const totals = plays.map((a) => paymentTotal(a.payment) + (a.via ? 0 : bank) + step);
  const coins = Math.min(...totals);
  return coins === 0 ? { kind: "free" } : { kind: "coins", coins };
}

/**
 * The move a build makes once its way of paying is known: the same card, the
 * same intent, the Fleet step on or off, Edifice participation, Siracusa's stage.
 */
export function resolveBuild(
  opts: CardOptions,
  intent: "play" | "wonder",
  payment: Payment,
  extras: { fleet: boolean; participate?: boolean; stage?: number },
): PlayCardAction | BuildWonderAction | null {
  const key = paymentKey(payment);
  // A chained or free card's step-only payment first: it skips the card's own coins.
  const ordered = [...opts.actions].sort(
    (a, b) => Number(a.type === "play-card" && !a.via) - Number(b.type === "play-card" && !b.via),
  );
  for (const a of ordered) {
    if (paymentKey("payment" in a ? a.payment : { kind: "chain" }) !== key) continue;
    if (intent === "play" && a.type === "play-card" && Boolean(a.fleet) === extras.fleet) return a;
    if (
      intent === "wonder" &&
      a.type === "build-wonder" &&
      Boolean(a.fleet) === extras.fleet &&
      Boolean(a.participate) === Boolean(extras.participate) &&
      (extras.stage === undefined || a.stage === extras.stage)
    ) {
      return a;
    }
  }
  return null;
}

/** The ways to pay for a stage (Siracusa: of one stage), with or without its Fleet step. */
export function wonderPayments(
  opts: CardOptions,
  extras: { fleet: boolean; participate?: boolean; stage?: number },
): Payment[] {
  return sortPayments(
    opts.actions.flatMap((a) =>
      a.type === "build-wonder" &&
      Boolean(a.fleet) === extras.fleet &&
      (!extras.participate || a.participate === true) &&
      (extras.stage === undefined || a.stage === extras.stage)
        ? [a.payment]
        : [],
    ),
  );
}

/** "Free", "Chain", "3" — the short price a button or badge shows. */
export function priceLabel(price: BuildPrice): string {
  switch (price.kind) {
    case "chain":
      return "Chain";
    case "free":
      return "Free";
    case "olympia":
      return "Olympia";
    case "coins":
      return String(price.coins);
    case "none":
      return "—";
  }
}

/** A price in words — a tooltip, or the line under the card sheet's buttons. */
export function priceTitle(price: BuildPrice): string {
  switch (price.kind) {
    case "none":
      return `${price.reason} — you can still build a wonder stage with it or sell it`;
    case "coins":
      return coinsSentence(price.coins, price.bank ?? 0);
    case "chain":
      return "Free — you own the card it chains from";
    case "olympia":
      return "Free with your Statue of Zeus";
    case "free":
      return "Build it free";
  }
}

function coinsSentence(coins: number, bank: number): string {
  const n = (k: number) => `${k} coin${k === 1 ? "" : "s"}`;
  if (bank === 0) return `Build for ${n(coins)} to your neighbours`;
  if (bank === coins) return `Build for ${n(coins)} — its printed cost, paid to the bank`;
  return `Build for ${n(coins)}: ${n(bank)} to the bank, ${n(coins - bank)} to your neighbours`;
}

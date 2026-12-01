import type { CardId, Payment } from "@boardgames/core/games/7-wonders/types";
import { cardIdName } from "@boardgames/core/games/7-wonders/types";
import { defOf } from "../card-utils";

/** The build and wonder moves of one turn, already unwrapped from Babylon's `play-seventh`. */
export type InnerAction =
  | { type: "play-card"; cardId: CardId; payment: Payment }
  | {
      type: "build-wonder";
      cardId: CardId;
      payment: { kind: "resources"; left: number; right: number };
      participate?: boolean;
    }
  | { type: "discard"; cardId: CardId };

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
}

export function paymentTotal(p: Payment): number {
  return p.kind === "resources" ? p.left + p.right : 0;
}

/** Distinct payments, cheapest first (chains and free builds lead). */
export function sortPayments(payments: Payment[]): Payment[] {
  const seen = new Set<string>();
  const out: Payment[] = [];
  for (const p of payments) {
    const key = p.kind === "resources" ? `r:${p.left}:${p.right}` : p.kind;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  const rank = (p: Payment) => (p.kind === "chain" ? -2 : p.kind === "free-build" ? -1 : 0);
  return out.sort((a, b) => rank(a) - rank(b) || paymentTotal(a) - paymentTotal(b));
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
): Map<CardId, CardOptions> {
  const built = new Set(tableau.map(cardIdName));
  const out = new Map<CardId, CardOptions>();
  for (const id of hand) {
    const mine = actions.filter((a) => a.cardId === id);
    const play = sortPayments(mine.flatMap((a) => (a.type === "play-card" ? [a.payment] : [])));
    const wonder = sortPayments(
      mine.flatMap((a) => (a.type === "build-wonder" ? [a.payment] : [])),
    );
    out.set(id, {
      price: priceOf(play, built.has(cardIdName(id)), defOf(id).cost.coins ?? 0),
      play,
      wonder,
      canDiscard: mine.some((a) => a.type === "discard"),
      canParticipate: mine.some((a) => a.type === "build-wonder" && a.participate === true),
    });
  }
  return out;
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

/**
 * Every legal action in a Leaders / Cities / Armada game (complete: the server
 * accepts only what this enumerates). Card turns add the Naval Construction
 * (`fleet`), sales for a Yellow step (`sellFor`), Siracusa's stage pick (`stage`)
 * and the expansions' free builds; the Leaders draft, Recruitment and the Cities
 * Coin-loss choice are simultaneous steps; the rest are pending choices.
 */
import { getEdificeDef } from "../edifice";
import type {
  BuildWonderAction,
  CardId,
  Cost,
  DiscardAction,
  Fleet,
  GameState,
  Payment,
  PlayCardAction,
  PlayerState,
  ResourcePayment,
  SevenWondersAction,
} from "../types";
import { cardIdName, FLEETS, isLeaderCardId, leaderCardId, turnsPerAge } from "../types";
import { nextStepCost, openFleets, wonderFleet } from "./armada-engine";
import {
  buildableStages,
  countCardColor,
  effectsOfKind,
  fleetPosition,
  hasEffect,
  LAST_SPACE,
} from "./board";
import type { AnyCardDef } from "./defs";
import { getAnyCardDef, getAnySide } from "./defs";
import { recruitCost } from "./leaders-engine";
import { addCosts, costIsFree, discounted, solveExpansionPayments } from "./payment";

export type BuildAction = PlayCardAction | BuildWonderAction | DiscardAction;

/** Why a card could be built free, besides a chain. */
export interface FreeReasons {
  olympia: boolean;
  ramses: boolean;
  caligula: boolean;
}

export function freeReasons(state: GameState, seat: number, def: AnyCardDef): FreeReasons {
  const p = state.players[seat];
  const stage = (kind: string) => effectsOfKind(p, kind as "free-first-of-color").length > 0;
  const olympia =
    (stage("free-first-of-color") && countCardColor(p, def.color) === 0) ||
    (stage("free-first-of-age") && state.turn === 1) ||
    (stage("free-last-of-age") && state.turn === turnsPerAge(state));
  const ramses = effectsOfKind(p, "free-color").some((e) => e.color === def.color);
  const caligula =
    def.color === "black" &&
    p.freeBlackAge !== state.age &&
    effectsOfKind(p, "free-color-once-per-age").some((e) => e.color === "black");
  return { olympia, ramses, caligula };
}

/** The card's cost under each allowed resource discount (Archimedes, Leonidas, Hammurabi). */
function cardVariants(p: PlayerState, def: AnyCardDef): Cost[] {
  const k = effectsOfKind(p, "resource-discount")
    .filter((e) => e.target === def.color)
    .reduce((sum, e) => sum + e.amount, 0);
  return discounted(def.cost, k);
}

/** A stage's cost: Architect Firm drops its resources, Imhotep one of them. */
function stageVariants(p: PlayerState, cost: Cost): Cost[] {
  if (hasEffect(p, "wonder-stages-no-resources")) return [{ coins: cost.coins ?? 0 }];
  const k = effectsOfKind(p, "resource-discount")
    .filter((e) => e.target === "wonder")
    .reduce((sum, e) => sum + e.amount, 0);
  return discounted(cost, k);
}

/** A Naval Construction step's cost (Ancient Oasis: one resource fewer). */
function stepVariants(p: PlayerState, fleet: Fleet): Cost[] | null {
  const cost = nextStepCost(p, fleet);
  if (!cost) return null;
  return discounted(cost, hasEffect(p, "naval-construction-discount") ? 1 : 0);
}

function combine(a: Cost[], b: Cost[]): Cost[] {
  return a.flatMap((x) => b.map((y) => addCosts(x, y)));
}

const isFleet = (c: string): c is Fleet => (FLEETS as readonly string[]).includes(c);

function playActions(state: GameState, seat: number, cardId: CardId): PlayCardAction[] {
  const p = state.players[seat];
  const def = getAnyCardDef(cardIdName(cardId));
  const owned = new Set(p.tableau.map(cardIdName));
  if (owned.has(def.name)) return [];
  const out: PlayCardAction[] = [];
  const chain = def.chainFrom?.some((from) => owned.has(from)) ?? false;
  const reasons = freeReasons(state, seat, def);
  const free =
    !chain && !costIsFree(def.cost) && (reasons.olympia || reasons.ramses || reasons.caligula);
  const variants = cardVariants(p, def);
  if (chain) out.push({ type: "play-card", cardId, payment: { kind: "chain" } });
  else {
    for (const payment of solveExpansionPayments(state, seat, variants) ?? []) {
      out.push({ type: "play-card", cardId, payment });
    }
    if (free) out.push({ type: "play-card", cardId, payment: { kind: "free-build" } });
  }
  // Armada: the card's colour Fleet, its step paid with the card.
  const fleet = isFleet(def.color) ? def.color : null;
  const steps = fleet && state.expansions?.armada ? stepVariants(p, fleet) : null;
  if (fleet && steps) {
    if (chain || free) {
      const via = chain ? "chain" : "free";
      for (const payment of solveExpansionPayments(state, seat, steps) ?? []) {
        out.push({ type: "play-card", cardId, payment, fleet, via });
      }
    }
    if (!chain) {
      for (const payment of solveExpansionPayments(state, seat, combine(variants, steps)) ?? []) {
        out.push({ type: "play-card", cardId, payment, fleet });
      }
    }
  }
  return out;
}

function wonderActions(state: GameState, seat: number, cardId: CardId): BuildWonderAction[] {
  const p = state.players[seat];
  const side = getAnySide(p);
  const out: BuildWonderAction[] = [];
  const edifice = state.edifices?.[state.age - 1];
  const canJoin =
    edifice !== undefined && edifice.status === "project" && !edifice.participants.includes(seat);
  const joinCost = canJoin ? getEdificeDef(edifice.card).cost : 0;
  const fleet = state.expansions?.armada ? wonderFleet(p) : null;
  const steps = fleet ? stepVariants(p, fleet) : null;
  for (const stage of buildableStages(p)) {
    const variants = stageVariants(p, side.stages[stage].cost);
    const extra = side.anyOrder ? { stage } : {};
    const options: { payments: ResourcePayment[] | null; fleet?: Fleet; costs: Cost[] }[] = [
      { payments: solveExpansionPayments(state, seat, variants), costs: variants },
    ];
    if (fleet && steps) {
      const costs = combine(variants, steps);
      options.push({ payments: solveExpansionPayments(state, seat, costs), fleet, costs });
    }
    for (const opt of options) {
      for (const payment of opt.payments ?? []) {
        const base: BuildWonderAction = {
          type: "build-wonder",
          cardId,
          payment,
          ...extra,
          ...(opt.fleet && { fleet: opt.fleet }),
        };
        out.push(base);
        if (canJoin && canAffordJoin(state, seat, payment, opt.costs, joinCost)) {
          out.push({ ...base, participate: true });
        }
      }
    }
  }
  return out;
}

/** Edifice: the stage's payment plus the participation Coins (some cost variant fits). */
function canAffordJoin(
  state: GameState,
  seat: number,
  payment: ResourcePayment,
  costs: Cost[],
  joinCost: number,
): boolean {
  const coins = state.players[seat].coins;
  const trade =
    payment.left +
    payment.right +
    (payment.farLeft ?? 0) +
    (payment.farRight ?? 0) +
    (payment.bank ?? 0);
  const minBank = Math.min(...costs.map((c) => c.coins ?? 0));
  return coins - trade - minBank >= joinCost;
}

function saleActions(state: GameState, seat: number, cardId: CardId): DiscardAction[] {
  const out: DiscardAction[] = [{ type: "discard", cardId }];
  const p = state.players[seat];
  if (state.expansions?.armada && fleetPosition(p, "yellow") < LAST_SPACE) {
    out.push({ type: "discard", cardId, sellFor: "yellow" });
  }
  return out;
}

/** Every way to resolve one Age card: sell, play (paid / chain / free, ± a Fleet), a stage. */
export function cardActions(state: GameState, seat: number, cardId: CardId): BuildAction[] {
  return [
    ...saleActions(state, seat, cardId),
    ...playActions(state, seat, cardId),
    ...wonderActions(state, seat, cardId),
  ];
}

/** A Leader on a Recruitment turn: recruit it, sell it, or bury it under a stage. */
function leaderActions(state: GameState, seat: number, name: string): SevenWondersAction[] {
  const out: SevenWondersAction[] = [];
  if (recruitCost(state, seat, name) <= state.players[seat].coins) {
    out.push({ type: "recruit", leader: name });
  }
  const cardId = leaderCardId(name);
  out.push(...saleActions(state, seat, cardId), ...wonderActions(state, seat, cardId));
  return out;
}

function combos<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (items.length < k) return [];
  const [head, ...rest] = items;
  return [...combos(rest, k - 1).map((c) => [head, ...c]), ...combos(rest, k)];
}

function pendingActions(state: GameState, seat: number): SevenWondersAction[] {
  const choices = pendingChoices(state, seat);
  // A choice that has come to nothing by its turn (every Fleet home, …) is passed.
  return choices.length > 0 ? choices : [{ type: "skip-pending" }];
}

function pendingChoices(state: GameState, seat: number): SevenWondersAction[] {
  const pending = state.pendingQueue[0];
  const p = state.players[seat];
  switch (pending.kind) {
    case "advance-fleet":
      return openFleets(p).map((fleet) => ({ type: "choose-fleet", fleet }));
    case "advance-fleets": {
      const open = openFleets(p);
      if (open.length === 0) return [];
      return combos(open, Math.min(pending.count ?? 2, open.length)).map((fleets) => ({
        type: "choose-fleets",
        fleets,
      }));
    }
    case "island":
      return [...new Set(state.islandOffers?.[seat] ?? [])].map((island) => ({
        type: "pick-island",
        island,
      }));
    case "telesilla":
      return [...new Set(p.militaryTokens.filter((t) => t > 0))].map((value) => ({
        type: "give-victory",
        value,
      }));
    case "entomb":
      return (p.leaders ?? []).map((leader) => ({ type: "entomb", leader }));
    case "recruit-extra":
      return [
        { type: "skip-pending" },
        ...(p.leaderHand ?? [])
          .filter((name) => recruitCost(state, seat, name) <= p.coins)
          .map((leader): SevenWondersAction => ({ type: "recruit", leader })),
      ];
    case "halikarnassos":
    case "discard-build": {
      const owned = new Set(p.tableau.map(cardIdName));
      const seen = new Set<string>();
      const out: SevenWondersAction[] = [{ type: "skip-pending" }];
      for (const cardId of state.discard) {
        const name = cardIdName(cardId);
        if (isLeaderCardId(cardId) || owned.has(name) || seen.has(name)) continue;
        seen.add(name);
        out.push({ type: "pick-discard", cardId });
      }
      return out;
    }
    case "babylon-seventh": {
      const leftover = state.hands[seat][0];
      if (leftover === undefined) return [{ type: "skip-pending" }];
      return cardActions(state, seat, leftover).map((action) => ({ type: "play-seventh", action }));
    }
  }
}

/** Legal actions in a game with any of Leaders / Cities / Armada on. */
export function getExpansionLegalActions(state: GameState, seat: number): SevenWondersAction[] {
  if (state.phase === "choosing-sides") {
    if (state.sideChoices?.[seat] !== null) return [];
    return [
      { type: "choose-side", side: "A" },
      { type: "choose-side", side: "B" },
    ];
  }
  if (state.phase === "selecting") {
    if (state.selections[seat] !== null) return [];
    const p = state.players[seat];
    switch (state.step) {
      case "draft":
        return (state.leaderDraft?.[seat] ?? []).map((leader) => ({
          type: "draft-leader",
          leader,
        }));
      case "recruit": {
        const hand = p.leaderHand ?? [];
        if (hand.length === 0) return [{ type: "skip-pending" }];
        return hand.flatMap((name) => leaderActions(state, seat, name));
      }
      case "coin-loss": {
        const loss = state.coinLoss?.[seat] ?? 0;
        const most = Math.min(loss, p.coins);
        return Array.from({ length: most + 1 }, (_, coins) => ({ type: "pay-loss", coins }));
      }
      default:
        return state.hands[seat].flatMap((cardId) => cardActions(state, seat, cardId));
    }
  }
  if (state.phase === "pending" && state.pendingQueue[0]?.playerIndex === seat) {
    return pendingActions(state, seat);
  }
  return [];
}

export type { Payment };

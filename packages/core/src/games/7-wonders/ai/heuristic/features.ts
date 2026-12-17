import { builtStageEffects, countShields, scienceProfile, tableauNames } from "../../board";
import { getCardDef } from "../../cards";
import { DEBT_TOKEN_VALUE, type EdificeCardDef, getEdificeDef } from "../../edifice";
import { getOwnProduction, getTradeableProduction, solvePayments } from "../../payment";
import { scoreScience } from "../../scoring";
import type { Age, CardColor, Cost, GameState, PlayerState } from "../../types";
import { CARD_COLORS, cardIdName, leftOf, rightOf, turnsPerAge } from "../../types";
import { getWonderDef } from "../../wonders";
import { ageCostBasket, chainsFrom, copiesAt, costKey } from "./catalogue";
import type { HeuristicWeights } from "./weights";

/** VP a war is worth to its winner, by Age. */
const WAR_VP: Record<Age, number> = { 1: 1, 2: 3, 3: 5 };

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** Picks still to come in the current Age (this turn's included while it is open). */
export function picksLeftInAge(state: GameState): number {
  if (state.phase === "game-over") return 0;
  if (state.phase === "selecting" || state.phase === "revealing") {
    return turnsPerAge(state) - state.turn + 1;
  }
  // pending: this turn's picks are made.
  return turnsPerAge(state) - state.turn;
}

/** Picks still to come in the whole game. */
export function picksLeft(state: GameState): number {
  if (state.phase === "game-over") return 0;
  return picksLeftInAge(state) + turnsPerAge(state) * (3 - state.age);
}

/** The coin price of a cost for one seat, cached for one decision. */
export interface Pricer {
  /** Bank coins + cheapest trade, ignoring the coins in hand; null = no one makes it. */
  coins(state: GameState, seat: number, cost: Cost): number | null;
}

const masks = (entries: readonly { mask: number }[]) =>
  entries
    .map((e) => e.mask)
    .sort((a, b) => a - b)
    .join(".");

/**
 * A price cache keyed by what decides a price: the seat's own production, its
 * neighbours' tradeable goods and its trade discounts. The key is worked out
 * once per (position, seat), not once per cost.
 */
export function makePricer(): Pricer {
  const cache = new Map<string, number | null>();
  const keys = new WeakMap<GameState, Map<number, string>>();
  const signature = (state: GameState, seat: number): string => {
    let bySeat = keys.get(state);
    if (!bySeat) {
      bySeat = new Map();
      keys.set(state, bySeat);
    }
    const hit = bySeat.get(seat);
    if (hit !== undefined) return hit;
    const n = state.playerCount;
    const me = state.players[seat];
    const key = [
      seat,
      masks(getOwnProduction(state, seat)),
      masks(getTradeableProduction(state, leftOf(seat, n))),
      masks(getTradeableProduction(state, rightOf(seat, n))),
      discountKey(me),
    ].join("|");
    bySeat.set(seat, key);
    return key;
  };
  return {
    coins(state, seat, cost) {
      const key = `${signature(state, seat)}|${costKey(cost)}`;
      const hit = cache.get(key);
      if (hit !== undefined || cache.has(key)) return hit ?? null;
      // Price with deep pockets: the question is what it costs, not whether it fits today.
      const rich: GameState = {
        ...state,
        players: state.players.map((p, i) => (i === seat ? { ...p, coins: 999 } : p)),
      };
      const first = solvePayments(rich, seat, cost)?.[0];
      const price =
        first === undefined
          ? null
          : (cost.coins ?? 0) + (first.kind === "resources" ? first.left + first.right : 0);
      cache.set(key, price);
      return price;
    },
  };
}

/** Which trade discounts a seat holds (the only part of its board, past production, a price reads). */
function discountKey(me: PlayerState): string {
  const flags: string[] = [];
  for (const id of me.tableau) {
    for (const e of getCardDef(cardIdName(id)).effects) {
      if (e.kind === "trade-discount") flags.push(`${e.resources}:${e.neighbors.join("+")}`);
    }
  }
  for (const e of builtStageEffects(me)) {
    if (e.kind === "trade-discount") flags.push(`${e.resources}:${e.neighbors.join("+")}`);
  }
  return flags.sort().join(",");
}

/** Expected war tokens still to be fought against both neighbours. */
export function militaryValue(state: GameState, seat: number, w: HeuristicWeights): number {
  if (state.phase === "game-over") return 0;
  const n = state.playerCount;
  const mine = countShields(state.players[seat]);
  let value = 0;
  for (const nb of [leftOf(seat, n), rightOf(seat, n)]) {
    const d = mine - countShields(state.players[nb]);
    for (let age = state.age; age <= 3; age++) {
      const tau =
        age === state.age
          ? w.tauNow + w.tauPerPick * picksLeftInAge(state)
          : w.tauNow + w.tauPerAge * (age - state.age);
      const pWin = sigmoid((d - 0.5) / tau);
      const pLose = sigmoid((-d - 0.5) / tau);
      value += pWin * WAR_VP[age as Age] - pLose;
    }
  }
  return value;
}

/** Minus the VP the city's remaining needs will cost: wonder stages and the cards still to come. */
export function economyValue(
  state: GameState,
  seat: number,
  w: HeuristicWeights,
  pricer: Pricer,
): number {
  if (state.phase === "game-over") return 0;
  const perVP = w.coinPerVP[state.age];
  const needVP = (cost: Cost) => {
    const coins = pricer.coins(state, seat, cost);
    return coins === null ? w.impossibleVP : coins / perVP;
  };
  const me = state.players[seat];
  const left = picksLeft(state);
  let value = 0;
  const stages = getWonderDef(me.wonderId).sides[me.side].stages;
  for (let s = me.stagesBuilt; s < stages.length; s++) {
    if (s - me.stagesBuilt >= left) break;
    value -= w.stageWeight * needVP(stages[s].cost);
  }
  for (let age = state.age; age <= 3; age++) {
    const picks = age === state.age ? picksLeftInAge(state) : turnsPerAge(state);
    const builds = picks * w.buildRate;
    if (builds <= 0) continue;
    for (const item of ageCostBasket(age as Age, state.playerCount)) {
      value -= builds * item.share * needVP(item.cost);
    }
  }
  return value;
}

/** Cash in hand beyond its 1/3 VP: it keeps trading open while builds are still ahead. */
export function liquidityValue(state: GameState, seat: number, w: HeuristicWeights): number {
  if (state.phase === "game-over") return 0;
  return w.liquidityPerCoin[state.age] * Math.min(state.players[seat].coins, w.liquidityCap);
}

/** The convex upside of the greens still to come, on top of the science scored now. */
export function scienceValue(state: GameState, seat: number, w: HeuristicWeights): number {
  const k = w.sciGreensPerPick * picksLeft(state);
  if (k <= 0) return 0;
  const { counts, wildcards } = scienceProfile(state.players[seat]);
  const base = scoreScience(counts, wildcards);
  const lo = Math.floor(k);
  const frac = k - lo;
  const at = (extra: number) => scoreScience(counts, wildcards + extra);
  return w.pSci * ((1 - frac) * at(lo) + frac * at(lo + 1) - base);
}

/** The free builds the city's cards open in Ages still to come. */
export function chainValue(
  state: GameState,
  seat: number,
  w: HeuristicWeights,
  pricer: Pricer,
): number {
  if (state.phase === "game-over") return 0;
  const me = state.players[seat];
  const owned = tableauNames(me);
  const perVP = w.coinPerVP[state.age];
  let value = 0;
  for (const name of owned) {
    for (const target of chainsFrom(name)) {
      if (owned.has(target.name) || target.age < state.age) continue;
      if (copiesAt(target, state.playerCount) === 0) continue;
      const window = target.age === state.age ? picksLeftInAge(state) / turnsPerAge(state) : 1;
      if (window <= 0) continue;
      const coins = pricer.coins(state, seat, target.cost);
      const saved = coins === null ? w.impossibleVP : coins / perVP;
      value += w.pChain * window * (saved + w.chainBaseVP);
    }
  }
  return value;
}

/** Wonder powers that pay off later: free builds, the seventh card, a pick from the discard. */
export function stageSpecialsValue(state: GameState, seat: number, w: HeuristicWeights): number {
  const me = state.players[seat];
  let value = 0;
  if (
    state.phase === "pending" &&
    state.pendingQueue.some((p) => p.kind === "halikarnassos" && p.playerIndex === seat) &&
    state.discard.length > 0
  ) {
    value += w.discardPickVP;
  }
  if (state.phase === "game-over") return value;
  const left = picksLeft(state);
  const inAge = picksLeftInAge(state);
  const agesAhead = 3 - state.age;
  for (const effect of builtStageEffects(me)) {
    switch (effect.kind) {
      case "free-first-of-color": {
        const have = new Set(me.tableau.map((id) => colorOf(id)));
        const missing = CARD_COLORS.filter((c) => !have.has(c)).length;
        value += w.freeBuildVP * Math.min(missing, left * 0.4);
        break;
      }
      case "free-first-of-age":
        // The current Age's first pick is behind any pick being weighed.
        value += w.freeBuildVP * agesAhead;
        break;
      case "free-last-of-age":
        value += w.freeBuildVP * (agesAhead + (inAge > 0 ? 1 : 0));
        break;
      case "play-seventh-card":
        value += w.seventhVP * (agesAhead + (inAge > 0 ? 1 : 0));
        break;
      default:
        break;
    }
  }
  return value;
}

function colorOf(id: string): CardColor {
  return cardColor(cardIdName(id));
}

/** Edifice: this Age's open project — its reward if joined and built, its penalty if not joined and failed. */
export function edificeValue(state: GameState, seat: number, w: HeuristicWeights): number {
  if (state.phase === "game-over") return 0;
  const slot = state.edifices?.[state.age - 1];
  if (!slot || slot.status !== "project") return 0;
  const def = getEdificeDef(slot.card);
  const others = state.playerCount - 1;
  const joinsAhead = w.edificeJoinRate * picksLeftInAge(state) * others;
  const pBuilt = slot.pawnsLeft <= 0 ? 1 : Math.min(1, joinsAhead / slot.pawnsLeft);
  const me = state.players[seat];
  return slot.participants.includes(seat)
    ? pBuilt * rewardVP(def, me)
    : -(1 - pBuilt) * penaltyVP(def, me, state.age);
}

function rewardVP(def: EdificeCardDef, me: PlayerState): number {
  let vp = 0;
  for (const r of def.reward) {
    switch (r.kind) {
      case "coins":
        vp += r.amount / 3;
        break;
      case "shield":
        vp += r.amount;
        break;
      case "victory-token":
        vp += r.value;
        break;
      case "remove-defeat-tokens":
        vp += me.militaryTokens.filter((t) => t < 0).length + 1;
        break;
      case "production":
        vp += 1.5;
        break;
      case "points-per-wonder-stage":
        vp += me.stagesBuilt + 1;
        break;
      case "points-per-blue":
        vp += countOf(me, "blue") + 1;
        break;
      case "points-per-color":
        vp += new Set(me.tableau.map(colorOf)).size + 1;
        break;
      case "points-per-brown-grey-set":
        vp += r.amount * (Math.min(countOf(me, "brown"), countOf(me, "grey")) + 0.5);
        break;
      case "duplicate-guild":
        vp += 3;
        break;
    }
  }
  return vp;
}

function penaltyVP(def: EdificeCardDef, me: PlayerState, age: Age): number {
  const p = def.penalty;
  switch (p.kind) {
    case "discard-color":
      return countOf(me, p.color) > 0 ? 1.5 : 0;
    case "coins":
      return me.coins >= p.amount ? p.amount / 3 : Math.abs(DEBT_TOKEN_VALUE[age]);
    case "lose-victory-tokens":
      return Math.min(p.amount, me.victoryTokens.length);
  }
}

function countOf(me: PlayerState, color: CardColor): number {
  return me.tableau.filter((id) => colorOf(id) === color).length;
}

function cardColor(name: string): CardColor {
  return getCardDef(name).color;
}

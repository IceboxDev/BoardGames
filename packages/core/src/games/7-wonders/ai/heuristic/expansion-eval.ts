/**
 * Mason's position evaluation in a Leaders / Cities / Armada game — the
 * expansion terms beside the base features (`features.ts`). Used only when the
 * game has `state.expansions` and the weights carry an `expansion` block; a base
 * game never runs a line of it.
 *
 * What changes against the base evaluation (`evaluate.ts`), term by term:
 * - vp: the same — the real end scoring (`scoreExpansionFinal`: Leaders, Black
 *   cards, Debt, the Blue Fleet, Naval tokens, Islands, the purple cap).
 * - military: the war read with Diplomacy (a token skips my next wars; diplomat
 *   neighbours hand me the next fighter), this Age's Boardings, and the token
 *   effects (Alexander, Gorgo, Nero, Cells / Guardhouse / Prison, Tomyris, Cynisca).
 * - naval (new): each Naval Conflict still ahead, every seat compared.
 * - economy: prices through the expansion payment solver (Bilkis, Black Market,
 *   Islands, the Emporiums, the Wharfs, Smuggler's Cache), stages priced with
 *   Architect Firm / Imhotep.
 * - science: the expansion's science (copies, extra copies, Aganice, Aristotle,
 *   Leaders' and Islands' symbols) with its convex upside.
 * - effects (new): what the effects in play will still give from the builds ahead
 *   (discounts, Coin triggers, free cards, per-card points still growing, Fleet
 *   bonuses, commercial level, Foggy Island) and a build from the discard owed now.
 * Liquidity, chains, wonder specials and Edifice are the base terms.
 *
 * Porting notes (C++ `architect.cpp`): every function here reads only public
 * state and the seat's own; the deck shares are counted from the printed card
 * lists (`deckShare`). Numbers in `ExpansionWeights`.
 */
import { CARDS, GUILDS } from "../../cards";
import { ARMADA_CARDS } from "../../expansions/armada";
import { NAVAL_TOKENS } from "../../expansions/armada-engine";
import {
  bestScience,
  commercialLevelOf,
  countCardColor,
  defeatTokensOf,
  effectsOfKind,
  hasEffect,
  initialResourceOf,
  navalStrengthOf,
  playerEffects,
  scienceInputs,
  shieldsOf,
} from "../../expansions/board";
import { getAnyCardDef, getAnySide } from "../../expansions/defs";
import {
  discounted,
  ownMasks,
  paymentCoins,
  solveExpansionPayments,
} from "../../expansions/payment";
import type { ExpansionCardColor } from "../../expansions/types";
import type { Age, Cost, GameState, PlayerState } from "../../types";
import { cardIdName, leftOf, rightOf, turnsPerAge } from "../../types";
import { ageCostBasket, copiesAt, costKey } from "./catalogue";
import type { ExpansionWeights } from "./expansion-weights";
import {
  chainValue,
  edificeValue,
  liquidityValue,
  type Pricer,
  picksLeft,
  picksLeftInAge,
  stageSpecialsValue,
} from "./features";
import type { HeuristicWeights } from "./weights";

const WAR_VP: Record<Age, number> = { 1: 1, 2: 3, 3: 5 };
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

// ── Pricing ──────────────────────────────────────────────────────────────────

/** What a seat sells its neighbours: its board's resource and its Brown / Grey cards. */
function sellKey(p: PlayerState): string {
  const names = p.tableau
    .filter((id) => {
      const c = getAnyCardDef(cardIdName(id)).color;
      return c === "brown" || c === "grey";
    })
    .map(cardIdName)
    .sort();
  return `${initialResourceOf(p) ?? "-"}:${names.join(",")}`;
}

const TRADE_KINDS = new Set([
  "trade-discount",
  "buy-from-reserve",
  "buy-from-far",
  "neighbor-trade-discount",
  "wonder-resource-discount",
]);

/**
 * The expansion price cache: a cost's coin price (bank + cheapest purchase, coins
 * in hand ignored) through the expansion solver, keyed by what decides a price —
 * the seat's own units, what its neighbours (and, with an Emporium, the seats two
 * away) sell, and its trade effects.
 */
export function makeExpansionPricer(): Pricer {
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
    const trade = playerEffects(me)
      .filter((s) => TRADE_KINDS.has(s.effect.kind))
      .map((s) => JSON.stringify(s.effect))
      .sort();
    const far = trade.some((t) => t.includes("buy-from-far"))
      ? `${sellKey(state.players[(seat + 2) % n])}|${sellKey(state.players[(seat - 2 + 2 * n) % n])}`
      : "";
    const key = [
      seat,
      ownMasks(me)
        .sort((a, b) => a - b)
        .join("."),
      sellKey(state.players[leftOf(seat, n)]),
      sellKey(state.players[rightOf(seat, n)]),
      far,
      trade.join(","),
    ].join("|");
    bySeat.set(seat, key);
    return key;
  };
  return {
    coins(state, seat, cost) {
      const key = `${signature(state, seat)}|${costKey(cost)}`;
      if (cache.has(key)) return cache.get(key) ?? null;
      const rich: GameState = {
        ...state,
        players: state.players.map((p, i) => (i === seat ? { ...p, coins: 999 } : p)),
      };
      const first = solveExpansionPayments(rich, seat, [cost])?.[0];
      const price = first === undefined ? null : (cost.coins ?? 0) + paymentCoins(first);
      cache.set(key, price);
      return price;
    },
  };
}

// ── The decks, from the printed lists ───────────────────────────────────────

const shares = new Map<string, ReadonlyMap<ExpansionCardColor, number>>();

/**
 * Share of an Age's deck of each colour at this table and with these
 * expansions (Cities: one Black card per seat; Armada: one Armada card per seat,
 * by the colours of the Age's printed Armada cards usable at this count).
 */
export function deckShare(state: GameState, age: Age, color: ExpansionCardColor): number {
  const x = state.expansions;
  const n = state.playerCount;
  const memo = `${age}:${n}:${x?.cities ? 1 : 0}:${x?.armada ? 1 : 0}`;
  let table = shares.get(memo);
  if (!table) {
    const counts = new Map<ExpansionCardColor, number>();
    const add = (c: ExpansionCardColor, k: number) => counts.set(c, (counts.get(c) ?? 0) + k);
    for (const def of CARDS) if (def.age === age) add(def.color, copiesAt(def, n));
    if (age === 3) add("purple", Math.min(n + 2, GUILDS.length));
    if (x?.cities) add("black", n);
    if (x?.armada) {
      const usable = ARMADA_CARDS.filter((c) => c.age === age && (c.minPlayers ?? 3) <= n);
      for (const c of usable) add(c.color, n / usable.length);
    }
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    table = new Map([...counts].map(([c, k]) => [c, k / total]));
    shares.set(memo, table);
  }
  return table.get(color) ?? 0;
}

/** Age cards of a colour the seat can still expect to build. */
export function expectedBuilds(
  state: GameState,
  color: ExpansionCardColor,
  x: ExpansionWeights,
): number {
  if (state.phase === "game-over") return 0;
  let k = 0;
  for (let age = state.age; age <= 3; age++) {
    const picks = age === state.age ? picksLeftInAge(state) : turnsPerAge(state);
    k += picks * x.buildShare * deckShare(state, age as Age, color);
  }
  return k;
}

/** Wonder stages still to build that the picks ahead leave room for. */
function stagesLeft(state: GameState, me: PlayerState): number {
  if (state.phase === "game-over") return 0;
  return Math.max(0, Math.min(getAnySide(me).stages.length - me.stagesBuilt, picksLeft(state)));
}

/** Leaders Recruitment turns still ahead (this Age's if not yet played). */
function recruitmentsLeft(state: GameState): number {
  if (!state.expansions?.leaders || state.phase === "game-over") return 0;
  const now = state.step === "recruit" || state.step === "draft" ? 1 : 0;
  return 3 - state.age + now;
}

// ── Military ─────────────────────────────────────────────────────────────────

/** The seats `seat` fights at this Age's end: Diplomacy skips diplomats; Boardings add fights. */
function opponentsNow(state: GameState, seat: number): number[] {
  const dip = (i: number) => (state.players[i].diplomacy ?? 0) > 0;
  const out: number[] = [];
  if (!dip(seat)) {
    const fighters = state.players.map((_, i) => i).filter((i) => !dip(i));
    const m = fighters.length;
    const k = fighters.indexOf(seat);
    if (m === 2) out.push(fighters[1 - k]);
    else if (m > 2) out.push(fighters[(k - 1 + m) % m], fighters[(k + 1) % m]);
  }
  for (const b of state.boardings ?? []) {
    if (b.from === seat && b.to !== seat) out.push(b.to);
    else if (b.to === seat && b.from !== seat) out.push(b.from);
  }
  return out;
}

/** VP a Military Victory token of this Age is worth to me beyond its own value. */
function victoryBonus(me: PlayerState, age: Age): number {
  let bonus = 0;
  for (const e of effectsOfKind(me, "points-per-victory-token")) {
    if (e.tokenValue === undefined || e.tokenValue === WAR_VP[age]) bonus += e.amount;
  }
  for (const e of effectsOfKind(me, "coins-on"))
    if (e.on === "victory-token") bonus += e.amount / 3;
  // Gorgo: a pair of equal tokens scores their value — half of it per token.
  if (hasEffect(me, "points-per-victory-pair")) bonus += WAR_VP[age] / 2;
  return bonus;
}

/** Expected war tokens still ahead, as the expansions change the wars. */
export function militaryValueX(state: GameState, seat: number, w: HeuristicWeights): number {
  if (state.phase === "game-over") return 0;
  const n = state.playerCount;
  const shields = state.players.map(shieldsOf);
  const me = state.players[seat];
  const skip = me.diplomacy ?? 0;
  const loseCost = hasEffect(me, "defeats-to-winner") ? 0 : 1;
  let value = 0;
  let pClean = 1;
  for (let age = state.age; age <= 3; age++) {
    const ahead = age - state.age;
    // My Diplomacy tokens skip my next wars, one each (Boardings are fought all the same).
    const opponents =
      ahead === 0
        ? opponentsNow(state, seat)
        : ahead < skip
          ? []
          : [leftOf(seat, n), rightOf(seat, n)];
    const tau =
      ahead === 0
        ? w.tauNow + w.tauPerPick * picksLeftInAge(state)
        : w.tauNow + w.tauPerAge * ahead;
    const winVP = WAR_VP[age as Age] + victoryBonus(me, age as Age);
    for (const nb of opponents) {
      const d = shields[seat] - shields[nb];
      const pWin = sigmoid((d - 0.5) / tau);
      const pLose = sigmoid((-d - 0.5) / tau);
      // Tomyris beaten hands me her Defeat too.
      const taken = hasEffect(state.players[nb], "defeats-to-winner") ? 1 : 0;
      value += pWin * (winVP - taken) - pLose * loseCost;
      if (loseCost > 0) pClean *= 1 - pLose;
    }
  }
  // Cynisca: her points (counted now) last only while no Defeat comes.
  if (defeatTokensOf(me).length === 0) {
    for (const e of effectsOfKind(me, "points-if-no-defeats")) value -= e.amount * (1 - pClean);
  }
  return value;
}

// ── Naval Conflicts ──────────────────────────────────────────────────────────

/** Expected Naval tokens still ahead: every seat's strength compared, Age by Age. */
export function navalValue(state: GameState, seat: number, x: ExpansionWeights): number {
  if (!state.expansions?.armada || state.phase === "game-over") return 0;
  const strengths = state.players.map(navalStrengthOf);
  const mine = strengths[seat];
  const optOut = hasEffect(state.players[seat], "naval-opt-out");
  let value = 0;
  for (let age = state.age; age <= 3; age++) {
    const ahead = age - state.age;
    const tau =
      ahead === 0
        ? x.navalTauNow + x.navalTauPerPick * picksLeftInAge(state)
        : x.navalTauNow + x.navalTauPerAge * ahead;
    const beat: number[] = [];
    const lose: number[] = [];
    strengths.forEach((s, j) => {
      if (j === seat) return;
      beat.push(sigmoid((mine - s - 0.5) / tau));
      lose.push(sigmoid((s - mine - 0.5) / tau));
    });
    const pFirst = beat.reduce((a, b) => a * b, 1);
    const pLast = lose.reduce((a, b) => a * b, 1);
    let pSecond = 0;
    for (let k = 0; k < lose.length; k++) {
      let p = lose[k];
      for (let j = 0; j < beat.length; j++) if (j !== k) p *= beat[j];
      pSecond += p;
    }
    const t = NAVAL_TOKENS[age as Age];
    value += pFirst * t.first + pSecond * t.second + (optOut ? 0 : pLast * t.last);
  }
  return value;
}

// ── Economy ──────────────────────────────────────────────────────────────────

/** Minus the VP the city's needs will cost (`economyValue` with the expansion prices). */
export function economyValueX(
  state: GameState,
  seat: number,
  w: HeuristicWeights,
  pricer: Pricer,
): number {
  if (state.phase === "game-over") return 0;
  const perVP = w.coinPerVP[state.age];
  const price = (cost: Cost) => pricer.coins(state, seat, cost);
  const needVP = (coins: number | null) => (coins === null ? w.impossibleVP : coins / perVP);
  const me = state.players[seat];
  const left = picksLeft(state);
  const noRes = hasEffect(me, "wonder-stages-no-resources");
  const stageCut = effectsOfKind(me, "resource-discount")
    .filter((e) => e.target === "wonder")
    .reduce((a, e) => a + e.amount, 0);
  const stagePrice = (cost: Cost): number | null => {
    if (noRes) return cost.coins ?? 0;
    let best: number | null = null;
    for (const c of discounted(cost, stageCut)) {
      const p = price(c);
      if (p !== null && (best === null || p < best)) best = p;
    }
    return best;
  };
  const side = getAnySide(me);
  const built = new Set(me.stageOrder ?? side.stages.map((_, i) => i).slice(0, me.stagesBuilt));
  let value = 0;
  let k = 0;
  for (let s = 0; s < side.stages.length; s++) {
    if (built.has(s)) continue;
    if (k++ >= left) break;
    value -= w.stageWeight * needVP(stagePrice(side.stages[s].cost));
  }
  for (let age = state.age; age <= 3; age++) {
    const picks = age === state.age ? picksLeftInAge(state) : turnsPerAge(state);
    const builds = picks * w.buildRate;
    if (builds <= 0) continue;
    for (const item of ageCostBasket(age as Age, state.playerCount)) {
      value -= builds * item.share * needVP(price(item.cost));
    }
  }
  return value;
}

// ── Science ──────────────────────────────────────────────────────────────────

/** The convex upside of the greens still to come, on the expansion science. */
export function scienceValueX(state: GameState, seat: number, w: HeuristicWeights): number {
  const k = w.sciGreensPerPick * picksLeft(state);
  if (k <= 0) return 0;
  const inputs = scienceInputs(state, seat);
  const at = (extra: number) => bestScience({ ...inputs, wildcards: inputs.wildcards + extra });
  const lo = Math.floor(k);
  const frac = k - lo;
  return w.pSci * ((1 - frac) * at(lo) + frac * at(lo + 1) - at(0));
}

// ── Effects in play ──────────────────────────────────────────────────────────

/** What the effects in play will still give from the picks ahead, in VP. */
export function effectsValue(
  state: GameState,
  seat: number,
  w: HeuristicWeights,
  x: ExpansionWeights,
): number {
  const me = state.players[seat];
  let value = 0;
  if (
    state.phase === "pending" &&
    state.pendingQueue.some((p) => p.kind === "discard-build" && p.playerIndex === seat) &&
    state.discard.length > 0
  ) {
    value += x.discardBuildVP;
  }
  if (state.phase === "game-over") return value;
  const left = picksLeft(state);
  const stages = stagesLeft(state, me);
  const builds = (c: ExpansionCardColor) => expectedBuilds(state, c, x);
  const recruits = recruitmentsLeft(state);
  const agesLeft = 3 - state.age + (picksLeftInAge(state) > 0 ? 1 : 0);
  const freeBlackUsed = me.freeBlackAge === state.age;
  for (const { effect: e, source } of playerEffects(me)) {
    switch (e.kind) {
      case "resource-discount":
        if (e.target !== "wonder") value += x.discountVP * e.amount * builds(e.target);
        break;
      case "coins-on":
        if (e.on === "yellow-build") value += (e.amount / 3) * builds("yellow");
        else if (e.on === "black-build") value += (e.amount / 3) * builds("black");
        else if (e.on === "chain-build") value += (e.amount / 3) * x.chainRate * left;
        else if (e.on === "wonder-stage") value += (e.amount / 3) * w.stageWeight * stages;
        break;
      case "free-color":
        value += x.freeCardVP * builds(e.color);
        break;
      case "free-color-once-per-age":
        value += x.freeCardVP * Math.min(builds(e.color), agesLeft - (freeBlackUsed ? 1 : 0));
        break;
      case "free-leaders":
        // An average Leader costs about 3 Coins.
        value += recruits;
        break;
      case "leader-discount":
        value += (e.self / 3) * recruits;
        break;
      case "extra-coin-on-gain":
        value += (e.amount / 3) * x.gainRate * left;
        break;
      case "coin-per-neighbor-purchase":
        value += (e.amount / 3) * 2 * x.buyRate * left;
        break;
      case "points-per-card":
        if (e.scopes.length === 1 && e.scopes[0] === "self" && source !== "card") {
          value += x.growthShare * e.amount * builds(e.color);
        }
        break;
      case "points-per-black-card":
        value += x.growthShare * e.amount * builds("black");
        break;
      case "points-per-stage-built":
        value += x.growthShare * e.amount * w.stageWeight * stages;
        break;
      case "points-per-color-set":
        value +=
          x.growthShare *
          e.amount *
          Math.max(
            0,
            Math.min(...e.colors.map((c) => countCardColor(me, c) + builds(c))) -
              Math.min(...e.colors.map((c) => countCardColor(me, c))),
          );
        break;
      case "points-if-most-color": {
        // Strictly more than each neighbour at the end: the lead now, read with a
        // spread that grows with the picks ahead (the VP term counts it if held now).
        const mine = countCardColor(me, e.color);
        const tau = 0.5 + x.mostTauPerPick * left;
        let p = 1;
        for (const nb of neighboursOf(state, seat)) {
          p *= sigmoid((mine - countCardColor(state.players[nb], e.color) - 0.5) / tau);
        }
        const now = neighboursOf(state, seat).every(
          (nb) => mine > countCardColor(state.players[nb], e.color),
        );
        value += e.amount * (p - (now ? 1 : 0));
        break;
      }
      case "points-if-most-coins": {
        const tau = 1 + 3 * x.mostTauPerPick * left;
        let p = 1;
        for (const nb of neighboursOf(state, seat)) {
          p *= sigmoid((me.coins - state.players[nb].coins - 0.5) / tau);
        }
        const now = neighboursOf(state, seat).every((nb) => me.coins > state.players[nb].coins);
        value += e.amount * (p - (now ? 1 : 0));
        break;
      }
      case "coin-per-fleet-advance":
        value += (e.amount / 3) * x.advanceRate * left;
        break;
      case "naval-construction-discount":
        value += x.discountVP * x.advanceRate * left;
        break;
      case "wonder-advances-any-fleet":
        value += x.fleetStepVP * w.stageWeight * stages;
        break;
      case "tax-immunity":
        value += x.immunityVP * agesLeft;
        break;
      default:
        break;
    }
  }
  if (state.expansions?.armada && !hasEffect(me, "tax-immunity")) {
    value += x.commercialVP * commercialLevelOf(me) * agesLeft;
  }
  if (state.expansions?.armada && me.fleets) value += islandReach(me.fleets.green, left, x);
  return value;
}

function neighboursOf(state: GameState, seat: number): number[] {
  const n = state.playerCount;
  return [...new Set([leftOf(seat, n), rightOf(seat, n)])].filter((i) => i !== seat);
}

/** Green Fleet spaces that explore an Island, and the level explored. */
const ISLAND_SPACES: readonly { space: number; level: 1 | 2 | 3 }[] = [
  { space: 2, level: 1 },
  { space: 4, level: 2 },
  { space: 6, level: 3 },
];

/**
 * The next Island on the Green track, if the picks ahead leave room to reach it:
 * `islandVP` of its level, at `islandReach` per step still to take.
 */
function islandReach(green: number, picks: number, x: ExpansionWeights): number {
  const next = ISLAND_SPACES.find((s) => s.space > green);
  if (!next) return 0;
  const steps = next.space - green;
  if (steps > picks) return 0;
  return x.islandVP[next.level] * x.islandReach ** steps;
}

// ── The whole evaluation ─────────────────────────────────────────────────────

export interface ExpansionParts {
  readonly vp: number;
  readonly liquidity: number;
  readonly military: number;
  readonly economy: number;
  readonly science: number;
  readonly chains: number;
  readonly specials: number;
  readonly edifice: number;
  readonly naval: number;
  readonly effects: number;
}

export function expansionParts(
  state: GameState,
  seat: number,
  vp: number,
  w: HeuristicWeights,
  x: ExpansionWeights,
  pricer: Pricer,
): ExpansionParts {
  return {
    vp,
    liquidity: liquidityValue(state, seat, w),
    military: militaryValueX(state, seat, w),
    economy: economyValueX(state, seat, w, pricer),
    science: scienceValueX(state, seat, w),
    chains: chainValue(state, seat, w, pricer),
    specials: stageSpecialsValue(state, seat, w),
    edifice: edificeValue(state, seat, w),
    naval: navalValue(state, seat, x),
    effects: effectsValue(state, seat, w, x),
  };
}

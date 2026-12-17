/**
 * Scholar's view of a Leaders / Cities / Armada position: the 1528 numbers its SWP3
 * net reads, a port of `xFeatures` in cpp/seven-wonders/src/xpolicy.cpp (the layout
 * is documented in include/sw/xpolicy.hpp; every value here is the same float32).
 *
 * Seven seat blocks of public information, seats in order round the table from the
 * deciding seat, then that seat's own view: its hand (face down during the Leaders
 * draft), its face-down Leaders, its draft hand, its Island offer and — only while it
 * builds from the discard — the discard pile. Nothing another seat holds hidden is read.
 */

import { CARDS, GUILDS } from "../../cards";
import { ARMADA_CARDS, ISLANDS } from "../../expansions/armada";
import {
  commercialLevelOf,
  countCardColor,
  navalStrengthOf,
  playerEffects,
  shieldsOf,
} from "../../expansions/board";
import { CITIES_CARDS } from "../../expansions/cities";
import { getAnySide, getShipyardDef } from "../../expansions/defs";
import { LEADERS } from "../../expansions/leaders";
import { ownMasks, tradeableMasks } from "../../expansions/payment";
import type { ExpansionCardColor } from "../../expansions/types";
import { EXPANSION_WONDERS } from "../../expansions/wonders";
import { scoreFinal } from "../../scoring";
import type { AnyWonderId, CardId, GameState, PendingKind, WonderId } from "../../types";
import { cardIdName, FLEETS, leftOf, rightOf, SCIENCE_SYMBOLS, WONDER_IDS } from "../../types";

export const XSEAT = 150;
export const XGLOBAL = 478;
export const XFEATS = XSEAT * 7 + XGLOBAL;

const COLORS: readonly ExpansionCardColor[] = [
  "brown",
  "grey",
  "blue",
  "yellow",
  "red",
  "green",
  "purple",
  "black",
];

const PENDING_KINDS: readonly PendingKind[] = [
  "babylon-seventh",
  "halikarnassos",
  "discard-build",
  "advance-fleet",
  "advance-fleets",
  "island",
  "telesilla",
  "entomb",
  "recruit-extra",
];
const STEPS = [undefined, "draft", "recruit", "coin-loss"] as const;

/** C++ CardType ids: the base cards, then Cities' and Armada's Age cards. */
const TYPE_INDEX = new Map<string, number>();
for (const [i, c] of [...CARDS, ...GUILDS, ...CITIES_CARDS, ...ARMADA_CARDS].entries())
  TYPE_INDEX.set(`${c.name}@${c.age}`, i);
export function xCardType(id: CardId): number {
  const age = Number.parseInt(id.slice(id.lastIndexOf("@") + 1), 10);
  const idx = TYPE_INDEX.get(`${cardIdName(id)}@${age}`);
  if (idx === undefined) throw new Error(`no card type for ${id}`);
  return idx;
}

const LEADER_INDEX = new Map(LEADERS.map((l, i) => [l.name, i]));
const ISLAND_INDEX = new Map(ISLANDS.map((l, i) => [l.name, i]));
export function leaderIndex(name: string): number {
  const i = LEADER_INDEX.get(name);
  if (i === undefined) throw new Error(`no Leader ${name}`);
  return i;
}
export function islandIndex(name: string): number {
  const i = ISLAND_INDEX.get(name);
  if (i === undefined) throw new Error(`no Island ${name}`);
  return i;
}
function wonderIndex(id: AnyWonderId): number {
  const base = WONDER_IDS.indexOf(id as WonderId);
  return base >= 0 ? base : WONDER_IDS.length + EXPANSION_WONDERS.findIndex((w) => w.id === id);
}

const f32 = Math.fround;
const sum = (xs: readonly number[] | undefined) => (xs ?? []).reduce((a, b) => a + b, 0);

/** The SWP3 network's input for `seat` (Float32Array of XFEATS). */
export function xLearnedFeatures(state: GameState, seat: number): Float32Array {
  const out = new Float32Array(XFEATS);
  const n = state.playerCount;
  const shields = state.players.map(shieldsOf);
  const scores = scoreFinal(state);
  const ed =
    state.edifices && state.age >= 1 && state.age <= 3 ? state.edifices[state.age - 1] : undefined;
  for (let k = 0; k < n; k++) {
    const i = (seat + k) % n;
    const p = state.players[i];
    const o = k * XSEAT;
    const stages = getAnySide(p).stages.length;
    out[o + 0] = f32(p.coins / 10);
    out[o + 1] = f32(p.stagesBuilt / 4);
    out[o + 2] = f32((stages - p.stagesBuilt) / 4);
    out[o + 3] = f32(shields[i] / 10);
    for (const [c, color] of COLORS.entries()) out[o + 4 + c] = f32(countCardColor(p, color) / 5);
    const sci = [0, 0, 0];
    let wild = 0;
    for (const { effect } of playerEffects(p)) {
      if (effect.kind === "science") sci[SCIENCE_SYMBOLS.indexOf(effect.symbol)]++;
      if (effect.kind === "science-wildcard") wild++;
    }
    for (let s = 0; s < 3; s++) out[o + 12 + s] = f32(sci[s] / 4);
    out[o + 15] = f32(wild / 2);
    out[o + 16] = f32(sum(p.militaryTokens) / 10);
    const sb = scores[i];
    out[o + 17] = f32(sb.total / 60);
    out[o + 18] = f32(p.tableau.length / 20);
    for (const mask of ownMasks(p))
      for (let r = 0; r < 7; r++) if (mask & (1 << r)) out[o + 19 + r] += 0.25;
    for (const { mask } of tradeableMasks(p))
      for (let r = 0; r < 7; r++) if (mask & (1 << r)) out[o + 26 + r] += 0.25;
    if (ed?.participants.includes(i)) out[o + 33] = 1;
    out[o + 34] = f32(sum(p.victoryTokens) / 10);
    out[o + 35] = f32(sum(p.debtTokens) / 10);
    out[o + 36] = f32(p.bonusShields / 5);
    out[o + 37] = f32(state.hands[i].length / 9);
    out[o + 38] = 1;
    out[o + 39] = f32((shields[i] - shields[leftOf(i, n)]) / 5);
    out[o + 40] = f32((shields[i] - shields[rightOf(i, n)]) / 5);
    const parts = [
      sb.military,
      sb.coins,
      sb.wonder,
      sb.civilian,
      sb.commercial,
      sb.guilds,
      sb.science,
      sb.edifice,
      sb.leaders ?? 0,
      sb.black ?? 0,
      sb.debt ?? 0,
      sb.fleet ?? 0,
      sb.naval ?? 0,
      sb.islands ?? 0,
    ];
    for (const [q, v] of parts.entries()) out[o + 41 + q] = f32(v / 20);
    out[o + 55] = f32((p.debt ?? 0) / 10);
    out[o + 56] = p.diplomacy ?? 0;
    out[o + 57] = f32((p.leaders?.length ?? 0) / 4);
    out[o + 58] = f32((p.leaderHand?.length ?? 0) / 4);
    out[o + 59] = f32((p.entombed?.length ?? 0) / 2);
    for (const [fl, fleet] of FLEETS.entries())
      out[o + 60 + fl] = f32((p.fleets?.[fleet] ?? 0) / 6);
    out[o + 64] = f32(navalStrengthOf(p) / 10);
    out[o + 65] = f32(commercialLevelOf(p) / 3);
    out[o + 66] = f32((p.islands?.length ?? 0) / 4);
    out[o + 67] = f32(sum(p.navalTokens) / 10);
    out[o + 68] = p.freeBlackAge && p.freeBlackAge === state.age ? 1 : 0;
    for (const b of state.boardings ?? []) {
      if (b.to === i) out[o + 69] += 1;
      if (b.from === i) out[o + 70] += 1;
    }
    out[o + 71 + wonderIndex(p.wonderId)] = 1;
    out[o + 83] = p.side === "B" ? 1 : 0;
    if (p.shipyard && p.shipyard >= 1 && p.shipyard <= 7) {
      out[o + 84 + p.shipyard - 1] = 1;
      out[o + 91 + FLEETS.indexOf(getShipyardDef(p.shipyard).wonderTrack)] = 1;
    }
    for (const name of p.leaders ?? []) out[o + 95 + leaderIndex(name)] = 1;
  }
  const g = XSEAT * 7;
  const me = state.players[seat];
  if (state.step !== "draft") for (const id of state.hands[seat]) out[g + xCardType(id)] += 1;
  for (const name of me.leaderHand ?? []) out[g + 146 + leaderIndex(name)] = 1;
  for (const name of state.leaderDraft?.[seat] ?? []) out[g + 201 + leaderIndex(name)] = 1;
  for (const name of state.islandOffers?.[seat] ?? []) out[g + 256 + islandIndex(name)] = 1;
  const front = state.phase === "pending" ? state.pendingQueue[0] : undefined;
  const pendingMine = front !== undefined && front.playerIndex === seat;
  if (pendingMine && (front.kind === "halikarnassos" || front.kind === "discard-build"))
    for (const id of state.discard) out[g + 283 + xCardType(id)] += 0.5;
  if (state.age >= 1 && state.age <= 3) out[g + 429 + state.age - 1] = 1;
  out[g + 432 + Math.min(state.turn, 9)] = 1;
  out[g + 442 + (n - 3)] = 1;
  if (ed) out[g + 447 + (ed.status === "project" ? 0 : ed.status === "built" ? 1 : 2)] = 1;
  out[g + 450 + (state.age !== 2 ? 0 : 1)] = 1;
  out[g + 452] = state.expansions?.leaders ? 1 : 0;
  out[g + 453] = state.expansions?.cities ? 1 : 0;
  out[g + 454] = state.expansions?.armada ? 1 : 0;
  out[g + 455] = state.edifices ? 1 : 0;
  out[g + 456 + STEPS.indexOf(state.step)] = 1;
  if (pendingMine) {
    out[g + 460 + PENDING_KINDS.indexOf(front.kind)] = 1;
    out[g + 469] = f32((front.count ?? 0) / 4);
    if (front.level) out[g + 470 + front.level - 1] = 1;
  }
  if (state.coinLoss) out[g + 473] = f32(state.coinLoss[seat] / 10);
  for (const level of [1, 2, 3] as const)
    out[g + 474 + level - 1] = f32((state.islandDecks?.[level]?.length ?? 0) / 9);
  out[g + 477] = f32(state.discard.length / 60);
  return out;
}

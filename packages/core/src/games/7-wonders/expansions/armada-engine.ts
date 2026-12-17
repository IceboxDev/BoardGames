/**
 * Armada: Fleets on the Shipyard, Islands, Taxes and Pirates, Naval Conflicts
 * (`ARMADA.md`). Pure helpers over a `Work` copy.
 */
import { shuffleInPlace } from "../../../lib/rng";
import type { Age, Fleet, GameState, PendingAction, PlayerState } from "../types";
import { FLEETS } from "../types";
import { TRACK_SPACES } from "./armada";
import {
  commercialLevelOf,
  effectsOfKind,
  fleetPosition,
  hasEffect,
  LAST_SPACE,
  navalStrengthOf,
} from "./board";
import { getShipyardDef } from "./defs";
import type { Work } from "./work";
import { gain, owe, turnEffects, workRng } from "./work";

/** Naval Victory (first, second) and Defeat tokens by Age. */
export const NAVAL_TOKENS: Record<Age, { first: number; second: number; last: number }> = {
  1: { first: 3, second: 1, last: -1 },
  2: { first: 5, second: 3, last: -2 },
  3: { first: 7, second: 5, last: -3 },
};

export function emptyFleets(): Record<Fleet, number> {
  return { red: 0, yellow: 0, blue: 0, green: 0 };
}

/** The Fleets that can still move. */
export function openFleets(p: PlayerState): Fleet[] {
  return FLEETS.filter((f) => fleetPosition(p, f) < LAST_SPACE);
}

/** The cost of a Fleet's next step on the seat's Shipyard (null: already on the last space). */
export function nextStepCost(p: PlayerState, fleet: Fleet) {
  if (p.shipyard === undefined) return null;
  const pos = fleetPosition(p, fleet);
  if (pos >= LAST_SPACE) return null;
  return getShipyardDef(p.shipyard).tracks[fleet][pos].cost;
}

/** The Fleet a Wonder stage may advance (none with Lost Island). */
export function wonderFleet(p: PlayerState): Fleet | null {
  if (p.shipyard === undefined || hasEffect(p, "wonder-advances-any-fleet")) return null;
  return getShipyardDef(p.shipyard).wonderTrack;
}

/**
 * One Fleet one space (nothing on the last space). The arrival's Coins come at
 * once; a Tax is raised and an Island explored at the end of the turn.
 */
export function advanceFleet(w: Work, seat: number, fleet: Fleet): void {
  const p = w.s.players[seat];
  if (!p.fleets) return;
  const pos = p.fleets[fleet];
  if (pos >= LAST_SPACE) return;
  p.fleets[fleet] = pos + 1;
  w.log.push({
    type: "fleet",
    age: w.s.age,
    turn: w.s.turn,
    playerIndex: seat,
    fleet,
    to: pos + 1,
  });
  const space = TRACK_SPACES[fleet][pos + 1];
  if (space.coins) gain(w, seat, space.coins);
  const te = turnEffects(w);
  if (space.tax) te.taxes[seat] = Math.max(te.taxes[seat], space.tax);
  if (space.island) te.explorations.push({ playerIndex: seat, level: space.island });
  for (const e of effectsOfKind(p, "coin-per-fleet-advance")) gain(w, seat, e.amount);
}

/** Pirates: every other seat loses Coins equal to its commercial level (Foggy Island: none). */
export function pirates(w: Work, seat: number): void {
  for (let j = 0; j < w.s.playerCount; j++) {
    if (j === seat) continue;
    const p = w.s.players[j];
    if (hasEffect(p, "tax-immunity")) continue;
    owe(w, j, commercialLevelOf(p));
  }
}

/**
 * Taxes, at the end of the turn: only the highest Tax raised applies; everyone
 * but the seats that raised it loses the Tax minus their commercial level.
 */
export function settleTaxes(w: Work): void {
  const te = turnEffects(w);
  const top = Math.max(0, ...te.taxes);
  if (top === 0) return;
  for (let j = 0; j < w.s.playerCount; j++) {
    if (te.taxes[j] === top) continue;
    const p = w.s.players[j];
    if (hasEffect(p, "tax-immunity")) continue;
    owe(w, j, Math.max(0, top - commercialLevelOf(p)));
  }
}

/**
 * Deal the lowest outstanding Island level: alone, 4 cards; several explorers,
 * the whole deck shared equally (extras undealt). Returns the pending picks
 * (empty when the deck is empty — the exploration finds nothing).
 */
export function dealIslands(w: Work): PendingAction[] {
  const te = turnEffects(w);
  if (te.explorations.length === 0) return [];
  const level = Math.min(...te.explorations.map((e) => e.level)) as 1 | 2 | 3;
  const explorers = te.explorations.filter((e) => e.level === level).map((e) => e.playerIndex);
  te.explorations = te.explorations.filter((e) => e.level !== level);
  const decks = w.s.islandDecks;
  if (!decks) return [];
  const deck = decks[level];
  const each =
    explorers.length === 1 ? Math.min(4, deck.length) : Math.floor(deck.length / explorers.length);
  if (each === 0) return [];
  const offers = w.s.islandOffers ?? w.s.players.map(() => null);
  const out: PendingAction[] = [];
  for (const seat of explorers) {
    offers[seat] = deck.splice(0, each);
    out.push({ kind: "island", playerIndex: seat, level });
  }
  w.s.islandOffers = offers;
  return out;
}

/** Keep one offered Island; the others go back and the level's deck is shuffled. */
export function keepIsland(w: Work, seat: number, island: string, level: 1 | 2 | 3): void {
  const offers = w.s.islandOffers;
  const offer = offers?.[seat];
  if (!offers || !offer) throw new Error("No Island offer");
  const decks = w.s.islandDecks;
  if (decks) {
    decks[level].push(...offer.filter((name) => name !== island));
    shuffleInPlace(decks[level], workRng(w));
  }
  offers[seat] = null;
  w.s.players[seat].islands?.push(island);
  w.log.push({ type: "island", age: w.s.age, turn: w.s.turn, playerIndex: seat, island });
}

/** Helmsman's Rest & co.: the top Island of a level, kept at once (null: the deck is empty). */
export function drawIsland(w: Work, seat: number, level: 1 | 2 | 3): string | null {
  const island = w.s.islandDecks?.[level].shift();
  if (!island) return null;
  w.s.players[seat].islands?.push(island);
  w.log.push({ type: "island", age: w.s.age, turn: w.s.turn, playerIndex: seat, island });
  return island;
}

/**
 * End-of-Age Naval Conflict, all seats compared (`ARMADA.md` §C). Forgotten Oasis
 * sits out exactly when taking part would cost it a Defeat (its best).
 */
export function resolveNaval(w: Work): void {
  const n = w.s.playerCount;
  const strengths = w.s.players.map(navalStrengthOf);
  const inConflict = w.s.players.map(() => true);
  let tokens = navalTokens(strengths, inConflict, w.s.age);
  for (let i = 0; i < n; i++) {
    if ((tokens[i] ?? 0) < 0 && hasEffect(w.s.players[i], "naval-opt-out")) {
      inConflict[i] = false;
      tokens = navalTokens(strengths, inConflict, w.s.age);
    }
  }
  const outcomes: { playerIndex: number; token: number }[] = [];
  for (let i = 0; i < n; i++) {
    const t = tokens[i];
    if (t === undefined) continue;
    w.s.players[i].navalTokens?.push(t);
    outcomes.push({ playerIndex: i, token: t });
  }
  w.log.push({
    type: "naval",
    age: w.s.age,
    strengths: strengths.map((s, i) => (inConflict[i] ? s : -1)),
    outcomes,
  });
}

/** Each seat's Naval token (undefined: none) for these strengths. */
export function navalTokens(
  strengths: readonly number[],
  inConflict: readonly boolean[],
  age: Age,
): (number | undefined)[] {
  const out: (number | undefined)[] = strengths.map(() => undefined);
  const seats = strengths.map((_, i) => i).filter((i) => inConflict[i]);
  if (seats.length < 2) return out;
  const values = [...new Set(seats.map((i) => strengths[i]))].sort((a, b) => b - a);
  if (values.length < 2) return out;
  const t = NAVAL_TOKENS[age];
  const group = (v: number) => seats.filter((i) => strengths[i] === v);
  const last = values[values.length - 1];
  for (const i of group(last)) out[i] = t.last;
  const firsts = group(values[0]);
  if (firsts.length > 1) {
    for (const i of firsts) out[i] = t.second;
    return out;
  }
  out[firsts[0]] = t.first;
  if (values.length >= 3) {
    const seconds = group(values[1]);
    if (seconds.length === 1) out[seconds[0]] = t.second;
  }
  return out;
}

/** Seats two places away: right of your right neighbour / left of your left one. */
export function farSeat(
  state: Pick<GameState, "playerCount">,
  seat: number,
  side: "left" | "right",
): number {
  const n = state.playerCount;
  return side === "left" ? (seat + 2) % n : (seat - 2 + 2 * n) % n;
}

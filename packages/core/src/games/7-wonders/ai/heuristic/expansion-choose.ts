/**
 * Mason's move choice in a Leaders / Cities / Armada game: what `choose.ts` adds
 * to "play every legal action through the engine and score the position" when
 * the game has expansions and the weights carry an `expansion` block.
 *
 * - Hidden decks are blinded before any projection: the Island decks and the
 *   Leader box are reshuffled by a seed made of public facts only, so an
 *   exploration or a Roma Night draw in a projection is a fair sample, never a
 *   peek at the real order (`blindHidden`).
 * - My own choices the play leaves pending (a Fleet of my choice, two or three
 *   Fleets, the Island to keep, Telesilla's token, Abu Simbel's Leader, Roma
 *   Night's extra recruit) are taken at their best by the same evaluation, one
 *   after another; other seats' choices are passed with their first option
 *   (`settleOwnChoices`). A build from the discard owed to me is not resolved
 *   (the pile holds the stand-ins' sales): it is a flat value in `effectsValue`.
 * - What the play costs the other seats (Coin losses — Black cards, Taxes,
 *   Pirates, Octavia, Arsinoe — the Raiders' Debt, Coins handed to everyone)
 *   counts as a share of their loss (`harmValue`).
 * - Recruitment: a Leader kept in hand is worth a share of what recruiting it
 *   later would give (`leaderWorths`, `holdValue`); the draft values a Leader the
 *   same way (`draftValueX`).
 *
 * Porting notes (C++): the blinding seed, the settle loop (≤ 8 steps, greedy per
 * step), the harm formula and the hold rule are all spelled out below.
 */
import { createRng, hashSeed, shuffleInPlace } from "../../../../lib/rng";
import { farSeat } from "../../expansions/armada-engine";
import { getLeaderDef } from "../../expansions/defs";
import { printedCost } from "../../expansions/leaders-engine";
import { applyPendingAction } from "../../game-engine";
import { getLegalActions } from "../../rules";
import type { GameState, PendingKind, SevenWondersAction } from "../../types";
import { isLeaderCardId, leaderNameOf, leftOf, rightOf } from "../../types";
import { evaluateSeat } from "./evaluate";
import type { Pricer } from "./features";
import type { HeuristicWeights } from "./weights";

/** The table with its hidden decks reshuffled from public facts (age, turn, phase, seat). */
export function blindHidden(state: GameState, seat: number): GameState {
  if (!state.islandDecks && !state.leaderBox) return state;
  const rng = createRng(
    hashSeed(`${state.age}:${state.turn}:${state.phase}:${state.step ?? ""}:${seat}`),
  );
  const mix = (deck: readonly string[]) => {
    const copy = [...deck].sort();
    shuffleInPlace(copy, rng);
    return copy;
  };
  return {
    ...state,
    ...(state.islandDecks && {
      islandDecks: {
        1: mix(state.islandDecks[1]),
        2: mix(state.islandDecks[2]),
        3: mix(state.islandDecks[3]),
      },
    }),
    ...(state.leaderBox && { leaderBox: mix(state.leaderBox) }),
  };
}

/** Pending choices of mine the projection resolves at their best. */
const SETTLED: ReadonlySet<PendingKind> = new Set([
  "advance-fleet",
  "advance-fleets",
  "island",
  "telesilla",
  "entomb",
  "recruit-extra",
]);

/**
 * The projected table after my own pending choices are made at their best (each
 * by the evaluation of the table right after it) and the other seats' passed
 * with their first option. Stops at a choice it does not settle.
 */
export function settleOwnChoices(
  state: GameState,
  seat: number,
  w: HeuristicWeights,
  pricer: Pricer,
): GameState {
  let s = state;
  for (let step = 0; step < 8 && s.phase === "pending"; step++) {
    const head = s.pendingQueue[0];
    if (!head) break;
    const options = getLegalActions(s, head.playerIndex);
    if (options.length === 0) break;
    let next: GameState | null = null;
    if (head.playerIndex !== seat) {
      next = tryPending(s, head.playerIndex, options[0]);
    } else {
      if (!SETTLED.has(head.kind)) break;
      let best = Number.NEGATIVE_INFINITY;
      for (const option of options) {
        const after = tryPending(s, seat, option);
        if (!after) continue;
        const v = evaluateSeat(after, seat, w, pricer).total;
        if (v > best) {
          best = v;
          next = after;
        }
      }
    }
    if (!next) break;
    s = next;
  }
  return s;
}

function tryPending(state: GameState, seat: number, action: SevenWondersAction): GameState | null {
  try {
    return applyPendingAction(state, seat, action);
  } catch {
    return null;
  }
}

/** Coins an action hands to each seat (neighbours and, with an Emporium, two away). */
function paidTo(state: GameState, seat: number, action: SevenWondersAction): number[] {
  const out = state.players.map(() => 0);
  const inner = action.type === "play-seventh" ? action.action : action;
  if (inner.type !== "play-card" && inner.type !== "build-wonder") return out;
  const pay = inner.payment;
  if (pay.kind !== "resources") return out;
  const n = state.playerCount;
  out[leftOf(seat, n)] += pay.left;
  out[rightOf(seat, n)] += pay.right;
  if (pay.farLeft) out[farSeat(state, seat, "left")] += pay.farLeft;
  if (pay.farRight) out[farSeat(state, seat, "right")] += pay.farRight;
  return out;
}

/**
 * What my play costs the other seats, as my gain: each one's Debt taken, Coins
 * still to lose (priced at `owedVP` each: paid or turned into Debt, their choice)
 * and Coins gained or lost besides my purchases from them (those are `feeding`'s).
 * Summed over the others, scaled by `harmShare · 2 / (seats − 1)`. The same
 * stand-in picks are in every projection, so their part cancels between moves.
 */
export function harmValue(
  before: GameState,
  after: GameState,
  seat: number,
  action: SevenWondersAction,
  w: HeuristicWeights,
): number {
  const x = w.expansion;
  if (!x) return 0;
  const paid = paidTo(before, seat, action);
  const owed = after.coinLoss ?? after.turnEffects?.owed;
  let loss = 0;
  for (let j = 0; j < before.playerCount; j++) {
    if (j === seat) continue;
    const b = before.players[j];
    const a = after.players[j];
    loss += (a.debt ?? 0) - (b.debt ?? 0);
    loss += (owed?.[j] ?? 0) * x.owedVP;
    loss -= (a.coins - b.coins - paid[j]) / 3;
  }
  return (loss * x.harmShare * 2) / (before.playerCount - 1);
}

/** The table as if `leader` were recruited now (no cost paid, no instant effect). */
function withLeader(state: GameState, seat: number, leader: string): GameState {
  return {
    ...state,
    players: state.players.map((p, i) =>
      i === seat ? { ...p, leaders: [...(p.leaders ?? []), leader] } : p,
    ),
  };
}

/** Coins a Leader gives the moment it is recruited. */
function instantCoins(leader: string): number {
  let coins = 0;
  for (const e of getLeaderDef(leader).effects) if (e.kind === "coins") coins += e.amount;
  return coins;
}

/**
 * What recruiting each Leader of my hand at a later Recruitment is worth, over
 * the position now: its effect in my city, its instant Coins, less its cost at
 * the next Age's price — never below a sale (3 Coins).
 */
export function leaderWorths(
  state: GameState,
  seat: number,
  w: HeuristicWeights,
  pricer: Pricer,
): Map<string, number> {
  const out = new Map<string, number>();
  const hand = state.players[seat].leaderHand ?? [];
  if (hand.length === 0) return out;
  const base = evaluateSeat(state, seat, w, pricer).total;
  const nextAge = Math.min(3, state.age + 1);
  for (const leader of hand) {
    const gain = evaluateSeat(withLeader(state, seat, leader), seat, w, pricer).total - base;
    const net = gain + (instantCoins(leader) - printedCost(leader, nextAge)) / 3;
    out.set(leader, Math.max(1, net));
  }
  return out;
}

/** The Leader an action of the Recruitment turn uses (null: none). */
export function leaderUsed(action: SevenWondersAction): string | null {
  if (action.type === "recruit") return action.leader;
  if (
    (action.type === "discard" || action.type === "build-wonder") &&
    isLeaderCardId(action.cardId)
  ) {
    return leaderNameOf(action.cardId);
  }
  return null;
}

/**
 * A Recruitment hand after `used` leaves it: the best Leaders for the
 * Recruitments still ahead (one per later Age; the rest go back to the box),
 * at `holdShare` of their worth.
 */
export function holdValue(
  state: GameState,
  seat: number,
  used: string | null,
  worths: ReadonlyMap<string, number>,
  w: HeuristicWeights,
): number {
  const x = w.expansion;
  if (!x) return 0;
  const later = 3 - state.age;
  if (later <= 0) return 0;
  const rest = (state.players[seat].leaderHand ?? []).filter((l, i, hand) =>
    l === used ? hand.indexOf(l) !== i : true,
  );
  const values = rest.map((l) => worths.get(l) ?? 1).sort((a, b) => b - a);
  return x.holdShare * values.slice(0, later).reduce((a, b) => a + b, 0);
}

/**
 * A Leader in the draft: the position with it recruited now, its instant Coins
 * less its cost at Age II's price (a typical Recruitment).
 */
export function draftValueX(
  state: GameState,
  seat: number,
  leader: string,
  w: HeuristicWeights,
  pricer: Pricer,
): number {
  const v = evaluateSeat(withLeader(state, seat, leader), seat, w, pricer).total;
  return v + (instantCoins(leader) - printedCost(leader, 2)) / 3;
}

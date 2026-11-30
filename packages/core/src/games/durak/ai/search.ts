import { shuffleInPlace } from "../../../lib/rng";
import { applyUnchecked, cloneState } from "../game-engine";
import { canBeat, checkAction, roleOf, simActor, throwableCards, transferRoom } from "../rules";
import type { Action, Card, GameState } from "../types";
import { cardValue, cheapestCover, counterAction } from "./heuristics";
import { seatKnowledge } from "./knowledge";

// Shark: determinized Monte Carlo. Each "world" deals the cards this seat
// cannot see — consistent with everything it has watched — and every
// candidate move is played to the end of the game in the SAME worlds by the
// fast Card Counter for all seats (common random numbers, so candidates are
// compared on equal deals). Budget = playouts, not milliseconds, so a seeded
// game replays exactly. Candidates are pruned with sequential halving.

export interface SearchBudget {
  /** Total playouts per decision. */
  playouts: number;
  /** Safety cap on one playout's moves. */
  maxSteps: number;
}

/** ~50 ms a move, ~170 ms at worst; 1,200 playouts measured no stronger (2026-11-26). */
export const SHARK_BUDGET: SearchBudget = { playouts: 480, maxSteps: 600 };
/** Card Counter: the same search, a glance rather than a study. */
export const COUNTER_BUDGET: SearchBudget = { playouts: 40, maxSteps: 600 };

const ids = (cards: readonly Card[]) => cards.map((c) => c.id).sort((a, b) => a - b);
const key = (a: Action) => JSON.stringify(a);

/** The moves worth comparing: the Counter's pick plus the sensible alternatives. */
export function candidateActions(state: GameState, seat: number): Action[] {
  const trump = state.trumpSuit;
  const hand = state.players[seat].hand;
  const out = new Map<string, Action>();
  const add = (a: Action) => {
    if (checkAction(state, seat, a) === null) out.set(key(a), a);
  };
  add(counterAction(state, seat));

  switch (roleOf(state, seat)) {
    case "lead": {
      const byRank = new Map<number, Card[]>();
      for (const c of hand) byRank.set(c.rank, [...(byRank.get(c.rank) ?? []), c]);
      for (const cards of byRank.values()) {
        const sorted = [...cards].sort((a, b) => cardValue(a, trump) - cardValue(b, trump));
        add({ type: "attack", cardIds: [sorted[0].id] });
        if (sorted.length > 1)
          add({ type: "attack", cardIds: ids(sorted.slice(0, state.boutLimit)) });
        const plain = sorted.filter((c) => c.suit !== trump);
        if (plain.length > 1)
          add({ type: "attack", cardIds: ids(plain.slice(0, state.boutLimit)) });
      }
      break;
    }
    case "defend": {
      add({ type: "take" });
      const open = state.table
        .map((p, index) => ({ index, attack: p.attack, defense: p.defense }))
        .filter((p) => p.defense === null);
      const cover = cheapestCover(open, hand, trump);
      if (cover) {
        for (const c of cover) add({ type: "defend", attackIndex: c.index, cardId: c.card.id });
      }
      // Each open card's cheapest and dearest-but-plain cover.
      for (const o of open) {
        const covers = hand
          .filter((c) => canBeat(o.attack, c, trump))
          .sort((a, b) => cardValue(a, trump) - cardValue(b, trump));
        if (covers[0]) add({ type: "defend", attackIndex: o.index, cardId: covers[0].id });
      }
      const room = transferRoom(state);
      if (room > 0) {
        const rank = state.table[0].attack.rank;
        const mine = hand
          .filter((c) => c.rank === rank)
          .sort((a, b) => cardValue(a, trump) - cardValue(b, trump));
        for (const c of mine) add({ type: "transfer", cardIds: [c.id] });
        if (mine.length > 1) add({ type: "transfer", cardIds: ids(mine.slice(0, room)) });
      }
      break;
    }
    case "throw": {
      add({ type: "pass" });
      const cards = throwableCards(state, seat).sort(
        (a, b) => cardValue(a, trump) - cardValue(b, trump),
      );
      for (const c of cards) add({ type: "attack", cardIds: [c.id] });
      const plain = cards.filter((c) => c.suit !== trump);
      const room = Math.max(0, state.boutLimit - state.table.length);
      if (plain.length > 1) add({ type: "attack", cardIds: ids(plain.slice(0, room)) });
      if (cards.length > 1) add({ type: "attack", cardIds: ids(cards.slice(0, room)) });
      break;
    }
  }
  return [...out.values()];
}

/** A full deal consistent with what `seat` knows. */
export function sampleWorld(state: GameState, seat: number, rng: () => number): GameState {
  const k = seatKnowledge(state, seat);
  const world = cloneState(state, false);
  const pool = k.unknown.slice();
  shuffleInPlace(pool, rng);
  let next = 0;
  world.players.forEach((p, i) => {
    if (i === seat) return;
    const hand = k.knownCards[i].slice();
    for (let s = 0; s < k.hiddenSlots[i]; s++) hand.push(pool[next++]);
    p.hand = hand;
  });
  const stock = pool.slice(next);
  if (k.trumpInStock) stock.push(state.trumpCard);
  world.drawPile = stock;
  return world;
}

/** 1 = not the durak, 0 = the durak, ½ = a draw. */
function playout(world: GameState, seat: number, maxSteps: number): number {
  for (let step = 0; world.phase !== "game-over" && step < maxSteps; step++) {
    const actor = simActor(world);
    if (actor < 0) break;
    applyUnchecked(world, actor, counterAction(world, actor, { fast: true }));
  }
  if (world.phase !== "game-over") {
    // Cut off: whoever holds the most cards is likeliest the durak.
    const mine = world.players[seat].hand.length;
    const worst = Math.max(...world.players.map((p) => (p.isOut ? 0 : p.hand.length)));
    return mine < worst ? 0.8 : 0.3;
  }
  if (world.durak === null) return 0.5;
  return world.durak === seat ? 0 : 1;
}

export function sharkAction(
  state: GameState,
  seat: number,
  rng: () => number,
  budget: SearchBudget = SHARK_BUDGET,
): Action {
  let arms = candidateActions(state, seat).map((action) => ({ action, total: 0, n: 0 }));
  if (arms.length === 0) return counterAction(state, seat);
  if (arms.length === 1) return arms[0].action;

  // Sequential halving: each round gives every surviving arm the same new worlds.
  const rounds = Math.max(1, Math.ceil(Math.log2(arms.length)));
  let spent = 0;
  for (let r = 0; r < rounds && arms.length > 1; r++) {
    const perArm = Math.max(
      2,
      Math.floor((budget.playouts - spent) / (arms.length * (rounds - r))),
    );
    for (let w = 0; w < perArm; w++) {
      const world = sampleWorld(state, seat, rng);
      for (const arm of arms) {
        const sim = cloneState(world, false);
        applyUnchecked(sim, seat, arm.action);
        arm.total += playout(sim, seat, budget.maxSteps);
        arm.n++;
        spent++;
      }
    }
    // Ties keep the earlier arm — the Counter's own pick is first.
    arms = [...arms]
      .map((a, i) => ({ a, i }))
      .sort((x, y) => y.a.total / y.a.n - x.a.total / x.a.n || x.i - y.i)
      .slice(0, Math.max(1, Math.ceil(arms.length / 2)))
      .sort((x, y) => x.i - y.i)
      .map((x) => x.a);
  }
  return arms.reduce((best, a) => (a.total / a.n > best.total / best.n ? a : best)).action;
}

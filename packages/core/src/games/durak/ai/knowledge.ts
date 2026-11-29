import { buildDeck } from "../deck";
import { canBeat } from "../rules";
import type { Card, GameState } from "../types";

// What one seat can know: its own hand, the beaten-off pile, the table, the
// cards it watched others pick up, and that the face-up trump is the stock's
// last card. Everything else is the UNKNOWN pool, spread over the other
// players' unseen cards and the stock above the trump.

export const FULL_DECK: readonly Card[] = buildDeck();

export interface SeatKnowledge {
  /** Cards this seat cannot place: in another hand unseen, or in the stock. */
  unknown: Card[];
  /** Per seat: how many of its cards this seat cannot see. */
  hiddenSlots: number[];
  /** Per seat: the cards this seat knows it holds (its own hand for itself). */
  knownCards: Card[][];
  /** Whether the face-up trump is still in the stock. */
  trumpInStock: boolean;
}

export function seatKnowledge(state: GameState, seat: number): SeatKnowledge {
  const placed = new Uint8Array(FULL_DECK.length);
  for (const c of state.players[seat].hand) placed[c.id] = 1;
  for (const c of state.discardPile) placed[c.id] = 1;
  for (const pair of state.table) {
    placed[pair.attack.id] = 1;
    if (pair.defense) placed[pair.defense.id] = 1;
  }
  const trumpInStock = state.drawPile.length > 0;
  if (trumpInStock) placed[state.trumpCard.id] = 1;

  const knownCards: Card[][] = state.players.map(() => []);
  const hiddenSlots: number[] = state.players.map(() => 0);
  state.players.forEach((p, i) => {
    if (i === seat) {
      knownCards[i] = p.hand.slice();
      return;
    }
    for (const id of state.known[i]) {
      knownCards[i].push(FULL_DECK[id]);
      placed[id] = 1;
    }
    hiddenSlots[i] = p.hand.length - state.known[i].length;
  });

  const unknown: Card[] = [];
  for (const c of FULL_DECK) if (!placed[c.id]) unknown.push(c);
  return { unknown, hiddenSlots, knownCards, trumpInStock };
}

/** P(at least one of `good` in `pool` lands among `draws` cards drawn without replacement). */
export function chanceOfAny(pool: number, good: number, draws: number): number {
  if (good <= 0 || draws <= 0) return 0;
  if (draws > pool - good) return 1;
  let none = 1;
  for (let i = 0; i < draws; i++) none *= (pool - good - i) / (pool - i);
  return 1 - none;
}

/** How likely `target` holds a card that beats `card`, from `k`'s point of view. */
export function beatChance(k: SeatKnowledge, target: number, card: Card, trump: string): number {
  if (k.knownCards[target].some((c) => canBeat(card, c, trump as Card["suit"]))) return 1;
  const good = k.unknown.reduce((n, c) => n + (canBeat(card, c, trump as Card["suit"]) ? 1 : 0), 0);
  return chanceOfAny(k.unknown.length, good, k.hiddenSlots[target]);
}

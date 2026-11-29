import type { Card, Suit } from "./types";
import { ALL_RANKS, ALL_SUITS } from "./types";

export function buildDeck(): Card[] {
  const cards: Card[] = [];
  let id = 0;
  for (const suit of ALL_SUITS) {
    for (const rank of ALL_RANKS) {
      cards.push({ id, suit, rank });
      id++;
    }
  }
  return cards;
}

export { shuffleInPlace } from "../../lib/rng";

const SUIT_ORDER: Record<Suit, number> = {
  spades: 0,
  clubs: 1,
  diamonds: 2,
  hearts: 3,
};

/** Sort hand by suit then rank, with trump suit grouped last. */
export function sortHand(hand: Card[], trumpSuit: Suit): Card[] {
  return [...hand].sort((a, b) => {
    const aIsTrump = a.suit === trumpSuit ? 1 : 0;
    const bIsTrump = b.suit === trumpSuit ? 1 : 0;
    if (aIsTrump !== bIsTrump) return aIsTrump - bIsTrump;
    const suitDiff = SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    if (suitDiff !== 0) return suitDiff;
    return a.rank - b.rank;
  });
}

/**
 * The player with the lowest trump leads the first bout. When nobody holds a
 * trump (possible at two players), the lowest card leads, ties broken by suit.
 */
export function findFirstAttacker(hands: Card[][], trumpSuit: Suit): number {
  const lowest = (pick: (c: Card) => boolean): number | null => {
    let best: Card | null = null;
    let seat: number | null = null;
    for (let i = 0; i < hands.length; i++) {
      for (const card of hands[i]) {
        if (!pick(card)) continue;
        if (
          best === null ||
          card.rank < best.rank ||
          (card.rank === best.rank && SUIT_ORDER[card.suit] < SUIT_ORDER[best.suit])
        ) {
          best = card;
          seat = i;
        }
      }
    }
    return seat;
  };
  return lowest((c) => c.suit === trumpSuit) ?? lowest(() => true) ?? 0;
}

/** The lowest trump in a hand, the card a first attacker shows. */
export function lowestTrump(hand: readonly Card[], trumpSuit: Suit): Card | null {
  let best: Card | null = null;
  for (const card of hand) {
    if (card.suit === trumpSuit && (best === null || card.rank < best.rank)) best = card;
  }
  return best;
}

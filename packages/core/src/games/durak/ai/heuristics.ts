import { canBeat, getLegalActions, roleOf, roomLeft, throwableCards, transferRoom } from "../rules";
import type { Action, Card, GameState, Suit } from "../types";
import { beatChance, type SeatKnowledge, seatKnowledge } from "./knowledge";

// ---------------------------------------------------------------------------
// Card value
// ---------------------------------------------------------------------------

/** Lower = cheaper to give up. A 6 is 0, an ace 8; trumps 10 (6) to 18 (ace). */
export function cardValue(card: Card, trump: Suit): number {
  return card.rank - 6 + (card.suit === trump ? 10 : 0);
}

const byValue = (trump: Suit) => (a: Card, b: Card) => cardValue(a, trump) - cardValue(b, trump);

const ids = (cards: readonly Card[]) => cards.map((c) => c.id).sort((a, b) => a - b);

// ---------------------------------------------------------------------------
// Rookie (`heuristic-v1`): cheapest card, hoard trumps, remember nothing
// ---------------------------------------------------------------------------

export function rookieAction(state: GameState, seat: number): Action {
  const trump = state.trumpSuit;
  const hand = state.players[seat].hand;
  switch (roleOf(state, seat)) {
    case "lead": {
      const card = [...hand].sort(byValue(trump))[0];
      return { type: "attack", cardIds: [card.id] };
    }
    case "defend": {
      const used = new Set<number>();
      const plan: Action[] = [];
      state.table.forEach((pair, i) => {
        if (pair.defense) return;
        const cover = hand
          .filter((c) => !used.has(c.id) && canBeat(pair.attack, c, trump))
          .sort(byValue(trump))[0];
        if (cover) {
          used.add(cover.id);
          plan.push({ type: "defend", attackIndex: i, cardId: cover.id });
        } else plan.push({ type: "take" });
      });
      if (plan.some((a) => a.type === "take")) return { type: "take" };
      const trumps = [...used].filter((id) => hand.find((c) => c.id === id)?.suit === trump);
      const weak = state.table.filter((p) => !p.defense).reduce((s, p) => s + p.attack.rank, 0);
      if (state.drawPile.length > 0 && trumps.length >= 2 && weak < 20 && hand.length > 3) {
        return { type: "take" };
      }
      return plan[0] ?? { type: "take" };
    }
    default: {
      const card = throwableCards(state, seat).sort(byValue(trump))[0];
      if (!card) return { type: "pass" };
      if (card.suit === trump && state.drawPile.length > 0 && hand.length > 2) {
        return { type: "pass" };
      }
      return { type: "attack", cardIds: [card.id] };
    }
  }
}

// ---------------------------------------------------------------------------
// Card Counter (`counter`)
// ---------------------------------------------------------------------------

export interface CounterOptions {
  /** Skip the probability work — the cheap version search playouts use. */
  fast?: boolean;
}

/** The cheapest way to beat every open card, or null when it can't be done. */
export function cheapestCover(
  open: readonly { index: number; attack: Card }[],
  hand: readonly Card[],
  trump: Suit,
): { index: number; card: Card }[] | null {
  // Most-constrained attack first; try covers cheapest first; branch and bound.
  const options = open
    .map((o) => ({
      ...o,
      covers: hand.filter((c) => canBeat(o.attack, c, trump)).sort(byValue(trump)),
    }))
    .sort((a, b) => a.covers.length - b.covers.length);
  if (options.some((o) => o.covers.length === 0)) return null;

  let best: { index: number; card: Card }[] | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  const used = new Set<number>();
  const chosen: { index: number; card: Card }[] = [];
  let budget = 4000;
  const walk = (i: number, cost: number) => {
    if (cost >= bestCost || --budget < 0) return;
    if (i === options.length) {
      best = chosen.slice();
      bestCost = cost;
      return;
    }
    const o = options[i];
    for (const card of o.covers) {
      if (used.has(card.id)) continue;
      used.add(card.id);
      chosen.push({ index: o.index, card });
      walk(i + 1, cost + cardValue(card, trump));
      chosen.pop();
      used.delete(card.id);
    }
  };
  walk(0, 0);
  return best;
}

/** How bad holding these cards is, roughly: low cards hurt, more so late. */
function burden(cards: readonly Card[], trump: Suit, stock: number): number {
  const late = stock === 0 ? 2.2 : stock < 6 ? 1.5 : 1;
  return cards.reduce(
    (s, c) => s + (1.2 + (8 - Math.min(8, cardValue(c, trump))) * 0.12) * late,
    0,
  );
}

/** What spending a defence card costs: trumps and aces are worth keeping while the stock lasts. */
function spend(card: Card, attack: Card, trump: Suit, stock: number): number {
  const v = cardValue(card, trump);
  const keep = stock === 0 ? 0.25 : 0.35 + Math.min(1, stock / 18) * 0.65;
  if (card.suit === trump && attack.suit !== trump) return (2.2 + (v - 10) * 0.45) * keep;
  return Math.max(0, v - cardValue(attack, trump)) * 0.12 * keep + (v >= 7 ? 0.4 * keep : 0);
}

export function counterAction(state: GameState, seat: number, opts: CounterOptions = {}): Action {
  switch (roleOf(state, seat)) {
    case "lead":
      return counterLead(state, seat, opts);
    case "defend":
      return counterDefend(state, seat);
    case "throw":
      return counterThrow(state, seat);
    default:
      return getLegalActions(state, seat)[0] ?? { type: "pass" };
  }
}

function knowledgeOf(state: GameState, seat: number, opts: CounterOptions): SeatKnowledge | null {
  return opts.fast ? null : seatKnowledge(state, seat);
}

function counterLead(state: GameState, seat: number, opts: CounterOptions): Action {
  const trump = state.trumpSuit;
  const hand = state.players[seat].hand;
  const stock = state.drawPile.length;
  const k = knowledgeOf(state, seat, opts);
  const defender = state.defenderIndex;
  const endgame = stock === 0;

  // One candidate per rank: every card of it we're happy to lead (non-trumps,
  // plus trumps when it's that or nothing / late).
  const byRank = new Map<number, Card[]>();
  for (const c of hand) {
    const list = byRank.get(c.rank) ?? [];
    list.push(c);
    byRank.set(c.rank, list);
  }
  let best: { cards: Card[]; score: number } | null = null;
  for (const cards of byRank.values()) {
    const plain = cards.filter((c) => c.suit !== trump);
    const lead = (plain.length > 0 && !endgame ? plain : cards)
      .sort(byValue(trump))
      .slice(0, state.boutLimit);
    if (lead.length === 0) continue;
    const value = lead.reduce((s, c) => s + cardValue(c, trump), 0) / lead.length;
    let score = -value + (lead.length - 1) * 1.6;
    if (lead.every((c) => c.suit === trump)) score -= endgame ? 1 : 6;
    if (k) {
      const beat = lead.reduce((s, c) => s + beatChance(k, defender, c, trump), 0) / lead.length;
      score += (1 - beat) * (endgame ? 7 : 2.5);
    }
    // Shedding the whole hand at once ends the game for us.
    if (endgame && lead.length === hand.length) score += 50;
    if (!best || score > best.score) best = { cards: lead, score };
  }
  const cards = best?.cards ?? [hand[0]];
  return { type: "attack", cardIds: ids(cards) };
}

function counterDefend(state: GameState, seat: number): Action {
  const trump = state.trumpSuit;
  const hand = state.players[seat].hand;
  const stock = state.drawPile.length;
  const open = state.table
    .map((p, index) => ({ index, attack: p.attack, defense: p.defense }))
    .filter((p) => p.defense === null);

  // Perevodnoy: pass it on with a plain card of the rank when that's cheap.
  if (transferRoom(state) > 0) {
    const rank = state.table[0].attack.rank;
    const mine = hand.filter((c) => c.rank === rank).sort(byValue(trump));
    const plain = mine.filter((c) => c.suit !== trump || stock === 0);
    if (plain.length > 0) {
      return { type: "transfer", cardIds: ids(plain.slice(0, transferRoom(state))) };
    }
  }

  const cover = cheapestCover(open, hand, trump);
  if (!cover) return { type: "take" };

  const cost = cover.reduce(
    (s, c) => s + spend(c.card, state.table[c.index].attack, trump, stock),
    0,
  );
  const onTable = state.table.flatMap((p) => (p.defense ? [p.attack, p.defense] : [p.attack]));
  // Taking now also invites a pile-on; more cards on the table, worse.
  const takePain = burden(onTable, trump, stock) + Math.max(0, roomLeft(state)) * 0.5;
  if (stock === 0 || cost < takePain) {
    // Beat the hardest open card first, so a later take wastes the least.
    const first = [...cover].sort((a, b) => cardValue(b.card, trump) - cardValue(a.card, trump))[0];
    return { type: "defend", attackIndex: first.index, cardId: first.card.id };
  }
  return { type: "take" };
}

/**
 * Throwing in: every plain card that fits, cheapest first — a thrown card the
 * defender beats is a card shed, and pressure wins (measured: holding back
 * high cards, or cards the defender surely beats, both lost to the Rookie).
 * Trumps only to go out, or at the very end.
 */
function counterThrow(state: GameState, seat: number): Action {
  const trump = state.trumpSuit;
  const hand = state.players[seat].hand;
  const stock = state.drawPile.length;
  const room = roomLeft(state);
  const candidates = throwableCards(state, seat).sort(byValue(trump));
  if (candidates.length === 0 || room === 0) return { type: "pass" };
  const pileOn = state.phase === "pile-on";

  // Going out: throw it all if it fits.
  if (stock === 0 && candidates.length === hand.length && hand.length <= room) {
    return { type: "attack", cardIds: ids(hand) };
  }
  const picks = candidates.filter(
    (c) => c.suit !== trump || (stock === 0 && !pileOn && hand.length <= 2),
  );
  if (picks.length === 0) return { type: "pass" };
  return { type: "attack", cardIds: ids(picks.slice(0, room)) };
}

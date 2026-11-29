import type { Action, BoutPair, Card, GameState, Player, Rank, Suit } from "./types";
import { HAND_SIZE } from "./types";

// ---------------------------------------------------------------------------
// Card comparison
// ---------------------------------------------------------------------------

/** Can `defense` beat `attack` given the trump suit? */
export function canBeat(attack: Card, defense: Card, trumpSuit: Suit): boolean {
  if (defense.suit === attack.suit) return defense.rank > attack.rank;
  return defense.suit === trumpSuit && attack.suit !== trumpSuit;
}

// ---------------------------------------------------------------------------
// Table helpers
// ---------------------------------------------------------------------------

/** All ranks currently on the table (both attack and defense cards). */
export function getTableRanks(table: readonly BoutPair[]): Set<Rank> {
  const ranks = new Set<Rank>();
  for (const pair of table) {
    ranks.add(pair.attack.rank);
    if (pair.defense) ranks.add(pair.defense.rank);
  }
  return ranks;
}

export function allDefended(table: readonly BoutPair[]): boolean {
  return table.length > 0 && table.every((p) => p.defense !== null);
}

/** The cap on attack cards for a bout against a defender holding `defenderHand` cards. */
export function boutLimitFor(state: GameState, defenderHand: number): number {
  const cap = state.config.firstBoutFive && state.turnCount === 0 ? 5 : HAND_SIZE;
  return Math.min(cap, defenderHand);
}

/** How many more attack cards the table can take. */
export function roomLeft(state: GameState): number {
  return Math.max(0, state.boutLimit - state.table.length);
}

/** Next player who is still in the game (not isOut), wrapping around. */
export function nextActivePlayer(players: readonly Player[], fromIndex: number): number {
  const n = players.length;
  for (let offset = 1; offset < n; offset++) {
    const idx = (fromIndex + offset) % n;
    if (!players[idx].isOut) return idx;
  }
  return fromIndex;
}

/**
 * Who may add cards this bout, in the order they are asked: the lead attacker,
 * then round the table from the defender's left. With `neighbours`, only the
 * lead attacker and the defender's other neighbour.
 */
export function throwerOrder(state: GameState): number[] {
  const n = state.players.length;
  const order: number[] = [];
  const lead = state.attackerIndex;
  if (!state.players[lead].isOut) order.push(lead);
  for (let offset = 1; offset < n; offset++) {
    const seat = (state.defenderIndex + offset) % n;
    if (seat === state.defenderIndex || seat === lead) continue;
    if (state.players[seat].isOut) continue;
    order.push(seat);
  }
  if (state.config.throwIn === "neighbours") {
    const left = nextActivePlayer(state.players, state.defenderIndex);
    return order.filter((s) => s === lead || s === left);
  }
  return order;
}

/** The cards in `seat`'s hand that could be thrown in now. */
export function throwableCards(state: GameState, seat: number): Card[] {
  if (roomLeft(state) === 0) return [];
  const ranks = getTableRanks(state.table);
  return state.players[seat].hand.filter((c) => ranks.has(c.rank));
}

/** Whether a transfer is open to the defender right now (Perevodnoy, nothing beaten yet). */
export function transferRoom(state: GameState): number {
  if (state.config.variant !== "perevodnoy" || state.phase !== "defend") return 0;
  if (state.table.some((p) => p.defense !== null)) return 0;
  const rank = state.table[0]?.attack.rank;
  if (rank === undefined || state.table.some((p) => p.attack.rank !== rank)) return 0;
  const next = nextActivePlayer(state.players, state.defenderIndex);
  if (next === state.defenderIndex) return 0;
  const cap = boutLimitFor(state, state.players[next].hand.length);
  return Math.max(0, cap - state.table.length);
}

// ---------------------------------------------------------------------------
// Active player
// ---------------------------------------------------------------------------

export function getActivePlayer(state: GameState): number {
  switch (state.phase) {
    case "attack":
      return state.attackerIndex;
    case "defend":
      return state.defenderIndex;
    case "throw":
    case "pile-on":
      return state.thrower ?? -1;
    default:
      return -1;
  }
}

// ---------------------------------------------------------------------------
// Legal actions
// ---------------------------------------------------------------------------

/**
 * The legal moves as ATOMS — one card per attack/transfer. Laying several
 * cards at once (`cardIds` longer than one) is legal when `checkAction`
 * accepts it; listing every subset would run to thousands of actions for a
 * big hand. The UI and the validator both go through `checkAction`.
 */
export function getLegalActions(state: GameState): Action[] {
  const seat = getActivePlayer(state);
  if (seat < 0) return [];
  const hand = state.players[seat].hand;
  const actions: Action[] = [];
  switch (state.phase) {
    case "attack":
      for (const card of hand) actions.push({ type: "attack", cardIds: [card.id] });
      break;
    case "defend": {
      state.table.forEach((pair, i) => {
        if (pair.defense !== null) return;
        for (const card of hand) {
          if (canBeat(pair.attack, card, state.trumpSuit)) {
            actions.push({ type: "defend", attackIndex: i, cardId: card.id });
          }
        }
      });
      if (transferRoom(state) > 0) {
        const rank = state.table[0].attack.rank;
        for (const card of hand) {
          if (card.rank === rank) actions.push({ type: "transfer", cardIds: [card.id] });
        }
      }
      actions.push({ type: "take" });
      break;
    }
    case "throw":
    case "pile-on":
      for (const card of throwableCards(state, seat)) {
        actions.push({ type: "attack", cardIds: [card.id] });
      }
      actions.push({ type: "pass" });
      break;
  }
  return actions;
}

/** Why `action` by `seat` is illegal now, or null when it is legal. */
export function checkAction(state: GameState, seat: number, action: Action): string | null {
  if (seat !== getActivePlayer(state)) return "it is not your turn";
  const hand = state.players[seat].hand;
  const fromHand = (ids: readonly number[]): Card[] | string => {
    if (ids.length === 0) return "play at least one card";
    if (new Set(ids).size !== ids.length) return "a card is listed twice";
    const cards: Card[] = [];
    for (const id of ids) {
      const card = hand.find((c) => c.id === id);
      if (!card) return `card ${id} is not in your hand`;
      cards.push(card);
    }
    return cards;
  };

  switch (action.type) {
    case "attack": {
      const cards = fromHand(action.cardIds);
      if (typeof cards === "string") return cards;
      if (state.phase === "attack") {
        if (cards.some((c) => c.rank !== cards[0].rank)) return "open with cards of one rank";
        if (cards.length > state.boutLimit) return `at most ${state.boutLimit} cards this bout`;
        return null;
      }
      if (state.phase !== "throw" && state.phase !== "pile-on") return "you cannot attack now";
      const ranks = getTableRanks(state.table);
      if (cards.some((c) => !ranks.has(c.rank))) return "throw in only ranks on the table";
      if (cards.length > roomLeft(state)) return `the table holds ${roomLeft(state)} more`;
      return null;
    }
    case "defend": {
      if (state.phase !== "defend") return "nothing to beat";
      const pair = state.table[action.attackIndex];
      if (!pair || pair.defense !== null) return "that card is already beaten";
      const card = hand.find((c) => c.id === action.cardId);
      if (!card) return `card ${action.cardId} is not in your hand`;
      if (!canBeat(pair.attack, card, state.trumpSuit)) return "that card does not beat it";
      return null;
    }
    case "transfer": {
      const room = transferRoom(state);
      if (room === 0) return "you cannot transfer now";
      const cards = fromHand(action.cardIds);
      if (typeof cards === "string") return cards;
      const rank = state.table[0].attack.rank;
      if (cards.some((c) => c.rank !== rank)) return "transfer with the attack's rank";
      if (cards.length > room) return `the next defender can take only ${room} more`;
      return null;
    }
    case "take":
      return state.phase === "defend" ? null : "nothing to take";
    case "pass":
      return state.phase === "throw" || state.phase === "pile-on" ? null : "you cannot pass now";
  }
}

/** The action rebuilt from the engine's own data (sorted ids), for the validator. */
export function canonicalAction(action: Action): Action {
  switch (action.type) {
    case "attack":
    case "transfer":
      return { type: action.type, cardIds: [...action.cardIds].sort((a, b) => a - b) };
    case "defend":
      return { type: "defend", attackIndex: action.attackIndex, cardId: action.cardId };
    case "take":
      return { type: "take" };
    case "pass":
      return { type: "pass" };
  }
}

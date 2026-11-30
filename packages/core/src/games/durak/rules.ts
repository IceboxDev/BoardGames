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
  const firstBout = state.config.firstBoutFive && state.turnCount === 0;
  const cap = firstBout ? 5 : state.config.attackLimit === "hand" ? defenderHand : HAND_SIZE;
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
 * Who may add cards this bout, in priority order: the lead attacker, then
 * round the table from the defender's left. With `neighbours`, only the lead
 * attacker and the defender's other neighbour.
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

/** Whether the table is open to throw-ins at this moment (for anyone). */
export function throwsOpen(state: GameState): boolean {
  switch (state.phase) {
    case "defend":
      switch (state.config.throwInOpens) {
        case "any-time":
          return true;
        case "first-beaten":
          return state.table.some((p) => p.defense !== null);
        case "all-beaten":
          return false;
      }
      return false;
    case "throw":
    case "pile-on":
      return true;
    default:
      return false;
  }
}

/** The cards in `seat`'s hand that fit the table's ranks (and room) now. */
export function throwableCards(state: GameState, seat: number): Card[] {
  if (roomLeft(state) === 0) return [];
  const ranks = getTableRanks(state.table);
  return state.players[seat].hand.filter((c) => ranks.has(c.rank));
}

/** A thrower with nothing more to say: done, nothing that fits, or the table closed. */
export function isSettled(state: GameState, seat: number): boolean {
  return (
    state.passed.includes(seat) || !throwsOpen(state) || throwableCards(state, seat).length === 0
  );
}

/** Whether `seat` may throw in (or say it's done) right now. */
export function mayThrow(state: GameState, seat: number): boolean {
  const order = throwerOrder(state);
  const at = order.indexOf(seat);
  if (at < 0 || isSettled(state, seat)) return false;
  if (state.config.throwOrder === "fastest") return true;
  // Priority: everyone ahead has had their say.
  for (let i = 0; i < at; i++) if (!isSettled(state, order[i])) return false;
  return true;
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
// Who may move
// ---------------------------------------------------------------------------

/** Every seat with a move right now: the defender and the throwers can act at once. */
export function getActors(state: GameState): number[] {
  switch (state.phase) {
    case "attack":
      return [state.attackerIndex];
    case "defend":
      return [state.defenderIndex, ...throwerOrder(state).filter((s) => mayThrow(state, s))];
    case "throw":
    case "pile-on":
      return throwerOrder(state).filter((s) => mayThrow(state, s));
    default:
      return [];
  }
}

/** The one seat to move, or -1 when several may (or none). */
export function getActivePlayer(state: GameState): number {
  const actors = getActors(state);
  return actors.length === 1 ? actors[0] : -1;
}

/** With priority order: the thrower whose say it is (null with `fastest`, or nobody). */
export function priorityThrower(state: GameState): number | null {
  if (state.config.throwOrder !== "priority" || state.phase === "attack") return null;
  return throwerOrder(state).find((s) => mayThrow(state, s)) ?? null;
}

/**
 * One seat to move next when the game is simulated without a clock (search
 * playouts, tournaments, replays recorded before seats were kept): the lead,
 * else the defender while cards are open, else the first thrower in order.
 */
export function simActor(state: GameState): number {
  switch (state.phase) {
    case "attack":
      return state.attackerIndex;
    case "defend":
      return state.defenderIndex;
    case "throw":
    case "pile-on":
      return throwerOrder(state).find((s) => mayThrow(state, s)) ?? -1;
    default:
      return -1;
  }
}

type Role = "lead" | "defend" | "throw" | null;

/** What `seat` is doing at this moment. */
export function roleOf(state: GameState, seat: number): Role {
  if (state.phase === "attack") return seat === state.attackerIndex ? "lead" : null;
  if (state.phase === "defend" && seat === state.defenderIndex) return "defend";
  return mayThrow(state, seat) ? "throw" : null;
}

// ---------------------------------------------------------------------------
// Legal actions
// ---------------------------------------------------------------------------

/**
 * `seat`'s legal moves as ATOMS — one card per attack/transfer (default: the
 * one seat to move). Laying several cards at once (`cardIds` longer than one)
 * is legal when `checkAction` accepts it; listing every subset would run to
 * thousands of actions for a big hand. The UI and the validator both go
 * through `checkAction`.
 */
export function getLegalActions(state: GameState, seat: number = simActor(state)): Action[] {
  if (seat < 0) return [];
  const hand = state.players[seat].hand;
  const actions: Action[] = [];
  switch (roleOf(state, seat)) {
    case "lead":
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
      for (const card of throwableCards(state, seat)) {
        actions.push({ type: "attack", cardIds: [card.id] });
      }
      actions.push({ type: "pass" });
      break;
  }
  return actions;
}

/** Why a thrower can't throw in now, in words. */
function throwRefusal(state: GameState, seat: number): string {
  if (state.phase === "attack") return "wait for the lead";
  if (seat === state.defenderIndex) return "the defender can't throw in";
  if (!throwerOrder(state).includes(seat)) return "only the defender's neighbours throw in";
  if (state.passed.includes(seat)) return "you said you're done";
  if (!throwsOpen(state)) {
    return state.config.throwInOpens === "all-beaten"
      ? "wait until every card is beaten"
      : "wait until the defender beats a card";
  }
  if (roomLeft(state) === 0) return "the table is full";
  if (throwableCards(state, seat).length === 0) return "nothing of yours fits";
  return "someone ahead of you throws in first";
}

/** Why `action` by `seat` is illegal now, or null when it is legal. */
export function checkAction(state: GameState, seat: number, action: Action): string | null {
  if (state.phase === "game-over") return "the game is over";
  const player = state.players[seat];
  if (!player || player.isOut) return "you are not in this game";
  const role = roleOf(state, seat);
  const hand = player.hand;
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
      if (role === "lead") {
        const cards = fromHand(action.cardIds);
        if (typeof cards === "string") return cards;
        if (cards.some((c) => c.rank !== cards[0].rank)) return "open with cards of one rank";
        if (cards.length > state.boutLimit) return `at most ${state.boutLimit} cards this bout`;
        return null;
      }
      if (role !== "throw") return throwRefusal(state, seat);
      const cards = fromHand(action.cardIds);
      if (typeof cards === "string") return cards;
      const ranks = getTableRanks(state.table);
      if (cards.some((c) => !ranks.has(c.rank))) return "throw in only ranks on the table";
      if (cards.length > roomLeft(state)) return `the table holds ${roomLeft(state)} more`;
      return null;
    }
    case "defend": {
      if (role !== "defend") return "nothing for you to beat";
      const pair = state.table[action.attackIndex];
      if (!pair || pair.defense !== null) return "that card is already beaten";
      const card = hand.find((c) => c.id === action.cardId);
      if (!card) return `card ${action.cardId} is not in your hand`;
      if (!canBeat(pair.attack, card, state.trumpSuit)) return "that card does not beat it";
      return null;
    }
    case "transfer": {
      if (role !== "defend") return "you cannot transfer now";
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
      return role === "defend" ? null : "nothing to take";
    case "pass":
      return role === "throw" ? null : throwRefusal(state, seat);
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

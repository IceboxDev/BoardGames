import { createRng, randomSeed } from "../../lib/rng";
import { buildDeck, findFirstAttacker, shuffleInPlace } from "./deck";
import {
  boutLimitFor,
  canBeat,
  checkAction,
  getTableRanks,
  nextActivePlayer,
  roomLeft,
  throwableCards,
  throwerOrder,
} from "./rules";
import type {
  Action,
  ActionLogEntry,
  AIStrategyId,
  Card,
  DurakConfig,
  GameState,
  Player,
} from "./types";
import { HAND_SIZE } from "./types";

export const DEFAULT_CONFIG: DurakConfig = {
  variant: "podkidnoy",
  throwIn: "all",
  firstBoutFive: true,
};

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

/** The deal is the only random step, so `seed` alone reproduces a game. */
export function createInitialState(
  playerCount: number,
  strategies: (AIStrategyId | null)[],
  seed: number = randomSeed(),
  config: DurakConfig = DEFAULT_CONFIG,
): GameState {
  const deck = buildDeck();
  shuffleInPlace(deck, createRng(seed));

  const players: Player[] = [];
  for (let i = 0; i < playerCount; i++) {
    players.push({
      index: i,
      type: strategies[i] === null || strategies[i] === undefined ? "human" : "ai",
      hand: deck.splice(0, HAND_SIZE),
      isOut: false,
      aiStrategy: strategies[i] ?? undefined,
    });
  }

  // The next card fixes trump and goes face up under the stock: the last card drawn.
  const trumpCard = deck.shift();
  if (!trumpCard) throw new Error("Deck is empty after dealing — cannot determine trump");
  deck.push(trumpCard);

  const attackerIndex = findFirstAttacker(
    players.map((p) => p.hand),
    trumpCard.suit,
  );
  const defenderIndex = nextActivePlayer(players, attackerIndex);

  const state: GameState = {
    config,
    phase: "attack",
    players,
    drawPile: deck,
    trumpCard,
    trumpSuit: trumpCard.suit,
    discardPile: [],
    table: [],
    attackerIndex,
    defenderIndex,
    boutLimit: 0,
    thrower: null,
    passed: [],
    turnCount: 0,
    known: players.map(() => []),
    outOrder: [],
    durak: null,
    lastBout: null,
    stats: players.map(() => ({ defended: 0, taken: 0, cardsPickedUp: 0, transfers: 0 })),
    handHistory: [players.map((p) => p.hand.length)],
    actionLog: [],
  };
  state.boutLimit = boutLimitFor(state, players[defenderIndex].hand.length);
  return state;
}

// ---------------------------------------------------------------------------
// Cloning
// ---------------------------------------------------------------------------

/** A deep copy. Cards are never mutated, so they are shared. */
export function cloneState(state: GameState, keepLog = true): GameState {
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, hand: p.hand.slice() })),
    drawPile: state.drawPile.slice(),
    discardPile: state.discardPile.slice(),
    table: state.table.map((p) => ({ ...p })),
    passed: state.passed.slice(),
    known: state.known.map((k) => k.slice()),
    outOrder: state.outOrder.slice(),
    stats: state.stats.map((s) => ({ ...s })),
    handHistory: keepLog ? state.handHistory.slice() : [],
    actionLog: keepLog ? state.actionLog.slice() : [],
  };
}

export function applyActionPure(state: GameState, action: Action): GameState {
  const next = cloneState(state);
  applyAction(next, action);
  return next;
}

// ---------------------------------------------------------------------------
// Apply action (mutating)
// ---------------------------------------------------------------------------

/** Applies a legal action; throws on an illegal one, leaving the state untouched. */
export function applyAction(state: GameState, action: Action): void {
  const seat =
    state.phase === "attack"
      ? state.attackerIndex
      : state.phase === "defend"
        ? state.defenderIndex
        : (state.thrower ?? -1);
  const problem = checkAction(state, seat, action);
  if (problem) throw new Error(`Illegal ${action.type} by seat ${seat}: ${problem}`);
  applyUnchecked(state, seat, action);
}

/** Applies an action already known to be legal (search playouts). */
export function applyUnchecked(state: GameState, seat: number, action: Action): void {
  switch (action.type) {
    case "attack":
      handleAttack(state, seat, action.cardIds);
      break;
    case "defend":
      handleDefend(state, action.attackIndex, action.cardId);
      break;
    case "transfer":
      handleTransfer(state, action.cardIds);
      break;
    case "take":
      handleTake(state);
      break;
    case "pass":
      handlePass(state, seat);
      break;
  }
}

// ---------------------------------------------------------------------------
// Action handlers
// ---------------------------------------------------------------------------

function log(state: GameState, entry: Omit<ActionLogEntry, "turn">): void {
  state.actionLog.push({ turn: state.turnCount, ...entry });
}

function takeFromHand(state: GameState, seat: number, cardId: number): Card {
  const player = state.players[seat];
  const idx = player.hand.findIndex((c) => c.id === cardId);
  if (idx === -1) throw new Error(`Card ${cardId} not in player ${seat}'s hand`);
  const known = state.known[seat];
  const k = known.indexOf(cardId);
  if (k !== -1) known.splice(k, 1);
  return player.hand.splice(idx, 1)[0];
}

function handleAttack(state: GameState, seat: number, cardIds: readonly number[]): void {
  const opening = state.phase === "attack";
  const pileOn = state.phase === "pile-on";
  const cards = cardIds.map((id) => takeFromHand(state, seat, id));
  for (const card of cards) state.table.push({ attack: card, defense: null, by: seat });
  log(state, {
    playerIndex: seat,
    action: opening ? "attack" : "throw-in",
    card: cards[0],
    cards,
  });

  if (pileOn) {
    // Each thrower has one say while the defender is taking.
    state.passed.push(seat);
    advancePileOn(state);
    return;
  }
  state.phase = "defend";
  state.thrower = null;
}

function handleDefend(state: GameState, attackIndex: number, cardId: number): void {
  const pair = state.table[attackIndex];
  const card = takeFromHand(state, state.defenderIndex, cardId);
  if (!canBeat(pair.attack, card, state.trumpSuit)) throw new Error("does not beat");
  pair.defense = card;
  log(state, {
    playerIndex: state.defenderIndex,
    action: "defend",
    card,
    attackCard: pair.attack,
  });
  if (state.table.every((p) => p.defense !== null)) {
    // Everything is beaten: new ranks are on the table, so everyone is asked again.
    state.phase = "throw";
    state.passed = [];
    advanceThrow(state);
  }
}

function handleTransfer(state: GameState, cardIds: readonly number[]): void {
  const from = state.defenderIndex;
  const to = nextActivePlayer(state.players, from);
  const cards = cardIds.map((id) => takeFromHand(state, from, id));
  for (const card of cards) state.table.push({ attack: card, defense: null, by: from });
  state.stats[from].transfers++;
  log(state, { playerIndex: from, action: "transfer", card: cards[0], cards, to });
  state.attackerIndex = from;
  state.defenderIndex = to;
  state.boutLimit = boutLimitFor(state, state.players[to].hand.length);
  state.phase = "defend";
}

function handleTake(state: GameState): void {
  log(state, { playerIndex: state.defenderIndex, action: "take" });
  state.phase = "pile-on";
  state.passed = [];
  advancePileOn(state);
}

function handlePass(state: GameState, seat: number): void {
  log(state, { playerIndex: seat, action: "pass" });
  state.passed.push(seat);
  if (state.phase === "throw") advanceThrow(state);
  else advancePileOn(state);
}

/** The first thrower, in order, who has not passed and can add a card. */
function nextThrower(state: GameState): number | null {
  if (roomLeft(state) === 0) return null;
  for (const seat of throwerOrder(state)) {
    if (state.passed.includes(seat)) continue;
    if (throwableCards(state, seat).length > 0) return seat;
  }
  return null;
}

function advanceThrow(state: GameState): void {
  const seat = nextThrower(state);
  if (seat === null) resolveBout(state, true);
  else state.thrower = seat;
}

function advancePileOn(state: GameState): void {
  const seat = nextThrower(state);
  if (seat === null) resolveBout(state, false);
  else state.thrower = seat;
}

// ---------------------------------------------------------------------------
// Bout resolution
// ---------------------------------------------------------------------------

function resolveBout(state: GameState, successfulDefense: boolean): void {
  const defender = state.defenderIndex;
  state.lastBout = {
    bout: state.turnCount,
    pairs: state.table,
    defender,
    taken: !successfulDefense,
  };
  state.turnCount++;
  log(state, {
    playerIndex: defender,
    action: successfulDefense ? "bout-won" : "bout-lost",
  });

  if (successfulDefense) {
    for (const pair of state.table) {
      state.discardPile.push(pair.attack);
      if (pair.defense) state.discardPile.push(pair.defense);
    }
    state.stats[defender].defended++;
  } else {
    const hand = state.players[defender].hand;
    const known = state.known[defender];
    let picked = 0;
    for (const pair of state.table) {
      for (const card of pair.defense ? [pair.attack, pair.defense] : [pair.attack]) {
        hand.push(card);
        known.push(card.id);
        picked++;
      }
    }
    state.stats[defender].taken++;
    state.stats[defender].cardsPickedUp += picked;
  }

  state.table = [];
  state.thrower = null;
  state.passed = [];

  replenishHands(state);

  if (state.drawPile.length === 0) {
    // Out in seat order from the lead attacker, so a tie reads the way it was drawn.
    for (let offset = 0; offset < state.players.length; offset++) {
      const seat = (state.attackerIndex + offset) % state.players.length;
      const player = state.players[seat];
      if (!player.isOut && player.hand.length === 0) {
        player.isOut = true;
        state.outOrder.push(seat);
        log(state, { playerIndex: seat, action: "out" });
      }
    }
  }

  // Search playouts start with no history and keep none.
  if (state.handHistory.length > 0) {
    state.handHistory.push(state.players.map((p) => p.hand.length));
  }

  const active = state.players.filter((p) => !p.isOut);
  if (active.length <= 1) {
    state.phase = "game-over";
    state.durak = active.length === 1 ? active[0].index : null;
    return;
  }

  if (successfulDefense && !state.players[defender].isOut) {
    state.attackerIndex = defender;
  } else {
    // The defender either took (and loses the turn) or went out beating it.
    state.attackerIndex = nextActivePlayer(state.players, defender);
  }
  state.defenderIndex = nextActivePlayer(state.players, state.attackerIndex);
  state.boutLimit = boutLimitFor(state, state.players[state.defenderIndex].hand.length);
  state.phase = "attack";
}

/** Attacker first, then round the table, the defender last. */
function replenishHands(state: GameState): void {
  if (state.drawPile.length === 0) return;
  const n = state.players.length;
  drawUpTo(state, state.attackerIndex);
  for (let offset = 1; offset < n; offset++) {
    const idx = (state.attackerIndex + offset) % n;
    if (idx === state.defenderIndex || state.players[idx].isOut) continue;
    drawUpTo(state, idx);
  }
  drawUpTo(state, state.defenderIndex);
}

function drawUpTo(state: GameState, seat: number): void {
  const player = state.players[seat];
  while (player.hand.length < HAND_SIZE && state.drawPile.length > 0) {
    const card = state.drawPile.shift();
    if (!card) break;
    player.hand.push(card);
    // The face-up trump is the last card drawn: everyone sees who gets it.
    if (card.id === state.trumpCard.id) state.known[seat].push(card.id);
  }
}

/** The ranks open to a throw-in right now — re-exported for UIs. */
export { getTableRanks };

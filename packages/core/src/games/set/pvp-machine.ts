import { and, assign, fromCallback, not, type SnapshotFrom, setup } from "xstate";
import { createRng } from "../../lib/rng";
import { playerActionValidator, safeApply } from "../../machines/action-validation";
import { rankedByWinners } from "../../machines/outcome";
import type { GameMachineSpec } from "../../machines/types";
import {
  buildFullDeck,
  isValidSet as checkValidSet,
  findAllSets,
  setKey,
  shuffle,
  tableHasSet,
} from "./deck";
import { setManifest } from "./manifest";
import type { PlayerId, PvpGameResult, PvpPlayerRecordEntry, PvpPlayerState } from "./pvp-types";
import type { DealEntry, PerSetRecord, SetCardData } from "./types";

const DEAL_INTERVAL_MS = 600;
export const SELECTION_TIMEOUT_MS = 10_000;

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

export interface PvpGameContext {
  /** The deal seed — with the players' records, it reproduces the game. */
  seed: number;
  deck: SetCardData[];
  slots: (SetCardData | null)[];
  players: [PvpPlayerState, PvpPlayerState];
  activePlayer: PlayerId | null;
  selected: Set<number>;
  selectionDeadline: number;
  message: string;
  gameStartTime: number;
  setTimers: Record<string, number>;
  setCallTime: number;
  dealQueue: DealEntry[];
  calledDuringDeal: boolean;
  cardsDealtWhenCalled: number;
  resolveDelayMs: number;
  gameResult: PvpGameResult | null;
  /** Every change to the table in order, with its time — the replay's step-through. */
  moves: SetPvpMove[];
  /**
   * The seats asking for three more cards ("I see no SET"). When every seat
   * has asked, three cards are dealt beside the table — no penalty either
   * way. Cleared when a SET is taken (the table changed).
   */
  plusThreeVotes: PlayerId[];
}

/**
 * One logged change to the table. With the seed, the list rebuilds every
 * position exactly (`replayContexts`): the times are what the machine read
 * from its clock, so the find times come out the same.
 */
export type SetPvpMove =
  /** The dealer laid the next queued card. */
  | { kind: "deal"; at: number }
  /** A player called SET (during the deal or not). */
  | { kind: "call"; seat: PlayerId; duringDeal: boolean; at: number }
  /** The calling player picked (or put back) a card; the third resolves the call. */
  | { kind: "select"; seat: PlayerId; cardId: number; at: number }
  /** The caller ran out of time. */
  | { kind: "timeout"; at: number }
  /** A player asked for (or withdrew asking for) three more cards. */
  | { kind: "plus-three"; seat: PlayerId; at: number }
  /** No set left and no cards to deal: the game ended. */
  | { kind: "end"; at: number };

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export type PvpGameEvent =
  | { type: "START"; seed: number }
  | { type: "DEAL_NEXT" }
  | { type: "CALL_SET"; playerIndex: PlayerId }
  | { type: "SELECT_CARD"; cardId: number; playerIndex: PlayerId }
  | { type: "SELECTION_TIMEOUT" }
  | { type: "PLUS_THREE"; playerIndex: PlayerId };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function visibleCards(slots: (SetCardData | null)[]): SetCardData[] {
  return slots.filter((s): s is SetCardData => s !== null);
}

function computeUpdatedTimers(
  slots: (SetCardData | null)[],
  current: Record<string, number>,
  now: number,
): Record<string, number> {
  const visible = visibleCards(slots);
  if (visible.length < 3) return current;

  const allSets = findAllSets(visible);
  const currentKeys = new Set(allSets.map(([a, b, c]) => setKey(a.id, b.id, c.id)));

  const timers: Record<string, number> = {};

  for (const key of currentKeys) {
    timers[key] = current[key] ?? now;
  }

  return timers;
}

function isGameOverCheck(ctx: PvpGameContext): boolean {
  const visible = visibleCards(ctx.slots);
  return ctx.deck.length === 0 && visible.length > 0 && !tableHasSet(visible);
}

function emptyPlayerState(): PvpPlayerState {
  return { score: 0, penalties: 0, perSetRecords: [], streakEvents: [] };
}

function buildPlayerRecord(p: PvpPlayerState): PvpPlayerRecordEntry {
  const findTimes = p.perSetRecords.map((r) => r.totalFindTimeMs);
  return {
    setsFound: p.score,
    penalties: p.penalties,
    netScore: p.score - p.penalties,
    avgFindTimeMs:
      findTimes.length > 0
        ? Math.round(findTimes.reduce((a, b) => a + b, 0) / findTimes.length)
        : 0,
    fastestSetMs: findTimes.length > 0 ? Math.round(Math.min(...findTimes)) : 0,
    perSetDetails: p.perSetRecords,
  };
}

const INITIAL_CONTEXT: PvpGameContext = {
  seed: 0,
  deck: [],
  slots: [],
  players: [emptyPlayerState(), emptyPlayerState()],
  activePlayer: null,
  selected: new Set(),
  selectionDeadline: 0,
  message: "",
  gameStartTime: 0,
  setTimers: {},
  setCallTime: 0,
  dealQueue: [],
  calledDuringDeal: false,
  cardsDealtWhenCalled: 0,
  resolveDelayMs: 300,
  gameResult: null,
  moves: [],
  plusThreeVotes: [],
};

// ---------------------------------------------------------------------------
// Steps — pure, so the machine and the replay apply the very same changes
// ---------------------------------------------------------------------------

/** A fresh game: the seeded deck, the first twelve cards queued to deal. */
export function startContext(seed: number, now: number): PvpGameContext {
  const d = shuffle(buildFullDeck(), createRng(seed));
  const initialCards = d.slice(0, 12);
  const dealQueue: DealEntry[] = initialCards.map((card, i) => ({ slotIndex: i, card }));
  return {
    ...INITIAL_CONTEXT,
    seed,
    deck: d.slice(12),
    slots: Array(12).fill(null) as (SetCardData | null)[],
    players: [emptyPlayerState(), emptyPlayerState()],
    selected: new Set<number>(),
    gameStartTime: now,
    setTimers: {},
    dealQueue,
    moves: [],
    plusThreeVotes: [],
  };
}

/** The next queued card lands, and the sets on the table start (or keep) their clocks. */
function dealStep(ctx: PvpGameContext, now: number): PvpGameContext {
  const [next, ...rest] = ctx.dealQueue;
  if (!next) throw new Error("nothing to deal");
  const slots = [...ctx.slots];
  slots[next.slotIndex] = next.card;
  return {
    ...ctx,
    slots,
    dealQueue: rest,
    setTimers: computeUpdatedTimers(slots, ctx.setTimers, now),
  };
}

function callStep(
  ctx: PvpGameContext,
  seat: PlayerId,
  duringDeal: boolean,
  now: number,
): PvpGameContext {
  return {
    ...ctx,
    activePlayer: seat,
    setCallTime: now,
    selectionDeadline: now + SELECTION_TIMEOUT_MS,
    calledDuringDeal: duringDeal,
    cardsDealtWhenCalled: visibleCards(ctx.slots).length,
    selected: new Set<number>(),
    message: "",
  };
}

/** The caller's third card makes a set: score it and replace (or close up) the cards. */
function resolveValidStep(ctx: PvpGameContext, cardId: number, now: number): PvpGameContext {
  if (ctx.activePlayer === null) return ctx;
  const pid = ctx.activePlayer;
  const ids = [...ctx.selected, cardId];

  const timerKey = setKey(ids[0], ids[1], ids[2]);
  const visibilityTime = ctx.setTimers[timerKey] ?? ctx.gameStartTime;
  const reactionTimeMs = Math.max(0, ctx.setCallTime - visibilityTime);
  const selectionTimeMs = now - ctx.setCallTime;

  const visible = visibleCards(ctx.slots);
  const record: PerSetRecord = {
    reactionTimeMs,
    selectionTimeMs,
    totalFindTimeMs: reactionTimeMs + selectionTimeMs,
    boardSize: visible.length,
    calledDuringDeal: ctx.calledDuringDeal,
    cardsDealtWhenCalled: ctx.cardsDealtWhenCalled,
  };

  // Update the calling player's state
  const newPlayers = [...ctx.players] as [PvpPlayerState, PvpPlayerState];
  newPlayers[pid] = {
    ...newPlayers[pid],
    score: newPlayers[pid].score + 1,
    perSetRecords: [...newPlayers[pid].perSetRecords, record],
    streakEvents: [...newPlayers[pid].streakEvents, true],
  };

  // Remove set timer keys that involve removed cards
  const removedIdSet = new Set(ids);
  const newTimers: Record<string, number> = {};
  for (const [tk, tv] of Object.entries(ctx.setTimers)) {
    if (!tk.split("-").some((x) => removedIdSet.has(Number(x)))) {
      newTimers[tk] = tv;
    }
  }

  // Replace cards on the board
  const removeIndices = ids.map((cid) => ctx.slots.findIndex((s) => s !== null && s.id === cid));
  const nonNullCount = visible.length;
  const remainingQueue = [...ctx.dealQueue];

  let newSlots: (SetCardData | null)[];
  let newDeck = ctx.deck;
  let dealQueue: DealEntry[] = [];
  let resolveDelayMs = 300;

  if (nonNullCount <= 12 && ctx.deck.length >= 3) {
    const newCards = ctx.deck.slice(0, 3);
    newDeck = ctx.deck.slice(3);
    newSlots = [...ctx.slots];
    for (const idx of removeIndices) {
      newSlots[idx] = null;
    }
    const replacementQueue: DealEntry[] = removeIndices.map((idx, i) => ({
      slotIndex: idx,
      card: newCards[i],
    }));
    dealQueue = [...remainingQueue, ...replacementQueue];
    resolveDelayMs = 300;
  } else {
    newSlots = ctx.slots
      .map((s) => (s && removedIdSet.has(s.id) ? null : s))
      .filter((s): s is SetCardData => s !== null);

    if (newDeck.length === 0 && !tableHasSet(newSlots as SetCardData[])) {
      resolveDelayMs = 500;
      dealQueue = [];
    } else if (remainingQueue.length > 0) {
      dealQueue = remainingQueue;
      resolveDelayMs = 300;
    } else {
      dealQueue = [];
      resolveDelayMs = 0;
    }
  }

  return {
    ...ctx,
    plusThreeVotes: [],
    selected: new Set<number>(),
    activePlayer: null,
    selectionDeadline: 0,
    message: `Player ${pid + 1} found a SET!`,
    players: newPlayers,
    setTimers: newTimers,
    slots: newSlots,
    deck: newDeck,
    dealQueue,
    resolveDelayMs,
  };
}

/** A penalty for the caller — a wrong third card or the clock running out. */
function penaltyStep(ctx: PvpGameContext, message: string): PvpGameContext {
  if (ctx.activePlayer === null) return ctx;
  const pid = ctx.activePlayer;
  const newPlayers = [...ctx.players] as [PvpPlayerState, PvpPlayerState];
  newPlayers[pid] = {
    ...newPlayers[pid],
    penalties: newPlayers[pid].penalties + 1,
    streakEvents: [...newPlayers[pid].streakEvents, false],
  };
  return {
    ...ctx,
    selected: new Set<number>(),
    activePlayer: null,
    selectionDeadline: 0,
    message: `Player ${pid + 1}: ${message}`,
    players: newPlayers,
    resolveDelayMs: 300,
  };
}

/** Three more cards may be asked for: the table is still, and the deck has them. */
function canAskPlusThree(ctx: PvpGameContext): boolean {
  return ctx.activePlayer === null && ctx.dealQueue.length === 0 && ctx.deck.length >= 3;
}

/** Would `seat`'s ask be the last one needed (every other seat has asked)? */
function completesPlusThree(ctx: PvpGameContext, seat: PlayerId): boolean {
  if (!canAskPlusThree(ctx) || ctx.plusThreeVotes.includes(seat)) return false;
  return ctx.players.every((_, i) => i === seat || ctx.plusThreeVotes.includes(i as PlayerId));
}

/**
 * A seat asks for three more cards, or withdraws its ask. The last ask deals
 * three cards into three new places beside the table.
 */
function plusThreeStep(ctx: PvpGameContext, seat: PlayerId): PvpGameContext {
  if (ctx.plusThreeVotes.includes(seat)) {
    return { ...ctx, plusThreeVotes: ctx.plusThreeVotes.filter((s) => s !== seat), message: "" };
  }
  if (!completesPlusThree(ctx, seat)) {
    return {
      ...ctx,
      plusThreeVotes: [...ctx.plusThreeVotes, seat].sort((a, b) => a - b),
      message: `Player ${seat + 1} sees no SET — +3?`,
    };
  }
  const newCards = ctx.deck.slice(0, 3);
  const base = ctx.slots.length;
  return {
    ...ctx,
    plusThreeVotes: [],
    deck: ctx.deck.slice(3),
    slots: [...ctx.slots, null, null, null],
    dealQueue: newCards.map((card, i) => ({ slotIndex: base + i, card })),
    message: "Three more cards",
  };
}

function toggleStep(ctx: PvpGameContext, cardId: number): PvpGameContext {
  const newSelected = new Set(ctx.selected);
  if (newSelected.has(cardId)) {
    newSelected.delete(cardId);
    return { ...ctx, selected: newSelected, message: "" };
  }
  newSelected.add(cardId);
  return { ...ctx, selected: newSelected };
}

function isThirdCard(ctx: PvpGameContext, cardId: number): boolean {
  return !ctx.selected.has(cardId) && ctx.selected.size === 2;
}

function makesValidSet(ctx: PvpGameContext, cardId: number): boolean {
  const ids = [...ctx.selected, cardId];
  if (ids.length !== 3) return false;
  const cards = ids.map((id) => ctx.slots.find((s) => s !== null && s.id === id));
  const [a, b, c] = cards;
  return a != null && b != null && c != null && checkValidSet(a, b, c);
}

/** A card picked by the caller: a toggle, or the third card resolving the call. */
function selectStep(ctx: PvpGameContext, cardId: number, now: number): PvpGameContext {
  if (!isThirdCard(ctx, cardId)) return toggleStep(ctx, cardId);
  return makesValidSet(ctx, cardId)
    ? resolveValidStep(ctx, cardId, now)
    : penaltyStep(ctx, "not a valid SET!");
}

function endStep(ctx: PvpGameContext, now: number): PvpGameContext {
  const p0 = buildPlayerRecord(ctx.players[0]);
  const p1 = buildPlayerRecord(ctx.players[1]);
  let winner: 0 | 1 | "draw";
  if (p0.netScore > p1.netScore) winner = 0;
  else if (p1.netScore > p0.netScore) winner = 1;
  else winner = "draw";
  return {
    ...ctx,
    gameResult: {
      players: [p0, p1],
      winner,
      durationMs: now - ctx.gameStartTime,
      scoreA: p0.netScore,
      scoreB: p1.netScore,
    },
  };
}

/** One logged move applied to the table (without logging it again). */
export function applyMove(ctx: PvpGameContext, move: SetPvpMove): PvpGameContext {
  switch (move.kind) {
    case "deal":
      return dealStep(ctx, move.at);
    case "call":
      return callStep(ctx, move.seat, move.duringDeal, move.at);
    case "select":
      return selectStep(ctx, move.cardId, move.at);
    case "timeout":
      return penaltyStep(ctx, "time's up!");
    case "plus-three":
      return plusThreeStep(ctx, move.seat);
    case "end":
      return endStep(ctx, move.at);
  }
}

/** Apply `move` and log it — every machine change goes through here. */
function logged(ctx: PvpGameContext, move: SetPvpMove): PvpGameContext {
  return { ...applyMove(ctx, move), moves: [...ctx.moves, move] };
}

/** The table after each move of a saved game, from the deal on (`moves` from its log). */
export function replayContexts(
  seed: number,
  startedAt: number,
  moves: readonly SetPvpMove[],
): PvpGameContext[] {
  let ctx = startContext(seed, startedAt);
  const out = [ctx];
  for (const move of moves) {
    ctx = applyMove(ctx, move);
    out.push(ctx);
  }
  return out;
}

/** What a seat sees: the same for both seats (Set hides nothing). */
export function pvpView(ctx: PvpGameContext): SetPvpPlayerView {
  return {
    slots: ctx.slots,
    selected: [...ctx.selected],
    players: ctx.players,
    activePlayer: ctx.activePlayer,
    selectionDeadline: ctx.selectionDeadline,
    deckRemaining: ctx.deck.length,
    message: ctx.message,
    gameResult: ctx.gameResult,
    plusThreeVotes: [...(ctx.plusThreeVotes ?? [])],
  };
}

// ---------------------------------------------------------------------------
// Machine
// ---------------------------------------------------------------------------

export const setPvpMachine = setup({
  types: {} as {
    context: PvpGameContext;
    events: PvpGameEvent;
  },

  delays: {
    resolveDelay: ({ context }) => context.resolveDelayMs,
    selectionTimeout: () => SELECTION_TIMEOUT_MS,
  },

  actors: {
    dealingInterval: fromCallback<PvpGameEvent>(({ sendBack }) => {
      const id = setInterval(() => {
        sendBack({ type: "DEAL_NEXT" });
      }, DEAL_INTERVAL_MS);
      return () => clearInterval(id);
    }),
  },

  guards: {
    queueNotEmpty: ({ context }) => context.dealQueue.length > 0,
    isGameOver: ({ context }) => isGameOverCheck(context),
    enoughVisibleCards: ({ context }) => visibleCards(context.slots).length >= 3,

    isThirdCard: ({ context, event }) =>
      event.type === "SELECT_CARD" && isThirdCard(context, event.cardId),

    isValidSet: ({ context, event }) =>
      event.type === "SELECT_CARD" && makesValidSet(context, event.cardId),

    hasPendingQueue: ({ context }) => context.dealQueue.length > 0,
    noDelayNeeded: ({ context }) => context.dealQueue.length === 0 && !isGameOverCheck(context),
    completesPlusThree: ({ context, event }) =>
      event.type === "PLUS_THREE" && completesPlusThree(context, event.playerIndex),
    mayAskPlusThree: ({ context }) => canAskPlusThree(context),
  },

  actions: {
    askPlusThree: assign(({ context, event }) => {
      if (event.type !== "PLUS_THREE") return {};
      return safeApply("set-pvp", () =>
        logged(context, { kind: "plus-three", seat: event.playerIndex, at: Date.now() }),
      );
    }),

    initializePvpGame: assign(({ event }) =>
      startContext(event.type === "START" ? event.seed : 0, Date.now()),
    ),

    dealNext: assign(({ context }) =>
      safeApply("set-pvp", () => logged(context, { kind: "deal", at: Date.now() })),
    ),

    captureCall: assign(({ context, event }) => {
      if (event.type !== "CALL_SET") return {};
      return logged(context, {
        kind: "call",
        seat: event.playerIndex,
        duringDeal: false,
        at: Date.now(),
      });
    }),

    captureCallDuringDeal: assign(({ context, event }) => {
      if (event.type !== "CALL_SET") return {};
      return logged(context, {
        kind: "call",
        seat: event.playerIndex,
        duringDeal: true,
        at: Date.now(),
      });
    }),

    selectCard: assign(({ context, event }) => {
      if (event.type !== "SELECT_CARD" || context.activePlayer === null) return {};
      const seat = context.activePlayer;
      return safeApply("set-pvp", () =>
        logged(context, { kind: "select", seat, cardId: event.cardId, at: Date.now() }),
      );
    }),

    penalizeTimeout: assign(({ context }) => {
      if (context.activePlayer === null) return {};
      return logged(context, { kind: "timeout", at: Date.now() });
    }),

    finalizePvpGame: assign(({ context }) =>
      safeApply("set-pvp", () => logged(context, { kind: "end", at: Date.now() })),
    ),
  },
}).createMachine({
  id: "setPvp",
  initial: "idle",
  context: INITIAL_CONTEXT,

  states: {
    idle: {
      on: {
        START: {
          target: "#setPvp.dealing.active",
          actions: "initializePvpGame",
        },
      },
    },

    dealing: {
      initial: "active",
      on: {
        START: {
          target: "#setPvp.dealing.active",
          actions: "initializePvpGame",
        },
      },
      states: {
        awaitingDeal: {
          always: [
            {
              guard: "noDelayNeeded",
              target: "#setPvp.playing",
            },
          ],
          after: {
            resolveDelay: [
              {
                guard: "isGameOver",
                target: "#setPvp.gameOver",
                actions: "finalizePvpGame",
              },
              {
                target: "active",
              },
            ],
          },
          on: {
            START: {
              target: "#setPvp.dealing.active",
              actions: "initializePvpGame",
            },
          },
        },

        active: {
          invoke: {
            src: "dealingInterval",
          },
          on: {
            DEAL_NEXT: [
              {
                guard: "queueNotEmpty",
                actions: "dealNext",
              },
              {
                guard: "isGameOver",
                target: "#setPvp.gameOver",
                actions: "finalizePvpGame",
              },
              {
                target: "#setPvp.playing",
              },
            ],
            CALL_SET: {
              guard: "enoughVisibleCards",
              target: "#setPvp.selecting",
              actions: "captureCallDuringDeal",
            },
          },
        },
      },
    },

    playing: {
      always: [
        {
          guard: "isGameOver",
          target: "#setPvp.gameOver",
          actions: "finalizePvpGame",
        },
      ],
      on: {
        CALL_SET: {
          target: "#setPvp.selecting",
          actions: "captureCall",
        },
        PLUS_THREE: [
          {
            guard: "completesPlusThree",
            target: "#setPvp.dealing.active",
            actions: "askPlusThree",
          },
          { guard: "mayAskPlusThree", actions: "askPlusThree" },
        ],
        START: {
          target: "#setPvp.dealing.active",
          actions: "initializePvpGame",
        },
      },
    },

    selecting: {
      after: {
        // A call made mid-deal that runs out of time lets the deal finish,
        // as a wrong third card does (it used to stop the deal for good).
        selectionTimeout: [
          {
            guard: "hasPendingQueue",
            target: "#setPvp.dealing.awaitingDeal",
            actions: "penalizeTimeout",
          },
          {
            target: "#setPvp.playing",
            actions: "penalizeTimeout",
          },
        ],
      },
      on: {
        SELECT_CARD: [
          {
            guard: and(["isThirdCard", "isValidSet"]),
            target: "#setPvp.dealing.awaitingDeal",
            actions: "selectCard",
          },
          {
            guard: and(["isThirdCard", not("isValidSet"), "hasPendingQueue"]),
            target: "#setPvp.dealing.awaitingDeal",
            actions: "selectCard",
          },
          {
            guard: and(["isThirdCard", not("isValidSet")]),
            target: "#setPvp.playing",
            actions: "selectCard",
          },
          {
            actions: "selectCard",
          },
        ],
        START: {
          target: "#setPvp.dealing.active",
          actions: "initializePvpGame",
        },
      },
    },

    gameOver: {
      on: {
        START: {
          target: "#setPvp.dealing.active",
          actions: "initializePvpGame",
        },
      },
    },
  },
});

// ---------------------------------------------------------------------------
// Player view
// ---------------------------------------------------------------------------

export interface SetPvpPlayerView {
  slots: (SetCardData | null)[];
  /** Selected card ids — an array, since a `Set` does not survive JSON. */
  selected: number[];
  players: [PvpPlayerState, PvpPlayerState];
  activePlayer: PlayerId | null;
  selectionDeadline: number;
  deckRemaining: number;
  message: string;
  gameResult: PvpGameResult | null;
  /** The seats that asked for three more cards (every seat must, then three are dealt). */
  plusThreeVotes: number[];
}

// ---------------------------------------------------------------------------
// Spec export
// ---------------------------------------------------------------------------

/** A move a Set player makes. The seat is never part of it — it comes from the socket. */
export type SetPvpAction =
  | { type: "CALL_SET" }
  | { type: "SELECT_CARD"; cardId: number }
  /** Ask for three more cards — or, having asked, withdraw it. */
  | { type: "PLUS_THREE" };

function buildPvpLegalActions(
  snapshot: SnapshotFrom<typeof setPvpMachine>,
  player: number,
): SetPvpAction[] {
  const actions: SetPvpAction[] = [];
  const ctx = snapshot.context;

  if (snapshot.matches({ dealing: "active" }) || snapshot.matches("playing")) {
    actions.push({ type: "CALL_SET" });
  }

  if (snapshot.matches("playing") && canAskPlusThree(ctx)) {
    actions.push({ type: "PLUS_THREE" });
  }

  if (snapshot.matches("selecting") && ctx.activePlayer === player) {
    for (const card of visibleCards(ctx.slots)) {
      actions.push({ type: "SELECT_CARD", cardId: card.id });
    }
  }

  return actions;
}

/** The machine event for a validated move, seated from the authenticated player. */
function toPvpEvent(action: SetPvpAction, player: number): PvpGameEvent {
  const playerIndex = player as PlayerId;
  if (action.type === "CALL_SET") return { type: "CALL_SET", playerIndex };
  if (action.type === "PLUS_THREE") return { type: "PLUS_THREE", playerIndex };
  return { type: "SELECT_CARD", cardId: action.cardId, playerIndex };
}

export const setPvpSpec: GameMachineSpec<
  typeof setPvpMachine,
  SetPvpPlayerView,
  SetPvpAction,
  PvpGameResult | null
> = {
  machine: setPvpMachine,
  manifest: setManifest,

  buildStart: ({ seed }) => ({ type: "START", seed }),

  getPlayerView(snapshot, _player) {
    return pvpView(snapshot.context);
  },

  getLegalActions(snapshot, player) {
    return buildPvpLegalActions(snapshot, player);
  },

  validateAction: playerActionValidator<typeof setPvpMachine, SetPvpAction, PvpGameEvent>({
    legalActions: buildPvpLegalActions,
    toEvent: toPvpEvent,
  }),

  getActivePlayer(snapshot) {
    // -1 = simultaneous (both can CALL_SET)
    return snapshot.context.activePlayer ?? -1;
  },

  getResult(snapshot) {
    return snapshot.context.gameResult;
  },

  isGameOver(snapshot) {
    return snapshot.matches("gameOver");
  },

  getOutcome(snapshot) {
    const r = snapshot.context.gameResult;
    if (!r) return null;
    return rankedByWinners(2, r.winner === "draw" ? [] : [r.winner], [r.scoreA, r.scoreB]);
  },

  // v2 adds the start time and every move, so a replay steps through the game.
  getReplayLog(snapshot) {
    const { gameResult, seed, gameStartTime, moves } = snapshot.context;
    if (!gameResult) return null;
    return { formatVersion: 2, seed, result: gameResult, startedAt: gameStartTime, moves };
  },
};

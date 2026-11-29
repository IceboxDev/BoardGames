import { assign, fromPromise, type SnapshotFrom, setup } from "xstate";
import { z } from "zod";
import { createRng } from "../../lib/rng";
import {
  acceptAction,
  parseActionSync,
  rejectAction,
  safeApply,
} from "../../machines/action-validation";
import { strategyGuard, typedSeatStrategies } from "../../machines/seats";
import type { GameMachineSpec } from "../../machines/types";
import { decisionSeed, getStrategy } from "./ai-strategies";
import { applyActionPure, createInitialState, DEFAULT_CONFIG } from "./game-engine";
import { durakManifest } from "./manifest";
import { durakOutcome } from "./outcome";
import { buildPlayerView } from "./player-view";
import type { DurakReplay } from "./replay";
import { canonicalAction, checkAction, getActivePlayer, getLegalActions } from "./rules";
import {
  type Action,
  AI_STRATEGY_LABELS,
  type AIStrategyId,
  type DurakConfig,
  type DurakPlayerView,
  type DurakResult,
  type GameState,
} from "./types";

// ---------------------------------------------------------------------------
// Context & events
// ---------------------------------------------------------------------------

export interface DurakContext {
  gameState: GameState;
  /** The deal's seed — with `moves`, it reproduces the game. */
  seed: number;
  strategies: (AIStrategyId | null)[];
  /** Every move applied, in order (the replay record). */
  moves: Action[];
  /** Bouts the machine has already paused after. */
  seenBouts: number;
}

export type DurakEvent =
  | {
      type: "START";
      playerCount: number;
      strategies: (AIStrategyId | null)[];
      seed: number;
      config?: DurakConfig;
    }
  | { type: "PLAYER_ACTION"; action: Action; player: number }
  | { type: "RESET" };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isAiTurn(gs: GameState): boolean {
  if (gs.phase === "game-over") return false;
  return gs.players[getActivePlayer(gs)]?.type === "ai";
}

function computeAiAction(gs: GameState, seed: number, moves: number): Action {
  const seat = getActivePlayer(gs);
  const strategy = getStrategy(gs.players[seat].aiStrategy ?? "heuristic-v1");
  return strategy.pickAction(gs, seat, createRng(decisionSeed(seed, moves)));
}

/** Applies `action` as the active seat; an illegal one changes nothing. */
function applied(context: DurakContext, action: Action) {
  return safeApply("durak", () => ({
    gameState: applyActionPure(context.gameState, action),
    moves: [...context.moves, action],
  }));
}

// ---------------------------------------------------------------------------
// Machine
// ---------------------------------------------------------------------------

const PLACEHOLDER = null as unknown as GameState;

export const durakMachine = setup({
  types: {} as {
    context: DurakContext;
    events: DurakEvent;
  },

  delays: {
    aiDelay: 550,
    /** A finished bout stays readable on the table before the AI opens the next. */
    settleDelay: 1000,
  },

  actors: {
    computeAiMove: fromPromise(
      async ({ input }: { input: { state: GameState; seed: number; moves: number } }) =>
        computeAiAction(input.state, input.seed, input.moves),
    ),
  },

  guards: {
    isGameOver: ({ context }) => context.gameState.phase === "game-over",
    boutJustEnded: ({ context }) => context.gameState.turnCount > context.seenBouts,
    isAiTurn: ({ context }) => isAiTurn(context.gameState),
  },

  actions: {
    initGame: assign(({ event }) => {
      if (event.type !== "START") return {};
      return safeApply("durak", () => ({
        gameState: createInitialState(
          event.playerCount,
          event.strategies,
          event.seed,
          event.config ?? DEFAULT_CONFIG,
        ),
        seed: event.seed,
        strategies: event.strategies,
        moves: [],
        seenBouts: 0,
      }));
    }),

    applyPlayerAction: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION") return {};
      if (event.player !== getActivePlayer(context.gameState)) return {};
      return applied(context, event.action);
    }),

    applyAiAction: assign(({ context, event }) => {
      const action = (event as unknown as { output: Action }).output;
      return applied(context, action);
    }),

    markBoutSeen: assign(({ context }) => ({ seenBouts: context.gameState.turnCount })),
  },
}).createMachine({
  id: "durak",
  initial: "idle",
  context: { gameState: PLACEHOLDER, seed: 0, strategies: [], moves: [], seenBouts: 0 },

  states: {
    idle: {
      on: {
        START: { target: "active", actions: "initGame" },
      },
    },

    active: {
      initial: "routing",

      states: {
        routing: {
          always: [
            { guard: "isGameOver", target: "#durak.gameOver" },
            { guard: "boutJustEnded", target: "settling", actions: "markBoutSeen" },
            { guard: "isAiTurn", target: "aiComputing" },
            { target: "awaitingPlayer" },
          ],
        },

        awaitingPlayer: {
          on: {
            PLAYER_ACTION: { target: "routing", actions: "applyPlayerAction" },
          },
        },

        // The bout's cards leave the table; a person may already open the next.
        settling: {
          after: { settleDelay: "routing" },
          on: {
            PLAYER_ACTION: { target: "routing", actions: "applyPlayerAction" },
          },
        },

        aiComputing: {
          invoke: {
            id: "computeAiMove",
            src: "computeAiMove",
            input: ({ context }) => ({
              state: context.gameState,
              seed: context.seed,
              moves: context.moves.length,
            }),
            onDone: { target: "aiDelay", actions: "applyAiAction" },
            // Back off before retrying — straight to `routing` would re-invoke
            // a failing AI in a tight loop.
            onError: { target: "aiDelay" },
          },
        },

        aiDelay: {
          after: { aiDelay: "routing" },
        },
      },

      on: {
        START: { target: "active", actions: "initGame" },
        RESET: { target: "idle" },
      },
    },

    gameOver: {
      on: {
        START: { target: "active", actions: "initGame" },
        RESET: { target: "idle" },
      },
    },
  },
});

// ---------------------------------------------------------------------------
// Legal actions & validation
// ---------------------------------------------------------------------------

type Snapshot = SnapshotFrom<typeof durakMachine>;

function legalActionsFor(snapshot: Snapshot, player: number): Action[] {
  const gs = snapshot.context.gameState;
  // Context holds a placeholder until START, so a pre-game snapshot has no state.
  if (!gs || getActivePlayer(gs) !== player) return [];
  return getLegalActions(gs);
}

const WireActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("attack"),
    cardIds: z.array(z.number().int().min(0).max(35)).min(1).max(6),
  }),
  z.object({
    type: z.literal("defend"),
    attackIndex: z.number().int().min(0).max(11),
    cardId: z.number().int().min(0).max(35),
  }),
  z.object({
    type: z.literal("transfer"),
    cardIds: z.array(z.number().int().min(0).max(35)).min(1).max(4),
  }),
  z.object({ type: z.literal("take") }),
  z.object({ type: z.literal("pass") }),
]);

/**
 * Laying several cards at once can't be enumerated (a big hand has thousands
 * of subsets), so the engine's legal ATOMS aren't the whole move space. The
 * validator parses the action's shape, asks the engine's own `checkAction`,
 * and hands the machine a canonical action rebuilt from the parsed fields —
 * nothing else from the client gets through.
 */
function validateDurakAction(snapshot: Snapshot, player: number, raw: unknown) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return rejectAction("action must be an object");
  }
  const envelope = raw as Record<string, unknown>;
  if (envelope.type !== "PLAYER_ACTION") {
    return rejectAction(`unsupported action type "${String(envelope.type)}"`);
  }
  const gs = snapshot.context.gameState;
  if (!gs || gs.phase === "game-over") return rejectAction("you have no legal actions right now");
  const parsed = parseActionSync(WireActionSchema, envelope.action);
  if (!parsed.ok) return rejectAction(parsed.reason);
  const action = canonicalAction(parsed.value);
  const problem = checkAction(gs, player, action);
  if (problem) return rejectAction(problem);
  return acceptAction({ type: "PLAYER_ACTION" as const, action, player });
}

// ---------------------------------------------------------------------------
// Spec export
// ---------------------------------------------------------------------------

const toStrategy = strategyGuard("Durak", AI_STRATEGY_LABELS);

export const durakSpec: GameMachineSpec<typeof durakMachine, DurakPlayerView, Action, DurakResult> =
  {
    machine: durakMachine,
    manifest: durakManifest,

    buildStart: ({ seats, config, seed }) => ({
      type: "START",
      playerCount: seats.length,
      strategies: typedSeatStrategies(seats, toStrategy),
      seed,
      config: durakManifest.config.parse(config ?? {}),
    }),

    getPlayerView(snapshot, player) {
      return buildPlayerView(snapshot.context.gameState, player);
    },

    getLegalActions(snapshot, player) {
      return legalActionsFor(snapshot, player);
    },

    validateAction: validateDurakAction,

    getActivePlayer(snapshot) {
      const gs = snapshot.context.gameState;
      return gs ? getActivePlayer(gs) : -1;
    },

    getResult(snapshot) {
      const gs = snapshot.context.gameState;
      if (gs?.phase !== "game-over") return null;
      return { durak: gs.durak, isDraw: gs.durak === null, turnCount: gs.turnCount };
    },

    isGameOver(snapshot) {
      return snapshot.matches("gameOver");
    },

    getOutcome(snapshot) {
      const gs = snapshot.context.gameState;
      return gs?.phase === "game-over" ? durakOutcome(gs) : null;
    },

    getReplayLog(snapshot) {
      const { gameState: gs, seed, strategies, moves } = snapshot.context;
      if (gs?.phase !== "game-over") return null;
      const replay: DurakReplay = {
        formatVersion: 2,
        seed,
        config: gs.config,
        strategies,
        moves,
        durak: gs.durak,
      };
      return replay;
    },
  };

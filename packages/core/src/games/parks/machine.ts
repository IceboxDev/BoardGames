import { assign, fromPromise, type SnapshotFrom, setup } from "xstate";
import { playerActionValidator, safeApply } from "../../machines/action-validation";
import { strategyGuard, typedSeatStrategies } from "../../machines/seats";
import type { GameMachineSpec } from "../../machines/types";
import { getAILegalActions, getStrategy } from "./ai-strategies";
import { applyActionPure, createInitialState } from "./game-engine";
import { parksManifest } from "./manifest";
import { parksOutcome } from "./outcome";
import { buildParksPlayerView } from "./player-view";
import { getActivePlayer, getLegalActions } from "./rules";
import { scorePlayer } from "./scoring";
import {
  type Action,
  AI_STRATEGY_LABELS,
  type AIStrategyId,
  type GameState,
  type ParksPlayerView,
  type ParksResult,
  type ScoreBreakdown,
} from "./types";

// ---------------------------------------------------------------------------
// Context & events
// ---------------------------------------------------------------------------

export interface ParksContext {
  gameState: GameState;
  /** The setup seed — with `strategies` and `moves`, it reproduces the game. */
  seed: number;
  /** Each seat's AI strategy (null = a person), as the game started. */
  strategies: (AIStrategyId | null)[];
  /** Every move applied, people's and AI's alike, in order — the replay's script. */
  moves: ParksMove[];
}

/** One applied move: who was to act and the engine action. */
export interface ParksMove {
  seat: number;
  action: Action;
}

export type ParksEvent =
  | { type: "START"; strategies: (AIStrategyId | null)[]; seed: number }
  | { type: "PLAYER_ACTION"; action: Action }
  | { type: "RESET" };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isAiTurn(gs: GameState): boolean {
  if (gs.phase === "game-over") return false;
  const active = gs.players[gs.activePlayer];
  return !!active && active.type === "ai";
}

function computeAiAction(gs: GameState): Action {
  const active = gs.players[gs.activePlayer];
  const strategyId = active.aiStrategy ?? "random";
  const strategy = getStrategy(strategyId);
  const legal = getAILegalActions(gs);
  if (legal.length === 0) throw new Error("No legal actions for AI");
  return strategy.pickAction(gs, legal, gs.activePlayer);
}

// ---------------------------------------------------------------------------
// Machine
// ---------------------------------------------------------------------------

const PLACEHOLDER = null as unknown as GameState;

export const parksMachine = setup({
  types: {} as {
    context: ParksContext;
    events: ParksEvent;
  },

  delays: {
    aiDelay: 400,
  },

  actors: {
    computeAiMove: fromPromise(async ({ input }: { input: { state: GameState } }) => {
      return computeAiAction(input.state);
    }),
  },

  guards: {
    isGameOver: ({ context }) => context.gameState.phase === "game-over",
    isAiTurn: ({ context }) => isAiTurn(context.gameState),
  },

  actions: {
    initGame: assign(({ event }) => {
      if (event.type !== "START") return {};
      return safeApply("parks", () => ({
        gameState: createInitialState(event.strategies, event.seed),
        seed: event.seed,
        strategies: [...event.strategies],
        moves: [],
      }));
    }),

    applyPlayerAction: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION") return {};
      return safeApply("parks", () => ({
        gameState: applyActionPure(context.gameState, event.action),
        moves: [
          ...context.moves,
          { seat: getActivePlayer(context.gameState), action: event.action },
        ],
      }));
    }),

    applyAiAction: assign(({ context, event }) => {
      const action = (event as unknown as { output: Action }).output;
      return safeApply("parks", () => ({
        gameState: applyActionPure(context.gameState, action),
        moves: [...context.moves, { seat: context.gameState.activePlayer, action }],
      }));
    }),
  },
}).createMachine({
  id: "parks",
  initial: "idle",
  context: { gameState: PLACEHOLDER, seed: 0, strategies: [], moves: [] },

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
            { guard: "isGameOver", target: "#parks.gameOver" },
            { guard: "isAiTurn", target: "aiComputing" },
            { target: "humanTurn" },
          ],
        },

        humanTurn: {
          on: {
            PLAYER_ACTION: { target: "routing", actions: "applyPlayerAction" },
          },
        },

        aiComputing: {
          invoke: {
            id: "computeAiMove",
            src: "computeAiMove",
            input: ({ context }) => ({ state: context.gameState }),
            onDone: {
              target: "aiDelay",
              actions: "applyAiAction",
            },
            // Back off before retrying — straight to `routing` would re-invoke
            // a failing AI in a tight loop.
            onError: { target: "aiDelay" },
          },
        },

        aiDelay: {
          after: {
            aiDelay: "routing",
          },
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

function computeResult(gs: GameState): ParksResult | null {
  if (gs.phase !== "game-over") return null;
  const breakdowns: ScoreBreakdown[] = gs.players.map((p) => scorePlayer(p));
  const scores = breakdowns.map((b) => b.total);
  const max = Math.max(...scores);
  const tied = scores.filter((s) => s === max).length > 1;
  // Tiebreak: most parks visited
  let winner = scores.indexOf(max);
  if (tied) {
    let bestParks = -1;
    for (let i = 0; i < gs.players.length; i++) {
      if (scores[i] === max && gs.players[i].parks.length > bestParks) {
        bestParks = gs.players[i].parks.length;
        winner = i;
      }
    }
  }
  const isDraw =
    tied &&
    gs.players
      .filter((_, i) => scores[i] === max)
      .every((p) => p.parks.length === gs.players[winner].parks.length);
  return { scores, breakdowns, winner, isDraw };
}

// ---------------------------------------------------------------------------
// Legal actions (single source of truth for the spec and the validator)
// ---------------------------------------------------------------------------

function legalActionsFor(snapshot: SnapshotFrom<typeof parksMachine>, player: number): Action[] {
  const gs = snapshot.context.gameState;
  // Context holds a placeholder until START, so a pre-game snapshot has no state.
  if (!gs) return [];
  return getLegalActions(gs, player);
}

// ---------------------------------------------------------------------------
// Spec export
// ---------------------------------------------------------------------------

const toStrategy = strategyGuard("Parks", AI_STRATEGY_LABELS);

export const parksSpec: GameMachineSpec<typeof parksMachine, ParksPlayerView, Action, ParksResult> =
  {
    machine: parksMachine,
    manifest: parksManifest,

    buildStart: ({ seats, seed }) => ({
      type: "START",
      strategies: typedSeatStrategies(seats, toStrategy),
      seed,
    }),

    getPlayerView(snapshot) {
      return buildParksPlayerView(snapshot.context.gameState);
    },

    getLegalActions(snapshot, player) {
      return legalActionsFor(snapshot, player);
    },

    validateAction: playerActionValidator({
      legalActions: legalActionsFor,
      toEvent: (action) => ({ type: "PLAYER_ACTION", action }) as const,
    }),

    getActivePlayer(snapshot) {
      return getActivePlayer(snapshot.context.gameState);
    },

    getResult(snapshot) {
      return computeResult(snapshot.context.gameState);
    },

    isGameOver(snapshot) {
      return snapshot.matches("gameOver");
    },

    getOutcome(snapshot) {
      const gs = snapshot.context.gameState;
      return gs?.phase === "game-over" ? parksOutcome(gs) : null;
    },

    getReplayLog(snapshot) {
      const { gameState: gs, seed, strategies, moves } = snapshot.context;
      if (gs?.phase !== "game-over") return null;
      // v2 adds `strategies` + `moves`, enough to rebuild every position (`replay-views.ts`).
      return { formatVersion: 2, seed, actionLog: gs.actionLog, strategies, moves };
    },
  };

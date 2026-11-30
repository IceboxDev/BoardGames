import { assign, fromPromise, type SnapshotFrom, setup } from "xstate";
import { randomSeed } from "../../lib/rng";
import { playerActionValidator, safeApply } from "../../machines/action-validation";
import { strategyGuard, typedSeatStrategies } from "../../machines/seats";
import type { GameMachineSpec } from "../../machines/types";
import { type AiOffload, pickAiActionAsync } from "./ai-strategies";
import { applyActionPure, createInitialState } from "./game-engine";
import { type HungerConfig, theHungerManifest } from "./manifest";
import { hungerOutcome } from "./outcome";
import { buildPlayerView } from "./player-view";
import { getActivePlayer, getLegalActions } from "./rules";
import {
  type Action,
  type AIStrategyId,
  ALL_STRATEGIES,
  type GameOptions,
  type GameState,
  type HungerPlayerView,
  type HungerResult,
} from "./types";
import { isUndoable } from "./undo";

// ---------------------------------------------------------------------------
// Context & events
// ---------------------------------------------------------------------------

/** Pacing (ms). Tests START with `{ ai: 1 }` under fake timers. */
export interface HungerBeats {
  /** Pause before an AI seat acts, so humans can follow the board. */
  ai: number;
}

export const DEFAULT_BEATS: HungerBeats = { ai: 450 };

export interface HungerContext {
  gameState: GameState;
  beats: HungerBeats;
  /**
   * States before each undoable action the deciding player took this turn,
   * newest last. Cleared by anything that reveals, involves luck, or passes
   * the decision on (see undo.ts).
   */
  undo: { player: number; states: GameState[] } | null;
  /**
   * Every action applied, in order, AI and human alike — what the replay log
   * keeps so a finished game rebuilds exactly. An undo drops the last one
   * (the undo stack's top is always the state before the last move).
   */
  moves: HungerMove[];
}

/** One applied action: `applyActionPure(state, seat, action)`. */
export interface HungerMove {
  seat: number;
  action: Action;
}

const UNDO_DEPTH = 50;

export type HungerEvent =
  | {
      type: "START";
      playerCount: number;
      strategies: (AIStrategyId | null)[];
      options?: Partial<GameOptions>;
      seed?: number;
      beats?: Partial<HungerBeats>;
    }
  /** `player`: the authenticated seat, set by `validateAction`. */
  | { type: "PLAYER_ACTION"; action: Action; player?: number }
  | { type: "RESET" };

const PLACEHOLDER = null as unknown as GameState;

function isAiTurn(gs: GameState | null): boolean {
  if (!gs || gs.phase === "game-over") return false;
  const active = getActivePlayer(gs);
  return gs.players[active]?.type === "ai";
}

/** The AI actor, with search seats' decisions sent to `offload` when there is one. */
function aiActors(offload: AiOffload | null) {
  return {
    computeAiMove: fromPromise(async ({ input }: { input: { state: GameState } }) => {
      // Yield so the session manager flushes the previous state first.
      await new Promise((resolve) => setTimeout(resolve, 0));
      return {
        seat: getActivePlayer(input.state),
        action: await pickAiActionAsync(input.state, offload),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Machine
// ---------------------------------------------------------------------------

export const theHungerMachine = setup({
  types: {} as {
    context: HungerContext;
    events: HungerEvent;
  },

  delays: {
    aiDelay: ({ context }) => context.beats.ai,
  },

  // No offload by default: search seats play Nosferatu's move until the
  // server binds a worker pool with `withHungerAiOffload`.
  actors: aiActors(null),

  guards: {
    noGame: ({ context }) => !context.gameState,
    isGameOver: ({ context }) => context.gameState?.phase === "game-over",
    isAiTurn: ({ context }) => isAiTurn(context.gameState),
  },

  actions: {
    initGame: assign(({ event }) => {
      if (event.type !== "START") return {};
      return safeApply("the-hunger", () => ({
        gameState: createInitialState({
          playerCount: event.playerCount,
          strategies: event.strategies,
          seed: event.seed ?? randomSeed(),
          options: event.options,
        }),
        beats: { ...DEFAULT_BEATS, ...event.beats },
        undo: null,
        moves: [],
      }));
    }),

    applyPlayerAction: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION") return {};
      return safeApply("the-hunger", () => {
        // The validator admits the active seat's actions (and its own undo),
        // plus an early starting-Mission pick from any seat still choosing.
        const player = event.player ?? getActivePlayer(context.gameState);
        if (event.action.type === "undo") {
          const states = context.undo?.states ?? [];
          const previous = states[states.length - 1];
          if (!previous || context.undo?.player !== player) return {};
          const rest = states.slice(0, -1);
          return {
            gameState: previous,
            undo: rest.length > 0 ? { player, states: rest } : null,
            moves: context.moves.slice(0, -1),
          };
        }
        const before = context.gameState;
        const gameState = applyActionPure(before, player, event.action);
        const kept = context.undo?.player === player ? context.undo.states : [];
        return {
          gameState,
          moves: [...context.moves, { seat: player, action: event.action }],
          undo: isUndoable(before, gameState, event.action)
            ? { player, states: [...kept, before].slice(-UNDO_DEPTH) }
            : null,
        };
      });
    }),
  },
}).createMachine({
  id: "the-hunger",
  initial: "idle",
  context: { gameState: PLACEHOLDER, beats: DEFAULT_BEATS, undo: null, moves: [] },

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
            { guard: "noGame", target: "#the-hunger.idle" },
            { guard: "isGameOver", target: "#the-hunger.gameOver" },
            { guard: "isAiTurn", target: "aiThinking" },
            { target: "awaitingPlayer" },
          ],
        },

        awaitingPlayer: {
          on: { PLAYER_ACTION: { target: "routing", actions: "applyPlayerAction" } },
        },

        aiThinking: {
          after: { aiDelay: "aiActing" },
          // A human's starting-Mission pick may land while an AI seat thinks.
          on: { PLAYER_ACTION: { target: "routing", actions: "applyPlayerAction" } },
        },

        aiActing: {
          invoke: {
            id: "computeAiMove",
            src: "computeAiMove",
            input: ({ context }) => ({ state: context.gameState }),
            onDone: {
              target: "routing",
              actions: assign(({ context, event }) =>
                safeApply("the-hunger", () => ({
                  gameState: applyActionPure(
                    context.gameState,
                    event.output.seat,
                    event.output.action,
                  ),
                  // Nobody undoes past an AI move.
                  undo: null,
                  moves: [
                    ...context.moves,
                    { seat: event.output.seat, action: event.output.action },
                  ],
                })),
              ),
            },
            // Back through the delay, so a persistent failure never hot-loops.
            onError: { target: "aiThinking" },
          },
          on: { PLAYER_ACTION: { target: "routing", actions: "applyPlayerAction" } },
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

/**
 * The machine with search seats (Strigoi, Dracula) thinking through `offload`
 * — how the server gives each session its worker pool without module-global
 * state.
 */
export function withHungerAiOffload(offload: AiOffload): typeof theHungerMachine {
  return theHungerMachine.provide({ actors: aiActors(offload) });
}

// ---------------------------------------------------------------------------
// Spec
// ---------------------------------------------------------------------------

function legalActionsFor(
  snapshot: SnapshotFrom<typeof theHungerMachine>,
  player: number,
): Action[] {
  const gs = snapshot.context.gameState;
  if (!gs) return [];
  const legal = getLegalActions(gs, player);
  const undo = snapshot.context.undo;
  if (undo && undo.player === player && getActivePlayer(gs) === player && undo.states.length > 0) {
    legal.push({ type: "undo" });
  }
  return legal;
}

const toStrategy = strategyGuard("The Hunger", ALL_STRATEGIES);

export const theHungerSpec: GameMachineSpec<
  typeof theHungerMachine,
  HungerPlayerView,
  Action,
  HungerResult,
  HungerConfig
> = {
  machine: theHungerMachine,
  manifest: theHungerManifest,

  buildStart: ({ seats, config, seed }) => ({
    type: "START",
    playerCount: seats.length,
    strategies: typedSeatStrategies(seats, toStrategy),
    options: { mode: config.mode, beginnerSafeMountains: config.beginnerSafeMountains },
    seed,
  }),

  getPlayerView(snapshot, player) {
    const gs = snapshot.context.gameState;
    if (!gs) throw new Error("The Hunger has not started");
    return buildPlayerView(gs, player);
  },

  getLegalActions(snapshot, player) {
    return legalActionsFor(snapshot, player);
  },

  validateAction: playerActionValidator({
    legalActions: legalActionsFor,
    toEvent: (action, player) => ({ type: "PLAYER_ACTION", action, player }) as const,
  }),

  getActivePlayer(snapshot) {
    const gs = snapshot.context.gameState;
    if (!gs) return -1;
    return getActivePlayer(gs);
  },

  getResult(snapshot) {
    const gs = snapshot.context.gameState;
    if (!gs || gs.phase !== "game-over") return null;
    return gs.result;
  },

  isGameOver(snapshot) {
    return snapshot.matches("gameOver");
  },

  getOutcome(snapshot) {
    const gs = snapshot.context.gameState;
    return gs?.phase === "game-over" && gs.result ? hungerOutcome(gs.result) : null;
  },

  getReplayLog(snapshot) {
    const gs = snapshot.context.gameState;
    if (!gs || gs.phase !== "game-over" || !gs.result) return null;
    const { scores, winner, winners, placements, breakdown } = gs.result;
    return {
      // 2: `moves` — every applied action, so the game rebuilds exactly.
      formatVersion: 2,
      scores,
      winner,
      winners,
      placements,
      breakdown,
      playerCount: gs.players.length,
      seed: gs.seed,
      options: gs.options,
      strategies: gs.players.map((p) => p.aiStrategy ?? null),
      log: gs.log,
      moves: snapshot.context.moves,
    };
  },
};

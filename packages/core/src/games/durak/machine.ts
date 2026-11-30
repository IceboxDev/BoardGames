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
import { reactionMs } from "./reaction";
import type { DurakReplay, ReplayMove } from "./replay";
import { canonicalAction, checkAction, getActivePlayer, getActors, getLegalActions } from "./rules";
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
  /** Every move applied, in order, with who made it (the replay record). */
  moves: ReplayMove[];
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

/**
 * The AI that moves next and when: every AI with a move draws a human-ish
 * reaction time (seeded, so a game replays the same), and the quickest goes.
 * A person may move first — then everyone thinks again from the new table.
 */
export function nextAiMove(context: DurakContext): { seat: number; delay: number } | null {
  const gs = context.gameState;
  if (!gs || gs.phase === "game-over") return null;
  let best: { seat: number; delay: number } | null = null;
  for (const seat of getActors(gs)) {
    if (gs.players[seat].type !== "ai") continue;
    const rng = createRng(decisionSeed(context.seed ^ 0x2545f491, context.moves.length * 8 + seat));
    const delay = reactionMs(gs, seat, rng);
    if (!best || delay < best.delay) best = { seat, delay };
  }
  return best;
}

/** The AI's move — never an illegal one (that would stall the table). */
function computeAiAction(gs: GameState, seat: number, seed: number, moves: number): Action {
  const strategy = getStrategy(gs.players[seat].aiStrategy ?? "heuristic-v1");
  const pick = strategy.pickAction(gs, seat, createRng(decisionSeed(seed, moves)));
  if (checkAction(gs, seat, pick) === null) return pick;
  const legal = getLegalActions(gs, seat);
  return legal.find((a) => a.type === "pass") ?? legal[0] ?? pick;
}

/** Applies `seat`'s action; an illegal one changes nothing. */
function applied(context: DurakContext, seat: number, action: Action) {
  return safeApply("durak", () => ({
    gameState: applyActionPure(context.gameState, action, seat),
    moves: [...context.moves, { seat, action }],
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
    /** The quickest AI's reaction time (0 in tests that provide it). */
    aiDelay: ({ context }) => nextAiMove(context)?.delay ?? 0,
    /** A finished bout stays readable on the table before the AI opens the next. */
    settleDelay: 1000,
  },

  actors: {
    computeAiMove: fromPromise(
      async ({
        input,
      }: {
        input: { state: GameState; seat: number; seed: number; moves: number };
      }) => ({
        seat: input.seat,
        action: computeAiAction(input.state, input.seat, input.seed, input.moves),
      }),
    ),
  },

  guards: {
    isGameOver: ({ context }) => context.gameState.phase === "game-over",
    boutJustEnded: ({ context }) => context.gameState.turnCount > context.seenBouts,
    aiCanMove: ({ context }) => nextAiMove(context) !== null,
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
      return applied(context, event.player, event.action);
    }),

    applyAiAction: assign(({ context, event }) => {
      const { seat, action } = (event as unknown as { output: { seat: number; action: Action } })
        .output;
      return applied(context, seat, action);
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
            { target: "live" },
          ],
        },

        // People move whenever they like; the quickest AI moves once its reaction time is up.
        live: {
          after: { aiDelay: { guard: "aiCanMove", target: "aiComputing" } },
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
              seat: nextAiMove(context)?.seat ?? -1,
              seed: context.seed,
              moves: context.moves.length,
            }),
            onDone: { target: "routing", actions: "applyAiAction" },
            // Back off before retrying — straight to `routing` would re-invoke
            // a failing AI in a tight loop.
            onError: { target: "aiBackoff" },
          },
          on: {
            PLAYER_ACTION: { target: "routing", actions: "applyPlayerAction" },
          },
        },

        aiBackoff: {
          after: { settleDelay: "routing" },
          on: {
            PLAYER_ACTION: { target: "routing", actions: "applyPlayerAction" },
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

// ---------------------------------------------------------------------------
// Legal actions & validation
// ---------------------------------------------------------------------------

type Snapshot = SnapshotFrom<typeof durakMachine>;

function legalActionsFor(snapshot: Snapshot, player: number): Action[] {
  const gs = snapshot.context.gameState;
  // Context holds a placeholder until START, so a pre-game snapshot has no state.
  if (!gs || gs.phase === "game-over") return [];
  return getLegalActions(gs, player);
}

const WireActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("attack"),
    cardIds: z.array(z.number().int().min(0).max(35)).min(1).max(36),
  }),
  z.object({
    type: z.literal("defend"),
    attackIndex: z.number().int().min(0).max(35),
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
        formatVersion: 3,
        seed,
        config: gs.config,
        strategies,
        moves,
        durak: gs.durak,
      };
      return replay;
    },
  };

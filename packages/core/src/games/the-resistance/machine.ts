import {
  assign,
  enqueueActions,
  fromCallback,
  fromPromise,
  type SnapshotFrom,
  setup,
} from "xstate";
import {
  acceptAction,
  playerActionValidator,
  rejectAction,
  safeApply,
} from "../../machines/action-validation";
import { strategyGuard, typedSeatStrategies } from "../../machines/seats";
import type { GameMachineSpec } from "../../machines/types";
import {
  type AiMemory,
  aiCostOf,
  aiRecordOf,
  applyAnswers,
  type BrainOptions,
  countLine,
  decisionsFor,
  EMPTY_MEMORY,
  floorDecision,
  floorSpeaker,
  type Owed,
  pendingBots,
  remember,
  stepKey,
} from "./ai/brain";
import { seatNamesOf } from "./ai/names";
import { type Thought, think } from "./ai/think";
import {
  type Answer,
  DEFAULT_TUNING,
  type Decision,
  type ResistanceAiAgent,
  type ResistanceTuning,
} from "./ai/types";
import {
  applyAction,
  canSay,
  createInitialState,
  getActivePlayer,
  getLegalActions,
  MAX_LINE,
} from "./game-engine";
import { type ResistanceConfig, resistanceManifest } from "./manifest";
import { resistanceOutcome } from "./outcome";
import { buildPlayerView } from "./player-view";
import { type ResistanceReplayLog, VariantsSchema } from "./record";
import { setupProblems } from "./setup";
import {
  AI_STRATEGY_LABELS,
  type AIStrategyId,
  type GameState,
  type ResistanceAction,
  type ResistanceFloor,
  type ResistancePlayerView,
  type ResistanceResult,
} from "./types";

// ---------------------------------------------------------------------------
// Context & events
// ---------------------------------------------------------------------------

export interface ResistanceContext {
  gameState: GameState;
  seed: number;
  liveSolver: boolean;
  language: "en" | "de";
  /** An agent is bound (`withResistanceAgent`): AI tiers think, else every bot is the Analyst. */
  aiOn: boolean;
  /** The game's AI budget is spent: the bots finish as stand-ins. */
  aiCapped: boolean;
  /** What the AI operatives answered, their notebooks, the floor. */
  memory: AiMemory;
  /** The step the bots are deciding on (`stepKey`), while they think. */
  thinkingOn: string | null;
  /** A bench arm's settings; the default in live games. */
  tuning: ResistanceTuning;
}

export type ResistanceEvent =
  | {
      type: "START";
      strategies: (AIStrategyId | null)[];
      config: ResistanceConfig;
      seed: number;
      names?: string[];
      tuning?: ResistanceTuning;
    }
  | { type: "PLAYER_ACTION"; action: ResistanceAction; player: number }
  /** A person asks to hear the next AI operative (the floor). */
  | { type: "HEAR_NEXT"; player: number }
  | { type: "FLOOR_THOUGHT"; thought: Thought }
  | { type: "RESET" };

/** What the `decide` actor gets: the decisions the bots owe and the answers already settled. */
export interface DecideInput {
  readonly owed: Owed;
}

/** What it returns: every answer, with the model's thoughts to remember. */
export interface DecideOutput {
  readonly answers: { seat: number; key: string; answer: Answer }[];
  readonly thoughts: Thought[];
}

const BEAT_MS = 900;

function brainOptions(context: ResistanceContext): BrainOptions {
  return {
    aiOn: context.aiOn && !context.aiCapped,
    language: context.language,
    seed: context.seed,
    tuning: context.tuning,
  };
}

/** The default `decide`: no agent, so the stand-in's answers, after a short beat. */
const standInDecide = fromPromise<DecideOutput, DecideInput>(
  ({ input }) =>
    new Promise((resolve) => {
      setTimeout(() => resolve({ answers: input.owed.immediate, thoughts: [] }), BEAT_MS);
    }),
);

/** The default floor: no agent, nothing to say. */
const silentFloor = fromCallback<ResistanceEvent, Decision>(() => () => {});

// ---------------------------------------------------------------------------
// Machine
// ---------------------------------------------------------------------------

const PLACEHOLDER = null as unknown as GameState;

export const resistanceMachine = setup({
  types: {} as {
    context: ResistanceContext;
    events: ResistanceEvent;
  },

  actors: { decide: standInDecide, floor: silentFloor },

  guards: {
    isGameOver: ({ context }) => context.gameState.phase === "game-over",
    hasPendingBots: ({ context }) => pendingBots(context.gameState).length > 0,
    /** The table moved on while the bots were thinking (a person's move ended the step). */
    stepMoved: ({ context }) =>
      context.thinkingOn !== null && stepKey(context.gameState) !== context.thinkingOn,
    canHear: ({ context, event }) =>
      event.type === "HEAR_NEXT" &&
      context.aiOn &&
      !context.aiCapped &&
      context.memory.floorWriting === null &&
      context.gameState.strategies[event.player] == null &&
      floorSpeaker(context.gameState, context.seed, context.tuning) !== null,
  },

  actions: {
    initGame: assign(({ event }) => {
      if (event.type !== "START") return {};
      return safeApply("the-resistance", () => ({
        gameState: createInitialState({
          playerCount: event.strategies.length,
          strategies: event.strategies,
          variants: {
            targeting: event.config.targeting,
            blindSpies: event.config.blindSpies,
            plotCards: event.config.plotCards,
            modules: event.config.modules,
          },
          seed: event.seed,
          ...(event.names ? { names: event.names } : {}),
        }),
        seed: event.seed,
        liveSolver: event.config.liveSolver,
        language: event.config.language,
        memory: EMPTY_MEMORY,
        aiCapped: false,
        thinkingOn: null,
        tuning: event.tuning ?? DEFAULT_TUNING,
      }));
    }),

    applyPlayerAction: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION") return {};
      return safeApply("the-resistance", () => ({
        gameState: applyAction(context.gameState, event.player, event.action),
      }));
    }),

    markThinking: assign(({ context }) => ({ thinkingOn: stepKey(context.gameState) })),
    clearThinking: assign({ thinkingOn: null }),

    /** Play what the bots decided and keep their thoughts. */
    applyDecided: assign(({ context, event }) => {
      const out = (event as unknown as { output?: DecideOutput }).output;
      if (!out) return {};
      const now = Date.now();
      let memory = context.memory;
      for (const t of out.thoughts) memory = remember(memory, t, now);
      // Floor lines in a table of bots count towards the discussion's lines
      // (the step as it was asked: nothing has been applied yet).
      const key = stepKey(context.gameState);
      for (const a of out.answers) {
        if (a.answer.kind === "line") memory = countLine(memory, key);
      }
      // A line that passes still counts, so a quiet table moves on.
      if (out.answers.length === 0) memory = countLine(memory, key);
      return {
        memory,
        thinkingOn: null,
        ...safeApply("the-resistance", () => ({
          gameState: applyAnswers(context.gameState, out.answers),
        })),
      };
    }),

    checkBudget: () => {},
    /** No agent bound: AI tiers play as the stand-in. `withResistanceAgent` turns it on. */
    bindAgent: () => {},

    startFloor: enqueueActions(({ context, enqueue }) => {
      const speaker = floorSpeaker(context.gameState, context.seed, context.tuning);
      if (speaker === null) return;
      const d = floorDecision(context.gameState, context.memory, speaker, brainOptions(context));
      enqueue.assign({ memory: { ...context.memory, floorWriting: d.key } });
      enqueue.spawnChild("floor", { id: "floor", input: d });
    }),

    floorSpoke: enqueueActions(({ context, event, enqueue }) => {
      if (event.type !== "FLOOR_THOUGHT") return;
      const t = event.thought;
      enqueue.stopChild("floor");
      const memory = { ...remember(context.memory, t, Date.now()), floorWriting: null };
      const gameState =
        t.answer.kind === "line" && t.answer.text
          ? (safeApply("the-resistance", () => ({
              gameState: applyAnswers(context.gameState, [
                { seat: t.seat, key: t.key, answer: t.answer },
              ]),
            })).gameState ?? context.gameState)
          : context.gameState;
      enqueue.assign({ memory, gameState });
    }),
  },
}).createMachine({
  id: "resistance",
  initial: "idle",
  context: {
    gameState: PLACEHOLDER,
    seed: 0,
    liveSolver: true,
    language: "en",
    aiOn: false,
    aiCapped: false,
    memory: EMPTY_MEMORY,
    thinkingOn: null,
    tuning: DEFAULT_TUNING,
  },

  states: {
    idle: {
      on: {
        START: { target: "active", actions: ["initGame", "bindAgent"] },
      },
    },

    active: {
      initial: "routing",

      states: {
        routing: {
          always: [
            { guard: "isGameOver", target: "#resistance.gameOver" },
            { guard: "hasPendingBots", target: "botsThinking" },
            { target: "awaitingPlayers" },
          ],
        },

        awaitingPlayers: {
          on: {
            PLAYER_ACTION: { target: "routing", actions: "applyPlayerAction" },
          },
        },

        // The bots decide (the agent, or the stand-in after a beat). People may
        // still move on a simultaneous step; if that ends the step, the bots'
        // answers are dropped (their calls aborted) and the table re-routes.
        botsThinking: {
          entry: "markThinking",
          exit: "clearThinking",
          invoke: {
            src: "decide",
            input: ({ context }) => ({
              owed: decisionsFor(context.gameState, context.memory, brainOptions(context)),
            }),
            onDone: { target: "routing", actions: ["applyDecided", "checkBudget"] },
            onError: { target: "routing" },
          },
          always: { guard: "stepMoved", target: "routing" },
          on: {
            PLAYER_ACTION: { actions: "applyPlayerAction" },
          },
        },
      },

      on: {
        START: { target: "active", actions: ["initGame", "bindAgent"] },
        RESET: { target: "idle" },
        HEAR_NEXT: { guard: "canHear", actions: "startFloor" },
        FLOOR_THOUGHT: { actions: ["floorSpoke", "checkBudget"] },
      },
    },

    gameOver: {
      on: {
        START: { target: "active", actions: ["initGame", "bindAgent"] },
        RESET: { target: "idle" },
      },
    },
  },
});

export interface ResistanceAgentOptions {
  /**
   * The most one game's model calls may cost (USD) before its bots finish as
   * stand-ins — a runaway guard, not the usual limit.
   */
  readonly budgetUsd?: number;
}

/** The machine with LLM operatives: every AI-tier seat's decisions go to `agent`. */
export function withResistanceAgent(
  agent: ResistanceAiAgent,
  opts: ResistanceAgentOptions = {},
): typeof resistanceMachine {
  const budget = opts.budgetUsd;
  return resistanceMachine.provide({
    actions: {
      bindAgent: assign({ aiOn: true }),
      checkBudget: assign(({ context }) => {
        if (budget === undefined || context.aiCapped) return {};
        const usd = aiCostOf(context.memory).usd;
        if (usd < budget) return {};
        console.warn(
          `[the-resistance] game ${context.seed}: AI budget reached (${usd.toFixed(2)} of ${budget} USD); the bots play on as stand-ins`,
        );
        return { aiCapped: true };
      }),
    },
    actors: {
      decide: fromPromise<DecideOutput, DecideInput>(async ({ input, signal }) => {
        const beat = new Promise((r) => setTimeout(r, BEAT_MS));
        const thoughts = await Promise.all(
          input.owed.decisions.map((d) => think(agent, d, { signal })),
        );
        await beat;
        return {
          answers: [
            ...input.owed.immediate,
            ...thoughts.map((t) => ({ seat: t.seat, key: t.key, answer: t.answer })),
          ],
          thoughts,
        };
      }),
      floor: fromCallback<ResistanceEvent, Decision>(({ input, sendBack }) => {
        const controller = new AbortController();
        void think(agent, input, { signal: controller.signal }).then((thought) => {
          if (!controller.signal.aborted) sendBack({ type: "FLOOR_THOUGHT", thought });
        });
        return () => controller.abort();
      }),
    },
  });
}

// ---------------------------------------------------------------------------
// Spec
// ---------------------------------------------------------------------------

type ResistanceSnapshot = SnapshotFrom<typeof resistanceMachine>;

function legalActionsFor(snapshot: ResistanceSnapshot, player: number): ResistanceAction[] {
  const gs = snapshot.context.gameState;
  // Context holds a placeholder until START.
  if (!gs) return [];
  if (gs.strategies[player] != null) return [];
  return getLegalActions(gs, player);
}

const toStrategy = strategyGuard("The Resistance", AI_STRATEGY_LABELS);

const strictValidator = playerActionValidator({
  legalActions: legalActionsFor,
  toEvent: (action: ResistanceAction, player: number) =>
    ({ type: "PLAYER_ACTION", action, player }) as const,
});

/** The floor as a seat sees it: who'd speak next, whether a line is being written. */
export function floorOf(context: ResistanceContext): ResistanceFloor {
  const gs = context.gameState;
  const on = context.aiOn && !context.aiCapped && Boolean(gs) && gs.phase !== "game-over";
  const speaker = on ? floorSpeaker(gs, context.seed, context.tuning) : null;
  const writing = context.memory.floorWriting;
  return {
    speaker,
    writing: writing !== null ? Number(writing.split(":")[2]) : null,
    available: on && speaker !== null && writing === null,
  };
}

function isHearNext(raw: unknown): boolean {
  if (typeof raw !== "object" || raw === null) return false;
  const action = (raw as { action?: unknown }).action;
  return (
    typeof action === "object" &&
    action !== null &&
    (action as { type?: unknown }).type === "hear-next"
  );
}

/** `say` is free text, so it can't be matched against an enumerated list. */
function sayText(raw: unknown): string | null {
  if (typeof raw !== "object" || raw === null) return null;
  const action = (raw as { action?: unknown }).action;
  if (typeof action !== "object" || action === null) return null;
  const { type, text } = action as { type?: unknown; text?: unknown };
  if (type !== "say") return null;
  return typeof text === "string" ? text : "";
}

export const resistanceSpec: GameMachineSpec<
  typeof resistanceMachine,
  ResistancePlayerView | null,
  ResistanceAction,
  ResistanceResult,
  ResistanceConfig
> = {
  machine: resistanceMachine,
  manifest: resistanceManifest,

  buildStart: ({ seats, config, seed }) => {
    // An impossible line-up is refused at the start, with the reason.
    const problems = setupProblems(seats.length, VariantsSchema.parse(config));
    if (problems.length > 0) throw new Error(problems[0]);
    return {
      type: "START",
      strategies: typedSeatStrategies(seats, toStrategy),
      config,
      seed,
      names: seatNamesOf(seats, seed),
    };
  },

  getPlayerView(snapshot, player) {
    const { gameState: gs, liveSolver } = snapshot.context;
    if (!gs) return null;
    const view = buildPlayerView(gs, player, liveSolver);
    const minds = snapshot.context.memory.minds;
    const notebooks =
      gs.phase === "game-over" && Object.keys(minds).length > 0
        ? Object.fromEntries(Object.entries(minds).map(([seat, m]) => [seat, m.notes]))
        : undefined;
    return { ...view, floor: floorOf(snapshot.context), ...(notebooks ? { notebooks } : {}) };
  },

  getLegalActions(snapshot, player) {
    return legalActionsFor(snapshot, player);
  },

  validateAction(snapshot, player, raw) {
    if (isHearNext(raw)) {
      const floor = floorOf(snapshot.context);
      if (!floor.available || snapshot.context.gameState?.strategies[player] != null) {
        return rejectAction("nobody can speak now");
      }
      return acceptAction({ type: "HEAR_NEXT", player } as const);
    }
    const text = sayText(raw);
    if (text !== null) {
      const gs = snapshot.context.gameState;
      if (!gs || gs.strategies[player] != null || !canSay(gs, player)) {
        return rejectAction("you can't talk right now");
      }
      const line = text.trim().slice(0, MAX_LINE);
      if (!line) return rejectAction("say something");
      return acceptAction({
        type: "PLAYER_ACTION",
        action: { type: "say", text: line },
        player,
      } as const);
    }
    return strictValidator(snapshot, player, raw);
  },

  // Talk any time; the Deep Agent's Blame during the discussion.
  acceptsOffTurn(snapshot, player, raw) {
    if (sayText(raw) !== null || isHearNext(raw)) return true;
    const gs = snapshot.context.gameState;
    return gs ? getLegalActions(gs, player).length > 0 : false;
  },

  getActivePlayer(snapshot) {
    const gs = snapshot.context.gameState;
    return gs ? getActivePlayer(gs) : -1;
  },

  getResult(snapshot) {
    const gs = snapshot.context.gameState;
    const record = gs?.record;
    if (gs?.phase !== "game-over" || !record?.winner || !record.winReason) return null;
    return {
      winner: record.winner,
      winReason: record.winReason,
      roles: record.roles,
      characters: record.characters,
      finalRoles: record.finalRoles ?? record.roles,
      rogueWinner: record.rogueWinner ?? null,
    };
  },

  isGameOver(snapshot) {
    return snapshot.matches("gameOver");
  },

  getOutcome(snapshot) {
    const gs = snapshot.context.gameState;
    if (gs?.phase !== "game-over" || !gs.record.winner) return null;
    return resistanceOutcome(
      gs.record.finalRoles ?? gs.record.roles,
      gs.record.winner,
      gs.record.rogueWinner ?? null,
    );
  },

  getReplayLog(snapshot): ResistanceReplayLog | null {
    const { gameState: gs, seed, memory, aiOn } = snapshot.context;
    if (gs?.phase !== "game-over") return null;
    const ai = aiRecordOf(memory);
    const cost = aiCostOf(memory);
    return {
      formatVersion: 2,
      seed,
      ...structuredClone(gs.record),
      ...(aiOn && ai.decisions.length > 0 ? { ai, aiCost: cost } : {}),
    };
  },
};

export { pendingBots };

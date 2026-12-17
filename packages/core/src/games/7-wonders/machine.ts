import { assign, fromPromise, type SnapshotFrom, setup } from "xstate";
import { randomSeed } from "../../lib/rng";
import { playerActionValidator, safeApply } from "../../machines/action-validation";
import { rankedByKeys } from "../../machines/outcome";
import { strategyGuard, typedSeatStrategies } from "../../machines/seats";
import type { GameMachineSpec } from "../../machines/types";
import {
  chooseAiAction,
  SEVEN_WONDERS_STRATEGY_IDS,
  type SevenWondersAgent,
  type SevenWondersStrategyId,
} from "./ai/agent";
import { countShields, scienceProfile } from "./board";
import { ownProductionSets } from "./expansions/payment";
import {
  type ExpansionBoardView,
  type ExpansionMeView,
  type ExpansionTableView,
  expansionBoardView,
  expansionMeView,
  expansionTableView,
} from "./expansions/view";
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  applySideChoice,
  createInitialState,
} from "./game-engine";
import { type SevenWondersConfig, sevenWondersManifest } from "./manifest";
import { ownProductionChoices } from "./payment";
import { getActivePlayer, getLegalActions } from "./rules";
import type { ScoreBreakdown } from "./scoring";
import { determineWinner, scoreFinal } from "./scoring";
import type {
  Age,
  AnyWonderId,
  CardId,
  EdificeSlot,
  GamePhase,
  GameState,
  LogEntry,
  PendingAction,
  ResourceType,
  RevealedPlay,
  ScienceSymbol,
  Selection,
  SevenWondersAction,
  SideMode,
} from "./types";

// ---------------------------------------------------------------------------
// Context & events
// ---------------------------------------------------------------------------

export interface SevenWondersContext {
  gameState: GameState;
  /** Per seat: the AI strategy, or `null` for a person. */
  strategies: (SevenWondersStrategyId | null)[];
  /** Seats with `null` strategy — kept alongside for the guards. */
  humanPlayers: number[];
  /** AI selections computed in parallel with human input — applied when all humans have selected. */
  pendingAiSelections: (Selection | null)[] | null;
  /** AI side picks, applied (still hidden) as soon as they are computed. */
  pendingAiSides?: ("A" | "B" | null)[] | null;
  /**
   * Every choice applied, in order, AI and human alike — side picks,
   * selections and pending actions — so the replay log rebuilds the game
   * exactly. Reveals are not listed: one follows whenever every seat has selected.
   */
  moves: SevenWondersMove[];
  /** How the boards' sides were set at the start (the replay log needs it). */
  sideMode: SideMode;
}

/** One applied choice by `seat`: a side, a selection or a pending action. */
export interface SevenWondersMove {
  seat: number;
  action: SevenWondersAction;
}

export type SevenWondersEvent =
  | {
      type: "START";
      /** Per seat: an AI strategy, or `null` for a person. Its length is the player count. */
      strategies: (SevenWondersStrategyId | null)[];
      seed?: number;
      sideMode?: SideMode;
      edifice?: boolean;
      /** The Leaders / Cities / Armada expansions (absent = off). */
      leaders?: boolean;
      cities?: boolean;
      armada?: boolean;
    }
  | { type: "PLAYER_ACTION"; playerIndex: number; action: SevenWondersAction }
  | { type: "RESET" };

// ---------------------------------------------------------------------------
// Player view (hidden info stripped; `me: null` is the spectator shape)
// ---------------------------------------------------------------------------

export interface SevenWondersPlayerBoardView {
  index: number;
  /** A base Wonder; with Leaders / Cities / Armada also an expansion board. */
  wonderId: AnyWonderId;
  side: "A" | "B";
  stagesBuilt: number;
  coins: number;
  shields: number;
  militaryTokens: number[];
  tableau: CardId[];
  scienceCounts: Record<ScienceSymbol, number>;
  scienceWildcards: number;
  handCount: number;
  hasSelected: boolean;
  /** Points if the game ended now — every input is public. */
  score: ScoreBreakdown;
  /** Own production, one entry per unit; several resources = choose one. */
  production: ResourceType[][];
  /** Leaders / Cities / Armada only (`expansions/view.ts`). */
  expansion?: ExpansionBoardView;
}

export interface SevenWondersPlayerBoardEdifice {
  victoryTokens: number[];
  debtTokens: number[];
  /** Ages this player holds a participation pawn for. */
  participation: Age[];
}

export interface SevenWondersPlayerView {
  phase: GamePhase;
  age: Age;
  turn: number;
  playerCount: number;
  /** null = spectator (used by the BGA bridge); hands stay hidden. */
  me: {
    index: number;
    hand: CardId[];
    hasSelected: boolean;
    /** Leaders / Cities / Armada only: this seat's hidden expansion holdings. */
    expansion?: ExpansionMeView;
  } | null;
  players: SevenWondersPlayerBoardView[];
  discardCount: number;
  /** Only present for the Halikarnassos player while their pick is pending. */
  discardCards?: CardId[];
  pending: PendingAction | null;
  /** Edifice projects, one per Age. Absent in a base game. */
  edifices?: EdificeSlot[];
  /** Per-player Edifice holdings (tokens/pawns), aligned with `players`. */
  playerEdifice?: SevenWondersPlayerBoardEdifice[];
  lastRevealed: RevealedPlay[];
  actionLog: LogEntry[];
  /** Leaders / Cities / Armada only: the flags, the current step, Boardings, Island decks. */
  expansion?: ExpansionTableView;
}

export interface SevenWondersResult {
  breakdowns: ScoreBreakdown[];
  totals: number[];
  winner: number;
}

// ---------------------------------------------------------------------------
// AI helpers
// ---------------------------------------------------------------------------

/**
 * Compute selections for every unselected AI seat WITHOUT mutating state.
 * Safe to run in parallel with human input: the draft is simultaneous, so an
 * AI's legal actions depend only on the shared start-of-turn state — and the
 * seats decide concurrently (the search agent runs out of process).
 */
async function computeAiSelections(
  gs: GameState,
  strategies: readonly (SevenWondersStrategyId | null)[],
  agent: SevenWondersAgent | null,
): Promise<(Selection | null)[]> {
  return Promise.all(
    strategies.map((strategy, i) =>
      strategy !== null &&
      gs.selections[i] === null &&
      (gs.step !== undefined || gs.hands[i].length > 0)
        ? chooseAiAction(gs, i, strategy, agent, undefined, strategies)
        : Promise.resolve(null),
    ),
  );
}

/**
 * Every AI seat's wonder side, picked before any card is seen and without
 * mutating state (picks are simultaneous and hidden): Architect by its side
 * table, Strategist by the search agent (falling back to the table), Random
 * keeps the dealt side. A failed pick is `null` and keeps the dealt side.
 */
async function computeAiSides(
  gs: GameState,
  strategies: readonly (SevenWondersStrategyId | null)[],
  agent: SevenWondersAgent | null,
): Promise<("A" | "B" | null)[]> {
  return Promise.all(
    strategies.map(async (strategy, i) => {
      if (strategy === null || gs.sideChoices?.[i] !== null) return null;
      const action = await chooseAiAction(gs, i, strategy, agent, undefined, strategies);
      return action?.type === "choose-side" ? action.side : null;
    }),
  );
}

interface AiSelectionsInput {
  gameState: GameState;
  strategies: (SevenWondersStrategyId | null)[];
}

interface PendingActionInput {
  gameState: GameState;
  playerIndex: number;
  strategy: SevenWondersStrategyId;
  strategies: (SevenWondersStrategyId | null)[];
}

/**
 * The machine's AI actors, bound to a search agent (or none). Run on the
 * server; each first yields a macrotask so the session manager can flush
 * state to clients before any work.
 */
function aiActors(agent: SevenWondersAgent | null) {
  return {
    computeAiSelections: fromPromise(async ({ input }: { input: AiSelectionsInput }) => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      return { selections: await computeAiSelections(input.gameState, input.strategies, agent) };
    }),
    computeAiSides: fromPromise(async ({ input }: { input: AiSelectionsInput }) => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      return { sides: await computeAiSides(input.gameState, input.strategies, agent) };
    }),
    computePendingAction: fromPromise(async ({ input }: { input: PendingActionInput }) => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      return {
        action: await chooseAiAction(
          input.gameState,
          input.playerIndex,
          input.strategy,
          agent,
          undefined,
          input.strategies,
        ),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Machine
// ---------------------------------------------------------------------------

const PLACEHOLDER = null as unknown as GameState;

export const sevenWondersMachine = setup({
  types: {} as {
    context: SevenWondersContext;
    events: SevenWondersEvent;
  },

  delays: {
    revealDelay: 1400,
  },

  // No search agent by default: `search` seats play randomly until the server
  // binds one with `withSevenWondersAgent`.
  actors: aiActors(null),

  guards: {
    isGameOver: ({ context }) => context.gameState.phase === "game-over",
    isChoosingSides: ({ context }) => context.gameState.phase === "choosing-sides",
    isRevealing: ({ context }) => context.gameState.phase === "revealing",
    isPending: ({ context }) => context.gameState.phase === "pending",
    pendingIsAi: ({ context }) => {
      const pending = context.gameState.pendingQueue[0];
      return pending !== undefined && !context.humanPlayers.includes(pending.playerIndex);
    },
    isPendingPlayer: ({ context, event }) => {
      if (event.type !== "PLAYER_ACTION") return false;
      return context.gameState.pendingQueue[0]?.playerIndex === event.playerIndex;
    },
    noAiPlayers: ({ context }) => {
      return context.humanPlayers.length >= context.gameState.playerCount;
    },
    allHumansSided: ({ context }) => {
      const choices = context.gameState.sideChoices;
      return !choices || context.humanPlayers.every((p) => choices[p] !== null);
    },
    lastHumanSided: ({ context, event }) => {
      if (event.type !== "PLAYER_ACTION") return false;
      const choices = context.gameState.sideChoices;
      if (!choices) return false;
      const open = context.humanPlayers.filter((p) => choices[p] === null);
      return open.length === 1 && open[0] === event.playerIndex;
    },
    allHumansAlreadySelected: ({ context }) => {
      const gs = context.gameState;
      return context.humanPlayers.every((p) => gs.selections[p] !== null);
    },
    lastHumanSelected: ({ context, event }) => {
      if (event.type !== "PLAYER_ACTION") return false;
      const gs = context.gameState;
      const humansNotSelected = context.humanPlayers.filter((p) => gs.selections[p] === null);
      return humansNotSelected.length === 1 && humansNotSelected[0] === event.playerIndex;
    },
  },

  actions: {
    initGame: assign(({ event }) => {
      if (event.type !== "START") return {};
      return safeApply("7-wonders", () => {
        const sideMode = event.sideMode ?? "random";
        const gs = createInitialState({
          playerCount: event.strategies.length,
          seed: event.seed ?? randomSeed(),
          sideMode,
          edifice: event.edifice,
          ...(event.leaders && { leaders: true }),
          ...(event.cities && { cities: true }),
          ...(event.armada && { armada: true }),
        });
        const moves: SevenWondersMove[] = [];
        // With sideMode "choose", every seat picks in the choosingSides state:
        // people on their screens, AI seats by their own judgement (computeAiSides).
        const humanPlayers = event.strategies.flatMap((s, i) => (s === null ? [i] : []));
        return {
          gameState: gs,
          strategies: event.strategies,
          humanPlayers,
          pendingAiSelections: null,
          pendingAiSides: null,
          moves,
          sideMode,
        };
      });
    }),

    applyPlayerSelection: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION") return {};
      return safeApply("7-wonders", () => ({
        gameState: applySelection(context.gameState, event.playerIndex, event.action),
        moves: [...context.moves, { seat: event.playerIndex, action: event.action }],
      }));
    }),

    applyCachedAiSelections: assign(({ context }) => {
      const cached = context.pendingAiSelections;
      if (!cached) return { pendingAiSelections: null };
      return safeApply("7-wonders", () => {
        let state = context.gameState;
        const moves = [...context.moves];
        for (let i = 0; i < state.playerCount; i++) {
          const sel = cached[i];
          if (sel !== null && state.selections[i] === null) {
            state = applySelection(state, i, sel);
            moves.push({ seat: i, action: sel });
          }
        }
        return { gameState: state, pendingAiSelections: null, moves };
      });
    }),

    applySideChoice: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION") return {};
      return safeApply("7-wonders", () => ({
        gameState: applySideChoice(context.gameState, event.playerIndex, event.action),
        moves: [...context.moves, { seat: event.playerIndex, action: event.action }],
      }));
    }),

    applyCachedAiSides: assign(({ context }) => {
      const cached = context.pendingAiSides ?? [];
      return safeApply("7-wonders", () => {
        let state = context.gameState;
        const moves = [...context.moves];
        for (const [i, strategy] of context.strategies.entries()) {
          if (strategy === null || state.phase !== "choosing-sides") continue;
          if (state.sideChoices?.[i] !== null) continue;
          const action = {
            type: "choose-side",
            side: cached[i] ?? state.players[i].side,
          } as const;
          state = applySideChoice(state, i, action);
          moves.push({ seat: i, action });
        }
        return { gameState: state, moves, pendingAiSides: null };
      });
    }),

    applyReveal: assign(({ context }) => {
      return safeApply("7-wonders", () => ({ gameState: applyReveal(context.gameState) }));
    }),

    applyHumanPending: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION") return {};
      return safeApply("7-wonders", () => ({
        gameState: applyPendingAction(context.gameState, event.playerIndex, event.action),
        moves: [...context.moves, { seat: event.playerIndex, action: event.action }],
      }));
    }),
  },
}).createMachine({
  id: "sevenWonders",
  initial: "idle",
  context: {
    gameState: PLACEHOLDER,
    strategies: [],
    humanPlayers: [0],
    pendingAiSelections: null,
    moves: [],
    sideMode: "random",
  },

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
            { guard: "isGameOver", target: "#sevenWonders.gameOver" },
            { guard: "isChoosingSides", target: "choosingSides" },
            { guard: "isPending", target: "pendingAction" },
            { guard: "isRevealing", target: "revealing" },
            { target: "selecting" },
          ],
        },

        selecting: {
          // Parallel: the AI decides while humans think — the draft is
          // simultaneous, so AI legality can't be affected by human picks.
          type: "parallel",
          onDone: {
            target: "routing",
            actions: "applyCachedAiSelections",
          },
          states: {
            aiCompute: {
              initial: "check",
              states: {
                check: {
                  always: [{ guard: "noAiPlayers", target: "done" }, { target: "deciding" }],
                },
                deciding: {
                  invoke: {
                    id: "computeAiSelections",
                    src: "computeAiSelections",
                    input: ({ context }) => ({
                      gameState: context.gameState,
                      strategies: context.strategies,
                    }),
                    onDone: {
                      target: "done",
                      actions: assign(({ event }) => ({
                        pendingAiSelections: event.output.selections,
                      })),
                    },
                    onError: { target: "done" },
                  },
                },
                done: { type: "final" },
              },
            },
            humanInput: {
              initial: "waiting",
              states: {
                waiting: {
                  always: [{ guard: "allHumansAlreadySelected", target: "done" }],
                  on: {
                    PLAYER_ACTION: [
                      {
                        guard: "lastHumanSelected",
                        target: "done",
                        actions: "applyPlayerSelection",
                      },
                      { actions: "applyPlayerSelection" },
                    ],
                  },
                },
                done: { type: "final" },
              },
            },
          },
        },

        choosingSides: {
          // Parallel, as the draft: AI seats pick while people choose. Every
          // pick stays hidden until the last seat's (applySideChoice).
          type: "parallel",
          onDone: { target: "routing", actions: "applyCachedAiSides" },
          states: {
            aiSides: {
              initial: "check",
              states: {
                check: {
                  always: [{ guard: "noAiPlayers", target: "done" }, { target: "deciding" }],
                },
                deciding: {
                  invoke: {
                    id: "computeAiSides",
                    src: "computeAiSides",
                    input: ({ context }) => ({
                      gameState: context.gameState,
                      strategies: context.strategies,
                    }),
                    onDone: {
                      target: "done",
                      actions: [
                        assign(({ event }) => ({ pendingAiSides: event.output.sides })),
                        "applyCachedAiSides",
                      ],
                    },
                    onError: { target: "done" },
                  },
                },
                done: { type: "final" },
              },
            },
            humanSides: {
              initial: "waiting",
              states: {
                waiting: {
                  always: [{ guard: "allHumansSided", target: "done" }],
                  on: {
                    PLAYER_ACTION: [
                      { guard: "lastHumanSided", target: "done", actions: "applySideChoice" },
                      { actions: "applySideChoice" },
                    ],
                  },
                },
                done: { type: "final" },
              },
            },
          },
        },

        revealing: {
          after: {
            revealDelay: { target: "routing", actions: "applyReveal" },
          },
        },

        pendingAction: {
          initial: "check",
          states: {
            check: {
              always: [{ guard: "pendingIsAi", target: "aiActing" }, { target: "waiting" }],
            },
            aiActing: {
              invoke: {
                id: "computePendingAction",
                src: "computePendingAction",
                input: ({ context }) => {
                  const playerIndex = context.gameState.pendingQueue[0]?.playerIndex ?? 0;
                  return {
                    gameState: context.gameState,
                    playerIndex,
                    strategy: context.strategies[playerIndex] ?? "random",
                    strategies: context.strategies,
                  };
                },
                onDone: {
                  target: "#sevenWonders.active.routing",
                  actions: assign(({ context, event }) => {
                    const pending = context.gameState.pendingQueue[0];
                    const action = event.output.action;
                    if (!pending || !action) return {};
                    return safeApply("7-wonders", () => ({
                      gameState: applyPendingAction(context.gameState, pending.playerIndex, action),
                      moves: [...context.moves, { seat: pending.playerIndex, action }],
                    }));
                  }),
                },
                // A failed pick is retried after the reveal beat, not in a tight loop.
                onError: { target: "retry" },
              },
            },
            retry: {
              after: { revealDelay: "#sevenWonders.active.routing" },
            },
            waiting: {
              on: {
                PLAYER_ACTION: {
                  guard: "isPendingPlayer",
                  target: "#sevenWonders.active.routing",
                  actions: "applyHumanPending",
                },
              },
            },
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
// Projection functions
// ---------------------------------------------------------------------------

/** `player: -1` (or any unseated index) produces the spectator view. */
export function buildPlayerView(ctx: SevenWondersContext, player: number): SevenWondersPlayerView {
  return buildPlayerViewOf(ctx.gameState, player);
}

/** `buildPlayerView` from the game state alone (replays rebuild states, not machine contexts). */
export function buildPlayerViewOf(gs: GameState, player: number): SevenWondersPlayerView {
  const seated = player >= 0 && player < gs.playerCount;
  const pending = gs.pendingQueue[0] ?? null;
  const showDiscard =
    seated &&
    (pending?.kind === "halikarnassos" || pending?.kind === "discard-build") &&
    pending.playerIndex === player;
  const flags = gs.expansions;
  const scores = scoreFinal(gs);
  // While sides are chosen, "selected" means "has chosen", and hands stay
  // face down — at the table they are dealt after the boards are set.
  const choosing = gs.phase === "choosing-sides";
  const picked = (i: number) =>
    choosing ? (gs.sideChoices?.[i] ?? null) !== null : gs.selections[i] !== null;
  return {
    phase: gs.phase,
    age: gs.age,
    turn: gs.turn,
    playerCount: gs.playerCount,
    me: seated
      ? {
          index: player,
          // Age I's hand is face down until the Leaders draft ends, as at the table.
          hand: choosing || gs.step === "draft" ? [] : gs.hands[player],
          hasSelected: picked(player),
          ...(flags && { expansion: expansionMeView(gs, player) }),
        }
      : null,
    players: gs.players.map((p, i) => {
      const science = scienceProfile(p);
      if (flags) {
        const { shields, scienceCounts, scienceWildcards, ...expansion } = expansionBoardView(
          gs,
          i,
        );
        return {
          index: i,
          wonderId: p.wonderId,
          side: choosing ? "A" : p.side,
          stagesBuilt: p.stagesBuilt,
          coins: p.coins,
          shields,
          militaryTokens: p.militaryTokens,
          tableau: p.tableau,
          scienceCounts,
          scienceWildcards,
          handCount: gs.hands[i].length,
          hasSelected: picked(i),
          score: scores[i],
          production: ownProductionSets(p),
          expansion,
        };
      }
      return {
        index: i,
        wonderId: p.wonderId,
        // While sides are chosen every board shows Day: no pick shows before all are in.
        side: choosing ? "A" : p.side,
        stagesBuilt: p.stagesBuilt,
        coins: p.coins,
        shields: countShields(p),
        militaryTokens: p.militaryTokens,
        tableau: p.tableau,
        scienceCounts: science.counts,
        scienceWildcards: science.wildcards,
        handCount: gs.hands[i].length,
        hasSelected: picked(i),
        score: scores[i],
        production: ownProductionChoices(gs, i),
      };
    }),
    discardCount: gs.discard.length,
    ...(showDiscard ? { discardCards: gs.discard } : {}),
    pending,
    ...(gs.edifices
      ? {
          edifices: gs.edifices,
          playerEdifice: gs.players.map((p, i) => ({
            victoryTokens: p.victoryTokens,
            debtTokens: p.debtTokens,
            participation: (gs.edifices ?? [])
              .filter((slot) => slot.participants.includes(i))
              .map((slot) => slot.age),
          })),
        }
      : {}),
    lastRevealed: gs.lastRevealed,
    actionLog: gs.actionLog,
    ...(flags && { expansion: expansionTableView(gs, flags) }),
  };
}

// ---------------------------------------------------------------------------
// Action validation
// ---------------------------------------------------------------------------

type SevenWondersSnapshot = SnapshotFrom<typeof sevenWondersMachine>;

function legalActionsFor(snapshot: SevenWondersSnapshot, player: number): SevenWondersAction[] {
  const gs = snapshot.context.gameState;
  if (!gs) return [];
  return getLegalActions(gs, player);
}

/**
 * The engine leaves `participate` off an ordinary wonder build while the UI
 * always sends the flag; `participate: false` means the same move.
 */
function withExplicitParticipate(actions: SevenWondersAction[]): SevenWondersAction[] {
  const out: SevenWondersAction[] = [];
  for (const action of actions) {
    out.push(action);
    if (action.type === "build-wonder" && action.participate === undefined) {
      out.push({ ...action, participate: false });
    }
    if (
      action.type === "play-seventh" &&
      action.action.type === "build-wonder" &&
      action.action.participate === undefined
    ) {
      out.push({ ...action, action: { ...action.action, participate: false } });
    }
  }
  return out;
}

const validateSevenWondersAction = playerActionValidator<
  typeof sevenWondersMachine,
  SevenWondersAction,
  SevenWondersEvent
>({
  legalActions: (snapshot, player) => withExplicitParticipate(legalActionsFor(snapshot, player)),
  toEvent: (action, player) => ({ type: "PLAYER_ACTION", playerIndex: player, action }),
});

// ---------------------------------------------------------------------------
// Spec export
// ---------------------------------------------------------------------------

/**
 * The machine with `search` seats bound to `agent` — how the server gives
 * each session the C++ search without any module-global state.
 */
export function withSevenWondersAgent(agent: SevenWondersAgent): typeof sevenWondersMachine {
  return sevenWondersMachine.provide({ actors: aiActors(agent) });
}

const toStrategy = strategyGuard("7 Wonders", SEVEN_WONDERS_STRATEGY_IDS);

export const sevenWondersSpec: GameMachineSpec<
  typeof sevenWondersMachine,
  SevenWondersPlayerView,
  SevenWondersAction,
  SevenWondersResult,
  SevenWondersConfig
> = {
  machine: sevenWondersMachine,
  manifest: sevenWondersManifest,

  buildStart: ({ seats, config, seed }) => ({
    type: "START",
    strategies: typedSeatStrategies(seats, toStrategy),
    seed,
    sideMode: config.sideMode,
    edifice: config.edifice,
    ...(config.leaders && { leaders: true }),
    ...(config.cities && { cities: true }),
    ...(config.armada && { armada: true }),
  }),

  getPlayerView(snapshot, player) {
    return buildPlayerView(snapshot.context, player);
  },

  getLegalActions(snapshot, player) {
    return legalActionsFor(snapshot, player);
  },

  validateAction(snapshot, player, raw) {
    return validateSevenWondersAction(snapshot, player, raw);
  },

  getActivePlayer(snapshot) {
    return getActivePlayer(snapshot.context.gameState);
  },

  getResult(snapshot) {
    const gs = snapshot.context.gameState;
    if (gs.phase !== "game-over") return null;
    const breakdowns = scoreFinal(gs);
    return {
      breakdowns,
      totals: breakdowns.map((b) => b.total),
      winner: determineWinner(gs, breakdowns),
    };
  },

  isGameOver(snapshot) {
    return snapshot.matches("gameOver");
  },

  // Most points wins; a tie goes to the most coins, and seats level on both share.
  getOutcome(snapshot) {
    const gs = snapshot.context.gameState;
    if (gs?.phase !== "game-over") return null;
    const totals = scoreFinal(gs).map((b) => b.total);
    return rankedByKeys(totals.map((total, i) => [total, gs.players[i]?.coins ?? 0]));
  },

  getReplayLog(snapshot) {
    const gs = snapshot.context.gameState;
    if (gs?.phase !== "game-over") return null;
    return {
      // 2: the 2020 second edition's cards and boards (1 was the 2010 edition).
      // 3: the start config and every applied choice (`moves`), for exact replays.
      // 4: + the Leaders / Cities / Armada flags.
      formatVersion: 4,
      seed: gs.seed,
      strategies: snapshot.context.strategies,
      actionLog: gs.actionLog,
      playerCount: gs.playerCount,
      sideMode: snapshot.context.sideMode,
      edifice: gs.edifices !== undefined,
      leaders: gs.expansions?.leaders ?? false,
      cities: gs.expansions?.cities ?? false,
      armada: gs.expansions?.armada ?? false,
      moves: snapshot.context.moves,
    };
  },
};

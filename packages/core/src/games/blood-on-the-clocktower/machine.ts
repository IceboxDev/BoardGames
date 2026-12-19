// The online Blood on the Clocktower machine and its `GameMachineSpec`.
//
// The machine is thin: every move is `applyOnline` (online/apply.ts), a pure
// reducer the validator also dry-runs, so a move the machine would refuse is
// rejected with its reason before it is sent. The only thing the machine adds
// is time — the vote's clock hand and the stand-in bots' next beat
// (online/bots.ts), one delayed transition re-armed whenever anything
// happens (the chess flag's pattern).
//
// AI bots (`withBotcAgent`) think asynchronously: whenever the planner finds
// a decision an AI seat needs, the machine spawns a `think` actor for it; its
// answer comes back as BOT_THOUGHT and the planner carries on. Without an
// agent every bot is the stand-in, exactly as before.
//
// The phone companion (the solo "Companion" card) doesn't use any of this.

import { assign, enqueueActions, fromCallback, type SnapshotFrom, setup } from "xstate";
import {
  type ActionValidation,
  acceptAction,
  parseActionSync,
  rejectAction,
} from "../../machines/action-validation.ts";
import type { GameOutcome } from "../../machines/outcome.ts";
import type { StartSeat } from "../../machines/seats.ts";
import type { GameMachineSpec } from "../../machines/types.ts";
import { isEvilPlayer } from "./companion.ts";
import { type BotcConfig, botcManifest, STORYTELLER_SEAT } from "./manifest.ts";
import { type OnlineAction, OnlineActionSchema } from "./online/actions.ts";
import {
  type AiMemory,
  aiCostOf,
  aiRecordOf,
  brainFor,
  callFloor,
  dropThinking,
  EMPTY_MEMORY,
  remember,
  startThinking,
} from "./online/ai/brain.ts";
import { floorBasis } from "./online/ai/floor.ts";
import { type Thought, think } from "./online/ai/think.ts";
import type { BotcAiAgent, Decision } from "./online/ai/types.ts";
import { applyOnline, setConnected, tickVote } from "./online/apply.ts";
import { BOT_NAMES, type FloorState, floorState, nextBotPlan, runBotPlan } from "./online/bots.ts";
import { createOnlineGame } from "./online/create.ts";
import type { BotcOnline, BotcReplayLog } from "./online/state.ts";
import { type BotcView, type FloorView, viewFor } from "./online/view.ts";

/** The longest the machine sleeps between looks at the clock. */
const MAX_TIMER_MS = 60_000;

export type BotcMachineEvent =
  | {
      type: "START";
      names: string[];
      config: BotcConfig;
      seed: number;
      bots: number[];
      /** Room seat → the bot's strategy (an AI tier plays it; anything else is the stand-in). */
      tiers?: Record<string, string>;
    }
  | { type: "BOT_THOUGHT"; thought: Thought }
  | { type: "PLAYER_ACTION"; player: number; action: OnlineAction }
  | { type: "SEAT_CONNECTION"; seat: number; connected: boolean };

export interface BotcContext {
  game: BotcOnline | null;
  /** Room seats the stand-in bots play. */
  bots: number[];
  /** Bots whose last plan was refused — left out until the game moves on (log length). */
  stuck: { at: number; seats: number[] };
  /** Room seat → strategy, for the bots. */
  tiers: Record<string, string>;
  /** An agent is bound (`withBotcAgent`): AI tiers think, else every bot is the stand-in. */
  aiOn: boolean;
  /** What the AI bots have answered, are thinking about, and their notebooks. */
  memory: AiMemory;
  /** The game's AI bill reached its cap (`withBotcAgent` `budgetUsd`): every bot is the stand-in now. */
  aiCapped: boolean;
}

/** The AI bots' floor now (who speaks next, their line), or null — no AI, or no talk now. */
function floorOf(context: BotcContext): FloorState | null {
  if (!context.aiOn || context.aiCapped || !context.game) return null;
  return floorState(
    context.game,
    context.bots,
    brainFor(context.memory, context.tiers, context.game),
  );
}

/** What the views show of the floor: only with a person in the circle, who asks for each line. */
function floorView(context: BotcContext): FloorView | null {
  const floor = floorOf(context);
  if (!floor?.watched) return null;
  return {
    speaker: floor.speaker,
    status: floor.stored ? "ready" : "writing",
    called: floor.called,
  };
}

/** The planner's brain for this context: `undefined` (all stand-ins) without an agent. */
function brainOf(context: BotcContext, needs?: Decision[]) {
  return context.aiOn && !context.aiCapped && context.game
    ? brainFor(context.memory, context.tiers, context.game, needs)
    : undefined;
}

function skipped(context: BotcContext): Set<number> {
  const game = context.game;
  return new Set(game && context.stuck.at === game.log.length ? context.stuck.seats : []);
}

/** When the next timed thing happens — the clock hand or a bot — or `null` for nothing. */
function nextTimerAt(context: BotcContext): number | null {
  const game = context.game;
  if (!game) return null;
  const vote = game.day.vote;
  const tick = vote?.status === "running" ? (vote.nextTickAt ?? null) : null;
  const bot = nextBotPlan(game, context.bots, skipped(context), brainOf(context))?.at ?? null;
  if (tick === null) return bot;
  return bot === null ? tick : Math.min(tick, bot);
}

function msUntilTimer(context: BotcContext): number {
  const at = nextTimerAt(context);
  if (at === null) return MAX_TIMER_MS;
  return Math.max(0, Math.min(MAX_TIMER_MS, at - Date.now()));
}

/** The default `think`: no agent, so the stand-in answers at once (never spawned while `aiOn` is off). */
const standInThink = fromCallback<BotcMachineEvent, Decision>(({ input, sendBack }) => {
  const thought: Thought = {
    key: input.key,
    seat: input.seat,
    answer: input.fallback,
    mind: null,
    standIn: true,
    reason: "error",
    ms: 0,
  };
  sendBack({ type: "BOT_THOUGHT", thought });
});

export const botcMachine = setup({
  types: {} as { context: BotcContext; events: BotcMachineEvent },

  actors: { think: standInThink },

  delays: {
    timer: ({ context }) => msUntilTimer(context),
  },

  guards: {
    isOver: ({ context }) => context.game?.stage === "over",
    timed: ({ context }) => nextTimerAt(context) !== null,
    /** Overridden to true by `withBotcAgent`. */
    agentBound: () => false,
  },

  actions: {
    init: enqueueActions(({ event, check, enqueue }) => {
      if (event.type !== "START") return;
      enqueue.assign({
        game: createOnlineGame(event),
        bots: [...event.bots],
        tiers: { ...(event.tiers ?? {}) },
        aiOn: check("agentBound"),
        memory: EMPTY_MEMORY,
        aiCapped: false,
      });
    }),
    /** Put every decision an AI bot now needs to the agent, one `think` actor each. */
    askAgent: enqueueActions(({ context, enqueue }) => {
      if (!context.aiOn || !context.game || context.game.stage === "over") return;
      const needs: Decision[] = [];
      nextBotPlan(context.game, context.bots, skipped(context), brainOf(context, needs));
      // Something was said, or the floor closed: the line being written for the
      // old square is dead. Stopping its actor aborts the model call.
      const current = floorOf(context)?.key ?? null;
      const stale = Object.keys(context.memory.thinking).filter(
        (k) => k.startsWith("floor:") && k !== current,
      );
      if (needs.length === 0 && stale.length === 0) return;
      for (const k of stale) enqueue.stopChild(`think:${k}`);
      for (const d of needs) enqueue.spawnChild("think", { id: `think:${d.key}`, input: d });
      enqueue.assign({
        memory: startThinking(dropThinking(context.memory, stale), needs, Date.now()),
      });
    }),
    /** The game is decided: every model call still out is aborted (nobody needs it, and it bills). */
    stopThinking: enqueueActions(({ context, enqueue }) => {
      const keys = Object.keys(context.memory.thinking);
      if (keys.length === 0) return;
      for (const k of keys) enqueue.stopChild(`think:${k}`);
      enqueue.assign({ memory: dropThinking(context.memory, keys) });
    }),
    /** "Hear Ada": the line on the floor is said as soon as it is written. */
    callFloor: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION" || event.action.kind !== "hear-next") return {};
      if (!context.game) return {};
      return { memory: callFloor(context.memory, floorBasis(context.game)) };
    }),
    keepThought: enqueueActions(({ context, event, enqueue }) => {
      if (event.type !== "BOT_THOUGHT") return;
      enqueue.stopChild(`think:${event.thought.key}`);
      enqueue.assign({ memory: remember(context.memory, event.thought, Date.now()) });
    }),
    /** Caps the game's AI bill — nothing to do unless `withBotcAgent` sets a budget. */
    checkBudget: assign(() => ({})),
    apply: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION" || !context.game) return {};
      const result = applyOnline(context.game, event.player, event.action, Date.now());
      if (!result.ok) {
        console.warn(`[blood-on-the-clocktower] refused: ${result.reason}`);
        return {};
      }
      return { game: result.game };
    }),
    /** The clock hand moves on, then a bot whose beat has come plays it. */
    tick: assign(({ context }) => {
      if (!context.game) return {};
      const now = Date.now();
      const game = tickVote(context.game, now);
      const plan = nextBotPlan(
        game,
        context.bots,
        skipped({ ...context, game }),
        brainOf({ ...context, game }),
      );
      if (!plan || plan.at > now) return game === context.game ? {} : { game };
      const ran = runBotPlan(game, plan, now);
      if (ran.refused) {
        console.warn(`[blood-on-the-clocktower] bot ${plan.seat} refused: ${ran.refused}`);
        const seats = context.stuck.at === game.log.length ? context.stuck.seats : [];
        return { game: ran.game, stuck: { at: game.log.length, seats: [...seats, plan.seat] } };
      }
      return { game: ran.game };
    }),
    trackConnection: assign(({ context, event }) => {
      if (event.type !== "SEAT_CONNECTION" || !context.game) return {};
      return { game: setConnected(context.game, event.seat, event.connected) };
    }),
  },
}).createMachine({
  id: "botc",
  initial: "idle",
  context: {
    game: null,
    bots: [],
    stuck: { at: -1, seats: [] },
    tiers: {},
    aiOn: false,
    memory: EMPTY_MEMORY,
    aiCapped: false,
  },
  states: {
    idle: {
      on: { START: { target: "active", actions: "init" } },
    },
    active: {
      initial: "routing",
      states: {
        routing: {
          entry: "askAgent",
          always: [
            { guard: "isOver", target: "#botc.over" },
            { guard: "timed", target: "timed" },
            { target: "waiting" },
          ],
        },
        waiting: {},
        timed: {
          after: { timer: { target: "routing", actions: "tick" } },
        },
      },
      on: {
        PLAYER_ACTION: { target: ".routing", actions: ["apply", "callFloor"] },
        SEAT_CONNECTION: { target: ".routing", actions: "trackConnection" },
        BOT_THOUGHT: { target: ".routing", actions: ["keepThought", "checkBudget"] },
      },
    },
    // The game is decided; the town may still talk and read its whispers.
    over: {
      entry: "stopThinking",
      on: {
        PLAYER_ACTION: { actions: "apply" },
        SEAT_CONNECTION: { actions: "trackConnection" },
        BOT_THOUGHT: { actions: ["keepThought", "checkBudget"] },
      },
    },
  },
});

export interface BotcAgentOptions {
  /**
   * The most one game's model calls may cost, USD. Past it the game carries
   * on with every bot as the stand-in — a runaway guard (a 21-seat town, a
   * slow model retrying), not the usual limit.
   */
  readonly budgetUsd?: number;
}

/** The machine with AI bots: every AI-tier seat's decisions go to `agent`. */
export function withBotcAgent(agent: BotcAiAgent, opts: BotcAgentOptions = {}): typeof botcMachine {
  const budget = opts.budgetUsd;
  return botcMachine.provide({
    guards: { agentBound: () => true },
    actions: {
      checkBudget: assign(({ context }) => {
        if (budget === undefined || context.aiCapped) return {};
        const usd = aiCostOf(context.memory).usd;
        if (usd < budget) return {};
        console.warn(
          `[blood-on-the-clocktower] game ${context.game?.seed}: AI budget reached (${usd.toFixed(2)} of ${budget} USD); the bots play on as stand-ins`,
        );
        return { aiCapped: true };
      }),
    },
    actors: {
      think: fromCallback<BotcMachineEvent, Decision>(({ input, sendBack }) => {
        // Stopping the actor (its answer is in, the game ended, the session
        // closed) aborts the model call, so nothing runs or bills unread.
        const controller = new AbortController();
        void think(agent, input, { signal: controller.signal }).then((thought) => {
          if (!controller.signal.aborted) sendBack({ type: "BOT_THOUGHT", thought });
        });
        return () => controller.abort();
      }),
    },
  });
}

export type BotcSnapshot = SnapshotFrom<typeof botcMachine>;

/** A small menu of moves, so a test (and a hurried Storyteller) can always end a game. */
function legalActionsFor(snapshot: BotcSnapshot, player: number): OnlineAction[] {
  const game = snapshot.context.game;
  if (!game || game.stage === "over") return [];
  if (player === STORYTELLER_SEAT) {
    const rev = game.rev;
    switch (game.stage) {
      case "setup":
        return game.setup?.bag ? [{ kind: "deal", rev }] : [];
      case "reveal":
        return game.shown.some(Boolean)
          ? [{ kind: "begin-night", rev }]
          : [{ kind: "reveal-characters", rev }];
      case "play":
        return [
          { kind: "end-game", rev, winner: "good", reason: "The Storyteller ended the game" },
          { kind: "end-game", rev, winner: "evil", reason: "The Storyteller ended the game" },
        ];
    }
  }
  const shown = game.shown[player];
  return shown && !shown.acknowledged ? [{ kind: "ack-character" }] : [];
}

function validateBotcAction(
  snapshot: BotcSnapshot,
  player: number,
  raw: unknown,
): ActionValidation<BotcMachineEvent> {
  const game = snapshot.context.game;
  if (!game) return rejectAction("the game hasn't started");
  if (
    typeof raw !== "object" ||
    raw === null ||
    (raw as { type?: unknown }).type !== "PLAYER_ACTION"
  ) {
    return rejectAction("expected a PLAYER_ACTION");
  }
  const parsed = parseActionSync(OnlineActionSchema, (raw as { action?: unknown }).action);
  if (!parsed.ok) return rejectAction(parsed.reason);
  // Dry-run: the machine applies exactly this, so its refusal is the answer.
  const result = applyOnline(game, player, parsed.value, Date.now());
  if (!result.ok) return rejectAction(result.reason);
  return acceptAction({ type: "PLAYER_ACTION", player, action: parsed.value });
}

/**
 * Everyone's name at the table. A person keeps theirs (the server fills a solo
 * player's from their account, so the bots talk to them by name); a person
 * without one is "You" at a solo table. A bot takes its seat's town name
 * (`BOT_NAMES`) — unless a person already has it, then a spare one, so the
 * town never has two Adas.
 */
export function seatNamesOf(seats: readonly StartSeat[]): string[] {
  const solo = seats.some((s) => s.kind === "ai");
  const people = seats.map((s, i) =>
    s.kind === "ai"
      ? null
      : s.name
        ? s.name
        : i === STORYTELLER_SEAT
          ? solo
            ? "You (Storyteller)"
            : "Storyteller"
          : solo
            ? "You"
            : `Player ${i}`,
  );
  const taken = new Set(people.flatMap((n) => (n ? [n.toLowerCase()] : [])));
  const usual = (i: number) => {
    const name = BOT_NAMES[i];
    return name && !taken.has(name.toLowerCase()) ? name : null;
  };
  const spare = BOT_NAMES.slice(1).filter(
    (n) =>
      !taken.has(n.toLowerCase()) && !seats.some((s, i) => s.kind === "ai" && BOT_NAMES[i] === n),
  );
  return seats.map((_, i) => people[i] ?? usual(i) ?? spare.shift() ?? `Bot ${i}`);
}

/** Good is team 0, evil team 1 — by each player's alignment when it ended; the Storyteller moderates. */
function outcomeOf(game: BotcOnline): GameOutcome | null {
  const phase = game.companion?.phase;
  if (!game.companion || phase?.kind !== "ended") return null;
  const teamOf = game.names.map((_, seat) => {
    const p = game.companion?.players.find((x) => x.roomSeat === seat);
    return p && isEvilPlayer(p) ? 1 : 0;
  });
  return {
    kind: "teams",
    teamOf,
    winningTeam: phase.winner === "good" ? 0 : 1,
    moderatorSeats: [STORYTELLER_SEAT],
  };
}

export interface BotcResult {
  readonly winner: "good" | "evil";
  readonly reason: string;
}

export const botcSpec: GameMachineSpec<
  typeof botcMachine,
  BotcView,
  OnlineAction,
  BotcResult,
  BotcConfig
> = {
  machine: botcMachine,
  manifest: botcManifest,

  buildStart: ({ seats, config, seed }) => {
    return {
      type: "START",
      names: seatNamesOf(seats),
      config,
      seed,
      bots: seats.flatMap((s, i) => (s.kind === "ai" ? [i] : [])),
      tiers: Object.fromEntries(
        seats.flatMap((s, i) => (s.kind === "ai" ? [[String(i), s.strategy]] : [])),
      ),
    };
  },

  getPlayerView(snapshot, player) {
    const game = snapshot.context.game;
    if (!game) throw new Error("botcSpec.getPlayerView called before the game started");
    const view = viewFor(game, player);
    const floor = floorView(snapshot.context);
    return floor ? { ...view, floor } : view;
  },

  getLegalActions: legalActionsFor,

  validateAction: validateBotcAction,

  // Anyone may talk at any time; who may do what is `applyOnline`'s call.
  getActivePlayer(snapshot) {
    return snapshot.context.game ? -1 : 0;
  },

  getResult(snapshot) {
    const phase = snapshot.context.game?.companion?.phase;
    return phase?.kind === "ended" ? { winner: phase.winner, reason: phase.reason } : null;
  },

  isGameOver(snapshot) {
    return snapshot.matches("over");
  },

  getOutcome(snapshot) {
    const game = snapshot.context.game;
    return game ? outcomeOf(game) : null;
  },

  getReplayLog(snapshot): BotcReplayLog | null {
    const game = snapshot.context.game;
    if (!game || game.stage !== "over") return null;
    return {
      formatVersion: 1,
      seed: game.seed,
      config: game.config,
      names: [...game.names],
      actions: game.log,
      final: { ...game, log: [] },
      ...(snapshot.context.aiOn
        ? {
            aiCost: {
              ...aiCostOf(snapshot.context.memory),
              ...(snapshot.context.aiCapped ? { capped: true } : {}),
            },
            ai: aiRecordOf(snapshot.context.memory),
          }
        : {}),
    };
  },
};

// What the AI operatives remember between steps, and which decisions the
// table owes them now. Pure: the machine (`machine.ts`) asks `decisionsFor`
// on every step the bots owe, puts the model decisions to the agent (`think`)
// and applies what comes back with `applyAnswers`.

import { createRng } from "../../../lib/rng";
import { decideAction } from "../ai-strategies";
import {
  actorsOf,
  applyAction,
  currentStep,
  getLegalActions,
  leaderNow,
  sameAction,
} from "../game-engine";
import { buildPlayerView } from "../player-view";
import type { GameState, ResistanceAction } from "../types";
import { askFor, topicOf } from "./asks";
import { buildBrief } from "./brief";
import { nextSpeaker } from "./floor";
import { type Temperament, temperamentsOf } from "./temperament";
import type { Thought } from "./think";
import {
  type Answer,
  type BotMind,
  DEFAULT_TUNING,
  type Decision,
  EMPTY_MIND,
  isResistanceTier,
  type ResistanceAiRecord,
  type ResistanceTuning,
  type StoredAnswer,
} from "./types";

export interface AiMemory {
  /** Every answer, by decision key. */
  readonly answers: Readonly<Record<string, StoredAnswer>>;
  /** Each AI seat's notebook (seat as a string). */
  readonly minds: Readonly<Record<string, BotMind>>;
  /** Floor lines said in each discussion (by step key), for tables without people. */
  readonly discussLines: Readonly<Record<string, number>>;
  /** The floor line being written (its decision key), or null. */
  readonly floorWriting: string | null;
}

export const EMPTY_MEMORY: AiMemory = {
  answers: {},
  minds: {},
  discussLines: {},
  floorWriting: null,
};

/** How long each kind of decision may take before the stand-in plays. */
export const DEADLINE_MS = { propose: 45_000, choose: 30_000, floor: 30_000 } as const;

export interface BrainOptions {
  /** An agent is bound and the game's budget isn't spent. */
  readonly aiOn: boolean;
  readonly language: "en" | "de";
  readonly seed: number;
  readonly tuning?: ResistanceTuning;
}

/** One step's identity: decisions keyed by it never collide across steps. */
export function stepKey(gs: GameState): string {
  const round = gs.record.rounds.at(-1);
  return [
    gs.record.rounds.length,
    round?.proposals.length ?? 0,
    round?.events?.length ?? 0,
    round?.result ? 1 : 0,
    JSON.stringify(currentStep(gs)),
  ].join(".");
}

/** Seats played by an LLM tier. */
export function aiSeats(gs: GameState): number[] {
  return gs.strategies.flatMap((s, seat) => (isResistanceTier(s) ? [seat] : []));
}

/** Seats played by people. */
export function peopleSeats(gs: GameState): number[] {
  return gs.strategies.flatMap((s, seat) => (s == null ? [seat] : []));
}

/** Bots that owe a decision on the current step. */
export function pendingBots(gs: GameState): number[] {
  if (gs.phase === "game-over") return [];
  return actorsOf(gs).filter((seat) => gs.strategies[seat] != null);
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function standInAction(gs: GameState, seat: number, key: string): ResistanceAction {
  const scratch = structuredClone(gs);
  const strategy = gs.strategies[seat] ?? "analyst";
  return decideAction(
    strategy,
    buildPlayerView(scratch, seat),
    getLegalActions(scratch, seat).filter((a) => a.type !== "blame"),
    createRng(hash(key)),
  );
}

export interface Owed {
  /** Decisions for the agent. */
  readonly decisions: Decision[];
  /** Answers settled without a model call (the stand-in, a forced move, a ready). */
  readonly immediate: { seat: number; key: string; answer: Answer }[];
}

/** The seat's temperament (from the seed and the seat, never the deal), unless the arm has none. */
function temperOf(gs: GameState, seat: number, opts: BrainOptions): Temperament | undefined {
  if ((opts.tuning ?? DEFAULT_TUNING).temper === "off") return undefined;
  return temperamentsOf(gs.record.playerCount, opts.seed)[seat];
}

/** A floor decision for `seat`: one line for the table, or a pass. */
export function floorDecision(
  gs: GameState,
  memory: AiMemory,
  seat: number,
  opts: BrainOptions,
): Decision {
  const view = buildPlayerView(structuredClone(gs), seat);
  const tuning = opts.tuning ?? DEFAULT_TUNING;
  const strategy = gs.strategies[seat];
  const tier = isResistanceTier(strategy) ? strategy : "res-operative";
  return {
    game: opts.seed,
    key: `floor:${gs.record.talk?.length ?? 0}:${seat}`,
    seat,
    request: {
      tier,
      brief: buildBrief(view, opts.language, tuning, temperOf(gs, seat, opts)),
      ask: { kind: "floor", topic: topicOf(view) },
      mind: memory.minds[String(seat)] ?? EMPTY_MIND,
      tuning,
    },
    fallback: { kind: "line", text: null },
    deadlineMs: DEADLINE_MS.floor,
  };
}

/** Who would speak next if a person asked to hear one (null: nobody may). */
export function floorSpeaker(
  gs: GameState,
  seed: number,
  tuning: ResistanceTuning = DEFAULT_TUNING,
): number | null {
  const bots = aiSeats(gs);
  if (bots.length === 0 || gs.phase === "game-over") return null;
  return nextSpeaker(gs.record, bots, peopleSeats(gs), leaderNow(gs), seed, tuning.temper === "on");
}

/** What the bots owe on this step. */
export function decisionsFor(gs: GameState, memory: AiMemory, opts: BrainOptions): Owed {
  const step = currentStep(gs);
  const pending = pendingBots(gs);
  const simultaneous = step.kind === "discuss" || step.kind === "vote" || step.kind === "play";
  const seats = simultaneous ? pending : pending.slice(0, 1);
  const base = stepKey(gs);
  const tuning = opts.tuning ?? DEFAULT_TUNING;
  const decisions: Decision[] = [];
  const immediate: Owed["immediate"] = [];

  // A table of bots talks before it moves on: a few floor lines per discussion.
  if (step.kind === "discuss" && opts.aiOn && peopleSeats(gs).length === 0) {
    const said = memory.discussLines[base] ?? 0;
    const wanted = step.topic === "team" ? tuning.teamTalk : tuning.missionTalk;
    const speaker = said < wanted ? floorSpeaker(gs, opts.seed, tuning) : null;
    if (speaker !== null)
      return { decisions: [floorDecision(gs, memory, speaker, opts)], immediate };
  }

  for (const seat of seats) {
    const key = `${base}:${seat}`;
    const legal = getLegalActions(gs, seat);
    const strategy = gs.strategies[seat];
    const fallback: Answer = { kind: "action", action: standInAction(gs, seat, key) };
    // Talk is the floor's; a discussion asks the model only when there's a real move (Blame).
    const real = step.kind === "discuss" ? legal.some((a) => a.type === "blame") : legal.length > 1;
    if (!opts.aiOn || !isResistanceTier(strategy) || !real) {
      immediate.push({ seat, key, answer: fallback });
      continue;
    }
    const view = buildPlayerView(structuredClone(gs), seat);
    const ask = askFor(view, legal);
    decisions.push({
      game: opts.seed,
      key,
      seat,
      request: {
        tier: strategy,
        brief: buildBrief(view, opts.language, tuning, temperOf(gs, seat, opts)),
        ask,
        mind: memory.minds[String(seat)] ?? EMPTY_MIND,
        tuning,
      },
      fallback,
      deadlineMs: ask.kind === "propose" ? DEADLINE_MS.propose : DEADLINE_MS.choose,
    });
  }
  return { decisions, immediate };
}

/** Keep a thought: its answer, its cost, the notebook it rewrote. */
export function remember(memory: AiMemory, thought: Thought, at: number): AiMemory {
  return {
    ...memory,
    answers: {
      ...memory.answers,
      [thought.key]: {
        seat: thought.seat,
        answer: thought.answer,
        at,
        standIn: thought.standIn,
        ...(thought.reason !== undefined ? { reason: thought.reason } : {}),
        ...(thought.costUsd !== undefined ? { costUsd: thought.costUsd } : {}),
        ...(thought.callId !== undefined ? { callId: thought.callId } : {}),
        ms: thought.ms,
      },
    },
    minds: thought.mind ? { ...memory.minds, [String(thought.seat)]: thought.mind } : memory.minds,
  };
}

/** Say a line for `seat` (dropped quietly if the table can't hear it now). */
function say(gs: GameState, seat: number, text: string | null | undefined): GameState {
  if (!text) return gs;
  try {
    return applyAction(gs, seat, { type: "say", text });
  } catch {
    return gs;
  }
}

/**
 * Play the bots' answers on the table as it stands now: the move — or, if the
 * table moved on and the move is no longer legal, the stand-in's move for a
 * seat that still owes one — then its line (a leader's pitch follows the team
 * it argues for).
 */
export function applyAnswers(
  gs: GameState,
  answers: readonly { seat: number; key: string; answer: Answer }[],
): GameState {
  let state = gs;
  for (const { seat, key, answer } of answers) {
    if (answer.kind === "line") {
      state = say(state, seat, answer.text);
      continue;
    }
    if (pendingBots(state).includes(seat)) {
      const legal = getLegalActions(state, seat);
      const action = legal.some((a) => sameAction(a, answer.action))
        ? answer.action
        : standInAction(state, seat, `${key}:late`);
      state = applyAction(state, seat, action);
    }
    state = say(state, seat, answer.say);
  }
  return state;
}

/** Count a floor line said in a discussion without people. */
export function countLine(memory: AiMemory, key: string): AiMemory {
  return {
    ...memory,
    discussLines: { ...memory.discussLines, [key]: (memory.discussLines[key] ?? 0) + 1 },
  };
}

/** The finished game's record of its AI: every decision in order, and the notebooks. */
export function aiRecordOf(memory: AiMemory): ResistanceAiRecord {
  const decisions = Object.entries(memory.answers)
    .sort(([, a], [, b]) => a.at - b.at)
    .map(([key, a]) => ({
      key,
      seat: a.seat,
      answer: a.answer as ResistanceAiRecord["decisions"][number]["answer"],
      standIn: a.standIn,
      ...(a.reason !== undefined ? { reason: a.reason } : {}),
      ...(a.callId !== undefined ? { callId: a.callId } : {}),
      ...(a.costUsd !== undefined ? { costUsd: a.costUsd } : {}),
      ...(a.ms !== undefined ? { ms: a.ms } : {}),
    }));
  return { decisions, minds: { ...memory.minds } };
}

/** The AI bill so far: model answers and what they cost. */
export function aiCostOf(memory: AiMemory): { calls: number; usd: number } {
  let calls = 0;
  let usd = 0;
  for (const a of Object.values(memory.answers)) {
    if (a.costUsd === undefined && a.standIn) continue;
    calls += 1;
    usd += a.costUsd ?? 0;
  }
  return { calls, usd };
}

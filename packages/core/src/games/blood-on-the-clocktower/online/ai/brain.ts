// What the AI bots remember between beats, and the `BotBrain` the bot
// planner (online/bots.ts) asks for answers.
//
// The planner works as before — it decides WHAT each bot faces now and WHEN
// it would act. Where a stand-in rolls dice, an AI seat asks its brain
// instead: the brain hands back a stored answer, or notes the decision as
// needed (the machine then puts it to the agent) and the bot waits.

import type { BotcOnline, RoomSeat } from "../state.ts";
import type { Thought } from "./think.ts";
import {
  type AgentRequest,
  type Answer,
  type BotcAiRecord,
  type BotcTier,
  type BotcTuning,
  type BotMind,
  DEFAULT_TUNING,
  type Decision,
  EMPTY_MIND,
  isBotcTier,
  type StoredAnswer,
} from "./types.ts";

export interface AiMemory {
  /** Every answer, by decision key (keys name the day/night, so they never collide). */
  readonly answers: Readonly<Record<string, StoredAnswer>>;
  /**
   * Decisions put to the agent and not back yet: key → when asked, and whose.
   * A seat has at most one at a time: each answer rewrites the seat's
   * notebook, so two at once would lose one of them.
   */
  readonly thinking: Readonly<Record<string, { readonly at: number; readonly seat: RoomSeat }>>;
  /** Each AI seat's notebook (room seat as a string; "0" = the Storyteller). */
  readonly minds: Readonly<Record<string, BotMind>>;
  /**
   * The floor basis a person in the circle asked to hear the next line on
   * ("Hear Ada", `hear-next`), or null. A line on that basis is spoken as soon
   * as it is written; anything said in the square makes a new basis.
   */
  readonly floorCalled: number | null;
}

export const EMPTY_MEMORY: AiMemory = { answers: {}, thinking: {}, minds: {}, floorCalled: null };

/** A person asked to hear the next line, on the square as it stands (`basis`). */
export function callFloor(memory: AiMemory, basis: number): AiMemory {
  return memory.floorCalled === basis ? memory : { ...memory, floorCalled: basis };
}

/** Forget decisions being thought about (their calls were aborted: the floor moved on). */
export function dropThinking(memory: AiMemory, keys: readonly string[]): AiMemory {
  if (keys.length === 0) return memory;
  const thinking = { ...memory.thinking };
  for (const k of keys) delete thinking[k];
  return { ...memory, thinking };
}

export interface DecisionSpec {
  readonly key: string;
  readonly seat: RoomSeat;
  readonly deadlineMs: number;
  readonly request: (mind: BotMind, tier: BotcTier) => AgentRequest;
  readonly fallback: () => Answer;
}

export interface BotBrain {
  /** The AI tier playing this seat, or `null` for the stand-in's dice. */
  tierOf(seat: RoomSeat): BotcTier | null;
  /** A stored answer, without asking. */
  peek(key: string): StoredAnswer | undefined;
  /** A stored answer — or `undefined`, and the decision is noted as needed. */
  ask(spec: DecisionSpec): StoredAnswer | undefined;
  /** Each AI player's public claim, from its notebook (room seat → character), for the Storyteller. */
  claims(): Readonly<Record<string, string>>;
  /** The basis a person asked to hear the next line on (`AiMemory.floorCalled`). */
  floorCalled(): number | null;
  /** The arm this game plays (bench); `DEFAULT_TUNING` in live games. */
  readonly tuning: BotcTuning;
}

/** Only Trouble Brewing has AI so far; Bad Moon Rising seats keep the stand-in. */
export const AI_EDITIONS: ReadonlySet<string> = new Set(["trouble-brewing"]);

/**
 * The brain for one look at the game. `needs`, when given, collects the
 * decisions asked for that are neither answered nor already being thought.
 */
export function brainFor(
  memory: AiMemory,
  tiers: Readonly<Record<string, string>>,
  game: BotcOnline,
  needs?: Decision[],
  tuning: BotcTuning = DEFAULT_TUNING,
): BotBrain {
  const ai = AI_EDITIONS.has(game.config.edition);
  const tierOf = (seat: RoomSeat): BotcTier | null => {
    const t = tiers[String(seat)];
    return ai && isBotcTier(t) ? t : null;
  };
  const asked = new Set<string>();
  const busy = new Set(Object.values(memory.thinking).map((t) => t.seat));
  return {
    tierOf,
    tuning,
    peek: (key) => memory.answers[key],
    floorCalled: () => memory.floorCalled,
    claims: () => {
      const out: Record<string, string> = {};
      for (const [seat, mind] of Object.entries(memory.minds)) {
        if (seat !== "0" && mind.claim) out[seat] = mind.claim;
      }
      return out;
    },
    ask(spec) {
      const stored = memory.answers[spec.key];
      if (stored) return stored;
      const tier = tierOf(spec.seat);
      // One decision per seat at a time (its notebook is rewritten by each answer).
      if (!needs || !tier || asked.has(spec.key) || busy.has(spec.seat)) return undefined;
      asked.add(spec.key);
      busy.add(spec.seat);
      needs.push({
        game: game.seed,
        key: spec.key,
        seat: spec.seat,
        request: { ...spec.request(memory.minds[String(spec.seat)] ?? EMPTY_MIND, tier), tuning },
        fallback: spec.fallback(),
        deadlineMs: spec.deadlineMs,
      });
      return undefined;
    },
  };
}

/** The finished game's record of its AI bots: every decision in the order they came, and the notebooks. */
export function aiRecordOf(memory: AiMemory): BotcAiRecord {
  const decisions = Object.entries(memory.answers)
    .sort(([, a], [, b]) => a.at - b.at)
    .map(([key, a]) => ({
      key,
      seat: a.seat,
      answer: a.answer,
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

export function startThinking(
  memory: AiMemory,
  decisions: readonly Decision[],
  at: number,
): AiMemory {
  if (decisions.length === 0) return memory;
  const thinking = { ...memory.thinking };
  for (const d of decisions) thinking[d.key] = { at, seat: d.seat };
  return { ...memory, thinking };
}

export function remember(memory: AiMemory, thought: Thought, at: number): AiMemory {
  const { [thought.key]: _done, ...thinking } = memory.thinking;
  return {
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
    thinking,
    minds: thought.mind ? { ...memory.minds, [String(thought.seat)]: thought.mind } : memory.minds,
    floorCalled: memory.floorCalled,
  };
}

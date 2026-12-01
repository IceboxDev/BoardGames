// Blood on the Clocktower's AI bots on the server's AI platform.
//
// Core asks one decision at a time (`BotcAiAgent.decide`, core
// online/ai/types.ts) and holds the answer to the rules itself (a bad answer
// becomes the stand-in's), so this file only turns a request into a prompt,
// calls the tier's model, and hands back the raw answer plus its cost and
// ledger id. Core's deadline is the call's: it queues for a slot, runs and
// retries only while an answer could still be used, and core's signal
// aborts it the moment the game stops waiting.

import { characterIdOf } from "@boardgames/core/games/blood-on-the-clocktower/online/ai/sanitize";
import type {
  AgentRequest,
  BotcAiAgent,
  BotcAiRecord,
  BotcTier,
} from "@boardgames/core/games/blood-on-the-clocktower/online/ai/types";
import {
  type AiRole,
  envConcurrency,
  limitConcurrency,
  structuredGenerateTraced,
  tierModel,
} from "../lib/ai";
import { answerSchema, BOTC_PROMPT_VERSION, systemPrompt, userPrompt } from "./botc-prompts";

/** Tier → the AI profile's role; the env var pins one tier to a model. */
const TIER_MODELS: Record<BotcTier, { env: string; role: AiRole; effort: "low" | "medium" }> = {
  "botc-novice": { env: "BOTC_MODEL_NOVICE", role: "fast", effort: "low" },
  "botc-regular": { env: "BOTC_MODEL_REGULAR", role: "balanced", effort: "low" },
  "botc-veteran": { env: "BOTC_MODEL_VETERAN", role: "smart", effort: "medium" },
};

/** Longest a single attempt may run; the decision's own deadline usually cuts it shorter. */
const MAX_ATTEMPT_MS = 30_000;

/**
 * Kept back from core's deadline: the answer still has to reach the machine
 * before core gives up and the stand-in plays.
 */
const HANDOFF_MS = 750;

/**
 * Who goes first when calls queue for a slot: the night and the
 * Storyteller hold the whole table up, a vote is due as the clock hand
 * comes round, talk can wait.
 */
const PRIORITY: Record<AgentRequest["ask"]["kind"], number> = {
  night: 0,
  "st-info": 0,
  "st-heir": 0,
  vote: 1,
  nominate: 1,
  "whisper-reply": 1,
  floor: 2,
};

/**
 * The most one game's model calls may cost (USD, env `BOTC_GAME_BUDGET_USD`,
 * default 10) before its bots finish as stand-ins. A runaway guard: a
 * 7-player Regular game costs about $0.6–1.
 */
export function botcGameBudgetUsd(): number {
  const raw = Number(process.env.BOTC_GAME_BUDGET_USD);
  return Number.isFinite(raw) && raw > 0 ? raw : 10;
}

/** A table of 15 bots asks a dozen things at once; providers reject bursts past their limit. */
const withSlot = limitConcurrency(envConcurrency("BOTC_AI_CONCURRENCY", 16));

/** The Storyteller's lie, from the schema's flat fields to an info payload of the truth's shape. */
export function storytellerAnswer(
  request: Extract<AgentRequest, { role: "storyteller" }>,
  raw: unknown,
): unknown {
  if (request.ask.kind === "st-heir" || !raw || typeof raw !== "object") return raw;
  const r = raw as { value?: unknown; seats?: unknown; character?: unknown; notes?: unknown };
  const truth = request.ask.truthPayload;
  const character =
    typeof r.character === "string" ? characterIdOf(r.character, request.brief.editionId) : null;
  const payload = (() => {
    switch (truth.kind) {
      case "number":
        return typeof r.value === "number" ? { ...truth, value: Math.round(r.value) } : null;
      case "yes-no":
        return typeof r.value === "boolean" ? { ...truth, value: r.value } : null;
      case "players-character":
        return Array.isArray(r.seats) && character ? { ...truth, seats: r.seats, character } : null;
      case "character":
        return character ? { ...truth, character } : null;
      default:
        return null;
    }
  })();
  return { payload, notes: r.notes };
}

export const llmBotcAgent: BotcAiAgent = {
  async decide(request, call) {
    const tier = TIER_MODELS[request.tier];
    const { name, schema } = answerSchema(request);
    const deadlineAt = call.deadlineAt - HANDOFF_MS;
    const { output, call: record } = await withSlot(
      () =>
        structuredGenerateTraced({
          feature: "botc",
          label: "botc",
          modelOverride: tierModel(tier.env, tier.role),
          system: systemPrompt(request),
          user: userPrompt(request),
          schemaName: name,
          jsonSchema: schema,
          budgetMs: MAX_ATTEMPT_MS,
          deadlineAt,
          signal: call.signal,
          reasoningEffort: tier.effort,
          meta: {
            game: call.trace.game,
            key: call.trace.key,
            seat: call.trace.seat,
            tier: request.tier,
            prompt: BOTC_PROMPT_VERSION,
          },
        }),
      { priority: PRIORITY[request.ask.kind], deadlineAt, signal: call.signal },
    );
    const answer = request.role === "storyteller" ? storytellerAnswer(request, output) : output;
    const costUsd = record.usage.costUsd;
    return answer && typeof answer === "object"
      ? { ...answer, ...(costUsd !== null ? { costUsd } : {}), callId: record.id }
      : answer;
  },
};

/** "stand-ins 3/120 (timeout 2, error 1, refused 0)" — the game-over log's read of a game's AI. */
export function standInSummary(record: BotcAiRecord): string {
  const count = { timeout: 0, error: 0, refused: 0 };
  let standIns = 0;
  for (const d of record.decisions) {
    if (!d.standIn) continue;
    standIns += 1;
    if (d.reason) count[d.reason] += 1;
  }
  return `stand-ins ${standIns}/${record.decisions.length} (timeout ${count.timeout}, error ${count.error}, refused ${count.refused})`;
}

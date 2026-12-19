// The Resistance's AI operatives on the server's AI platform.
//
// Core asks one decision at a time (`ResistanceAiAgent.decide`, core
// the-resistance/ai/types.ts) and holds the answer to the rules itself (a bad
// answer becomes the stand-in's), so this file only turns a request into a
// prompt, calls the tier's model, and hands back the raw answer plus its cost
// and ledger id. Core's deadline is the call's.

import type {
  AgentRequest,
  ResistanceAiAgent,
  ResistanceAiRecord,
  ResistanceTier,
} from "@boardgames/core/games/the-resistance/ai/types";
import {
  type AiRole,
  envConcurrency,
  limitConcurrency,
  structuredGenerateTraced,
  tierModel,
} from "../lib/ai";
import {
  answerSchema,
  RESISTANCE_PROMPT_VERSION,
  systemPrompt,
  userPrompt,
} from "./resistance-prompts";

/** Tier → the AI profile's role; the env var pins one tier to a model. */
const TIER_MODELS: Record<ResistanceTier, { env: string; role: AiRole; effort: "low" | "medium" }> =
  {
    "res-recruit": { env: "RESISTANCE_MODEL_RECRUIT", role: "fast", effort: "low" },
    "res-operative": { env: "RESISTANCE_MODEL_OPERATIVE", role: "balanced", effort: "low" },
    "res-mastermind": { env: "RESISTANCE_MODEL_MASTERMIND", role: "smart", effort: "medium" },
  };

/** Longest a single attempt may run; the decision's own deadline usually cuts it shorter. */
const MAX_ATTEMPT_MS = 40_000;

/** Kept back from core's deadline: the answer still has to reach the machine. */
const HANDOFF_MS = 750;

/** A team or a vote holds the table up; talk can wait. */
const PRIORITY: Record<AgentRequest["ask"]["kind"], number> = {
  propose: 0,
  choose: 0,
  floor: 1,
};

/**
 * The most one game's model calls may cost (USD, env
 * `RESISTANCE_GAME_BUDGET_USD`, default 5) before its bots finish as stand-ins.
 * A runaway guard, not the usual limit.
 */
export function resistanceGameBudgetUsd(): number {
  const raw = Number(process.env.RESISTANCE_GAME_BUDGET_USD);
  return Number.isFinite(raw) && raw > 0 ? raw : 5;
}

/** A table of nine bots votes at once; providers reject bursts past their limit. */
const withSlot = limitConcurrency(envConcurrency("RESISTANCE_AI_CONCURRENCY", 12));

export const llmResistanceAgent: ResistanceAiAgent = {
  async decide(request, call) {
    const tier = TIER_MODELS[request.tier];
    const { name, schema } = answerSchema(request);
    const deadlineAt = call.deadlineAt - HANDOFF_MS;
    const { output, call: record } = await withSlot(
      () =>
        structuredGenerateTraced({
          feature: "resistance",
          label: "resistance",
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
            prompt: RESISTANCE_PROMPT_VERSION,
          },
        }),
      { priority: PRIORITY[request.ask.kind], deadlineAt, signal: call.signal },
    );
    const costUsd = record.usage.costUsd;
    return output && typeof output === "object"
      ? { ...output, ...(costUsd !== null ? { costUsd } : {}), callId: record.id }
      : output;
  },
};

/** "stand-ins 3/120 (timeout 2, error 1, refused 0, budget 0)" — the game-over log's read. */
export function standInSummary(record: ResistanceAiRecord): string {
  const count = { timeout: 0, error: 0, refused: 0, budget: 0 };
  let standIns = 0;
  for (const d of record.decisions) {
    if (!d.standIn) continue;
    standIns += 1;
    if (d.reason) count[d.reason] += 1;
  }
  return `stand-ins ${standIns}/${record.decisions.length} (timeout ${count.timeout}, error ${count.error}, refused ${count.refused}, budget ${count.budget})`;
}

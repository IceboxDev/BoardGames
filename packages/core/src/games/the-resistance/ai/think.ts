// One decision, answered: the agent within its deadline, held to the rules,
// or else the stand-in. Never throws, never hangs — a slow or broken model
// costs a weak move, not a stuck table.
//
// The deadline is the agent's too: it gets the wall-clock time an answer is
// still used by (`deadlineAt`) and a signal that aborts the moment the game
// stops waiting — at the deadline, or when whoever asked goes away (the
// machine stops the `think` actor: the game ended, the session closed) — so
// no model call runs, retries or bills for an answer nobody will read.

import { sanitize } from "./sanitize";
import type {
  AgentCall,
  Answer,
  BotMind,
  Decision,
  ResistanceAiAgent,
  StandInReason,
} from "./types";

export type { StandInReason };

export interface Thought {
  readonly key: string;
  readonly seat: number;
  readonly answer: Answer;
  /** The notebook the model rewrote, or `null` (keep the old one). */
  readonly mind: BotMind | null;
  readonly standIn: boolean;
  /** Why it is the stand-in's answer (absent when the model's was used). */
  readonly reason?: StandInReason;
  /** What the model call cost, when the agent reported it (`costUsd` on its answer). */
  readonly costUsd?: number;
  /** The AI ledger's id for the call, when the agent reported it (`callId`). */
  readonly callId?: string;
  /** How long the decision took, ms (wall clock). */
  readonly ms: number;
}

export interface ThinkOptions {
  /** Aborts the call when whoever asked no longer wants the answer. */
  readonly signal?: AbortSignal;
}

type Outcome =
  | { kind: "answer"; raw: unknown }
  | { kind: "timeout" }
  | { kind: "error"; err: unknown };

/**
 * Errors that mean "ran out of time", whoever threw them: the server's slot
 * queue and deadline guards (`SlotExpiredError`, `AiDeadlineError`) and an
 * aborted or timed-out fetch. The stand-in's reason is then "timeout".
 */
const OUT_OF_TIME = new Set(["SlotExpiredError", "AiDeadlineError", "AbortError", "TimeoutError"]);
const outOfTime = (err: unknown): boolean => err instanceof Error && OUT_OF_TIME.has(err.name);

/** `run()` within `ms`: its answer, a timeout (and `onTimeout` runs), or its throw. */
function within(run: () => Promise<unknown>, ms: number, onTimeout: () => void): Promise<Outcome> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: Outcome) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    };
    const timer = setTimeout(() => {
      finish({ kind: "timeout" });
      onTimeout();
    }, ms);
    Promise.resolve()
      .then(run)
      .then(
        (raw) => finish({ kind: "answer", raw }),
        (err: unknown) => {
          if (!done && typeof console !== "undefined") {
            console.warn(`[the-resistance] AI agent failed: ${String(err).slice(0, 200)}`);
          }
          finish({ kind: "error", err });
        },
      );
  });
}

/** A field the agent put beside its raw answer (`costUsd`, `callId`), if any. */
function extra(raw: unknown, name: string): unknown {
  return raw && typeof raw === "object" ? (raw as Record<string, unknown>)[name] : undefined;
}

export async function think(
  agent: ResistanceAiAgent,
  decision: Decision,
  opts: ThinkOptions = {},
): Promise<Thought> {
  const started = Date.now();
  const controller = new AbortController();
  const stop = () => controller.abort(new Error("the game no longer needs this answer"));
  if (opts.signal?.aborted) stop();
  else opts.signal?.addEventListener("abort", stop, { once: true });
  const call: AgentCall = {
    signal: controller.signal,
    deadlineAt: started + decision.deadlineMs,
    trace: { game: decision.game, key: decision.key, seat: decision.seat },
  };
  const outcome = await within(
    () => agent.decide(decision.request, call),
    decision.deadlineMs,
    () => controller.abort(new Error("deadline passed")),
  );
  opts.signal?.removeEventListener("abort", stop);

  const raw = outcome.kind === "answer" ? outcome.raw : null;
  const costUsd = extra(raw, "costUsd");
  const callId = extra(raw, "callId");
  const extras = {
    ...(typeof costUsd === "number" ? { costUsd } : {}),
    ...(typeof callId === "string" ? { callId } : {}),
    ms: Date.now() - started,
  };
  const clean = outcome.kind === "answer" ? sanitize(decision.request, raw) : null;
  if (!clean) {
    return {
      key: decision.key,
      seat: decision.seat,
      answer: decision.fallback,
      mind: null,
      standIn: true,
      reason:
        outcome.kind === "answer"
          ? "refused"
          : outcome.kind === "error" && !outOfTime(outcome.err)
            ? "error"
            : "timeout",
      ...extras,
    };
  }
  return {
    key: decision.key,
    seat: decision.seat,
    answer: clean.answer,
    mind: clean.mind,
    standIn: false,
    ...extras,
  };
}

import { APICallError } from "ai";
import { AiBudgetError, causeChain } from "./errors";

// Transport-string matcher inherited from the OpenAI era — Railway's egress
// path severs quiet long-lived connections ("Premature close"), and those
// faults surface under many names. SDK-level maxRetries is disabled so this
// is the one retry layer.
const TRANSIENT_ERROR =
  /premature close|invalid response body|econnreset|econnrefused|etimedout|socket hang up|terminated|fetch failed|network|aborted|connection error|timeout/i;

// 529 = Anthropic "overloaded".
const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504, 529]);

function transientMessage(err: unknown): string {
  if (!(err instanceof Error)) return "";
  const cause = err.cause instanceof Error ? ` ${err.cause.message}` : "";
  return `${err.message}${cause}`;
}

// The gateway phrases both no-credit failure modes this way: model not in the
// free-tier subset (403 RestrictedModelsError) and free-tier rate limiting.
const FREE_TIER_RESTRICTED =
  /free tier .* (rate-limited|do not have access)|upgrade to paid credits/i;

// Anthropic's out-of-credit answer is a 400 with this wording.
const ANTHROPIC_NO_CREDIT = /credit balance is too low/i;

/**
 * Credit problems — gateway hard budget limit (402), a gateway free-tier
 * model restriction, or an Anthropic account out of credit — are non-retryable and become a typed config error so routes
 * 503 with a clear message and game seats fall back deterministically.
 */
export function classifyBudgetError(err: unknown): AiBudgetError | null {
  if (APICallError.isInstance(err) && err.statusCode === 402) return new AiBudgetError();
  if (ANTHROPIC_NO_CREDIT.test(transientMessage(err))) {
    return new AiBudgetError("The Anthropic account is out of credit — generation is paused.");
  }
  if (FREE_TIER_RESTRICTED.test(transientMessage(err))) {
    return new AiBudgetError(
      "This model needs paid AI Gateway credits (or a free-tier model slug) — generation is paused.",
    );
  }
  return null;
}

export function isTransient(err: unknown): boolean {
  if (APICallError.isInstance(err)) {
    if (err.statusCode === 402) return false;
    if (err.statusCode !== undefined) return RETRYABLE_STATUS.has(err.statusCode);
    return err.isRetryable || TRANSIENT_ERROR.test(transientMessage(err));
  }
  return TRANSIENT_ERROR.test(transientMessage(err));
}

export interface RetryOptions {
  /** An aborted call is never retried (its caller no longer wants it). */
  readonly signal?: AbortSignal;
  /**
   * Asked before each retry: false = stop and rethrow (e.g. too little of
   * the caller's deadline is left for another attempt to finish).
   */
  readonly mayRetry?: (backoffMs: number) => boolean;
}

export async function withTransientRetry<T>(
  label: string,
  run: () => Promise<T>,
  opts: RetryOptions = {},
): Promise<T> {
  const attempts = 3;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await run();
    } catch (err) {
      const budget = classifyBudgetError(err);
      if (budget) {
        console.error(`[${label}] ai budget exhausted:`, causeChain(err));
        throw budget;
      }
      lastErr = err;
      if (opts.signal?.aborted) {
        console.warn(`[${label}] ai call aborted (attempt ${attempt}/${attempts}): no retry`);
        throw err;
      }
      const backoff = 500 * attempt;
      if (attempt === attempts || !isTransient(err) || opts.mayRetry?.(backoff) === false) {
        console.error(
          `[${label}] ai call failed (attempt ${attempt}/${attempts}):`,
          causeChain(err),
        );
        throw err;
      }
      console.warn(`[${label}] ai transient error (attempt ${attempt}/${attempts}), retrying`);
      await new Promise((resolve) => setTimeout(resolve, backoff));
    }
  }
  throw lastErr;
}

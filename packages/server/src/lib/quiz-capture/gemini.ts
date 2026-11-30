// Quiz Capture's Gemini client. This feature exists to benchmark Gemini's own tools (Live transcription,
// audio understanding, Google Search grounding), so it speaks Gemini's REST API directly instead of going
// through the provider-agnostic AI platform (docs/ai-architecture.md, "Quiz Capture").
//
// Every call: a deadline, a slot in one shared pool, a classified retry, `store: false`, and a ledger line
// that holds NO prompt or answer text — the audio and transcripts are friends' speech at a pub. The
// platform ledger (lib/ai/ledger.ts) keeps full prompts, which is why this feature does not use it.

export type GeminiErrorKind =
  | "rate"
  | "daily"
  | "grounding-daily"
  | "server"
  | "timeout"
  | "network"
  | "client"
  | "blocked"
  | "parse"
  | "invalid"
  | "aborted"
  | "config";

export class GeminiError extends Error {
  kind: GeminiErrorKind;
  status?: number;
  quotaIds: string[] = [];
  retryAfterMs: number | null = null;
  classified = false;
  finishReason: string | null = null;
  constructor(kind: GeminiErrorKind, message: string, extra: Partial<GeminiError> = {}) {
    super(message);
    this.kind = kind;
    Object.assign(this, extra);
  }
}
const RETRYABLE = new Set<GeminiErrorKind>([
  "rate",
  "server",
  "timeout",
  "network",
  "parse",
  "invalid",
]);
export const isRetryable = (e: unknown): boolean =>
  e instanceof GeminiError && RETRYABLE.has(e.kind);

interface GoogleErrorBody {
  error?: {
    status?: string;
    message?: string;
    details?: {
      "@type"?: string;
      violations?: { quotaId?: string; quotaMetric?: string }[];
      retryDelay?: string;
    }[];
  };
}

/** Reads Google's error envelope: QuotaFailure violations (quotaId / quotaMetric) and RetryInfo. */
export function classifyHttpError(status: number, body: unknown): GeminiError {
  const err = (body as GoogleErrorBody | null)?.error ?? {};
  const details = Array.isArray(err.details) ? err.details : [];
  const quotaIds = details
    .flatMap((d) => (Array.isArray(d?.violations) ? d.violations : []))
    .map((v) => `${v.quotaId ?? ""} ${v.quotaMetric ?? ""}`.trim())
    .filter(Boolean);
  const retryInfo = details.find((d) => String(d?.["@type"] ?? "").endsWith("RetryInfo"));
  const retryAfterMs = retryInfo?.retryDelay
    ? Math.round(Number.parseFloat(retryInfo.retryDelay) * 1000)
    : null;
  const msg = `${status} ${err.status ?? ""} ${err.message ?? ""}`.trim().slice(0, 300);
  if (status === 429) {
    const all = quotaIds.join(" ").toLowerCase();
    const daily = /perday|per_day|daily/.test(all);
    const search = /search|ground/.test(all) || /search|ground/i.test(err.message ?? "");
    const kind: GeminiErrorKind = daily && search ? "grounding-daily" : daily ? "daily" : "rate";
    return new GeminiError(kind, msg, {
      status,
      quotaIds,
      retryAfterMs,
      classified: quotaIds.length > 0,
    });
  }
  if (status >= 500) return new GeminiError("server", msg, { status, retryAfterMs });
  return new GeminiError("client", msg, { status });
}

/** Strict JSON for answers that cannot use a schema (no model searches when a schema is set):
 *  ONE object — alone, in one ```json fence, or in one ```json fence that ends the answer after prose. */
export function parseStrictJson(text: string): unknown {
  const t = String(text ?? "").trim();
  const fenced =
    t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/) ?? t.match(/\n```json\s*(\{[\s\S]*?\})\s*```$/);
  const body = fenced ? (fenced[1] ?? "").trim() : t;
  if (!body.startsWith("{") || !body.endsWith("}"))
    throw new GeminiError("parse", `not a lone JSON object: ${t.slice(0, 80)}`);
  try {
    return JSON.parse(body);
  } catch (e) {
    throw new GeminiError("parse", `bad JSON: ${(e as Error).message}`);
  }
}

/** Milliseconds until the next midnight in Los Angeles (when Google's daily quotas reset). */
export function msUntilPacificMidnight(now = new Date()): number {
  const la = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
  const next = new Date(la);
  next.setHours(24, 0, 0, 0);
  return next.getTime() - la.getTime();
}

export interface LedgerRecord {
  at: string;
  run: string | null;
  label: string;
  model: string;
  attempt: number;
  searchOffered: boolean;
  ms: number;
  ok: boolean;
  searched?: boolean;
  promptTokens?: number | null;
  outputTokens?: number | null;
  thoughtTokens?: number | null;
  error?: GeminiErrorKind;
  status?: number | null;
}
export interface RunUsage {
  calls: number;
  failed: number;
  searchedCalls: number;
  byModel: Record<
    string,
    { calls: number; promptTokens: number; outputTokens: number; thoughtTokens: number }
  >;
}

export interface CallOptions<T> {
  model: string;
  parts: unknown[];
  schema?: object;
  search?: boolean;
  validate?: (data: unknown, meta: { searched: boolean }) => T;
  timeoutMs?: number;
  attempts?: number;
  signal?: AbortSignal;
  run?: string | null;
  label?: string;
}
export interface CallResult<T> {
  data: T;
  ms: number;
  searched: boolean;
  queries: string[];
  sources: { title: string; uri: string }[];
  attempts: number;
  groundingOffered: boolean;
}

interface Candidate {
  content?: { parts?: { text?: string; thought?: boolean }[] };
  finishReason?: string;
  groundingMetadata?: {
    webSearchQueries?: string[];
    groundingChunks?: { web?: { title?: string; uri?: string } }[];
  };
}
interface GenerateResponse {
  candidates?: Candidate[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
}

export interface GeminiDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  apiBase: string;
  key: () => string;
  concurrency: number;
  log: (line: string) => void;
}

/** One client per process (`geminiClient()`); tests build their own with fake deps. */
export class GeminiClient {
  private active = 0;
  private waiting: { resolve: () => void; reject: (e: unknown) => void }[] = [];
  private groundingDownUntil = 0;
  private groundingStrikes = 0;
  private readonly ledger: LedgerRecord[] = [];
  private readonly usage = new Map<string, RunUsage>();
  constructor(private readonly deps: GeminiDeps) {}

  pool() {
    return { active: this.active, waiting: this.waiting.length, max: this.deps.concurrency };
  }
  searchOk(): boolean {
    return this.deps.now() > this.groundingDownUntil;
  }
  ledgerRecords(): readonly LedgerRecord[] {
    return this.ledger;
  }
  usageOf(run: string): RunUsage | null {
    return this.usage.get(run) ?? null;
  }

  private async acquire(signal?: AbortSignal): Promise<void> {
    if (this.active < this.deps.concurrency) {
      this.active++;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const entry = { resolve, reject };
      this.waiting.push(entry);
      signal?.addEventListener(
        "abort",
        () => {
          const i = this.waiting.indexOf(entry);
          if (i >= 0) {
            this.waiting.splice(i, 1);
            reject(new GeminiError("aborted", "cancelled while queued"));
          }
        },
        { once: true },
      );
    });
  }
  private release(): void {
    const next = this.waiting.shift();
    if (next) next.resolve();
    else this.active--;
  }
  private groundingDown(ms: number, why: string): void {
    const until = this.deps.now() + ms;
    if (until > this.groundingDownUntil) {
      this.groundingDownUntil = until;
      this.deps.log(`Google Search grounding OFF until ${new Date(until).toISOString()} (${why})`);
    }
  }
  private record(
    rec: LedgerRecord,
    run: string | null,
    usage?: GenerateResponse["usageMetadata"],
  ): void {
    this.ledger.push(rec);
    if (this.ledger.length > 5000) this.ledger.splice(0, this.ledger.length - 5000);
    if (!run) return;
    const r = this.usage.get(run) ?? { calls: 0, failed: 0, searchedCalls: 0, byModel: {} };
    if (rec.ok) {
      r.calls++;
      if (rec.searched) r.searchedCalls++;
      const m = r.byModel[rec.model] ?? {
        calls: 0,
        promptTokens: 0,
        outputTokens: 0,
        thoughtTokens: 0,
      };
      r.byModel[rec.model] = m;
      m.calls++;
      m.promptTokens += usage?.promptTokenCount ?? 0;
      m.outputTokens += usage?.candidatesTokenCount ?? 0;
      m.thoughtTokens += usage?.thoughtsTokenCount ?? 0;
    }
    this.usage.set(run, r);
  }
  private markFailed(run: string | null): void {
    if (!run) return;
    const r = this.usage.get(run) ?? { calls: 0, failed: 0, searchedCalls: 0, byModel: {} };
    r.failed++;
    this.usage.set(run, r);
  }

  async call<T = unknown>(o: CallOptions<T>): Promise<CallResult<T>> {
    const {
      model,
      parts,
      schema,
      search = false,
      validate,
      timeoutMs = 30000,
      attempts = 2,
      signal,
      run = null,
      label = "?",
    } = o;
    let key: string;
    try {
      key = this.deps.key();
    } catch (e) {
      throw new GeminiError("config", (e as Error).message);
    }
    let lastErr: GeminiError | null = null;
    let invalidRetries = 0;
    let groundingRetried = false;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      if (signal?.aborted) throw new GeminiError("aborted", "cancelled");
      const offerSearch = search && this.searchOk();
      const body: Record<string, unknown> = { store: false, contents: [{ role: "user", parts }] };
      if (offerSearch) body.tools = [{ google_search: {} }];
      else if (schema)
        body.generationConfig = { responseMimeType: "application/json", responseSchema: schema };
      else if (search) body.generationConfig = { responseMimeType: "application/json" };
      const t0 = this.deps.now();
      const base = {
        at: new Date(t0).toISOString(),
        run,
        label,
        model,
        attempt,
        searchOffered: offerSearch,
      };
      try {
        await this.acquire(signal);
        let res: Response;
        let json: unknown;
        try {
          const sig = AbortSignal.any([
            AbortSignal.timeout(timeoutMs),
            ...(signal ? [signal] : []),
          ]);
          try {
            res = await this.deps.fetch(`${this.deps.apiBase}/${model}:generateContent`, {
              method: "POST",
              signal: sig,
              headers: { "x-goog-api-key": key, "content-type": "application/json" },
              body: JSON.stringify(body),
            });
            json = await res.json().catch(() => ({}));
          } catch (e) {
            if (signal?.aborted) throw new GeminiError("aborted", "cancelled");
            const name = (e as Error).name;
            if (name === "TimeoutError" || name === "AbortError")
              throw new GeminiError("timeout", `no answer in ${timeoutMs} ms`);
            throw new GeminiError("network", (e as Error).message);
          }
        } finally {
          this.release();
        }
        if (!res.ok) throw classifyHttpError(res.status, json);
        const g = json as GenerateResponse;
        const cand = g.candidates?.[0];
        if (!cand)
          throw new GeminiError(
            "blocked",
            `no candidate (${g.promptFeedback?.blockReason ?? "no reason given"})`,
            {
              finishReason: g.promptFeedback?.blockReason ?? null,
            },
          );
        const text = (cand.content?.parts ?? [])
          .filter((p) => !p.thought)
          .map((p) => p.text ?? "")
          .join("");
        if (!text.trim())
          throw new GeminiError("blocked", `empty answer (finishReason ${cand.finishReason})`, {
            finishReason: cand.finishReason ?? null,
          });
        const gm = cand.groundingMetadata ?? {};
        const queries = gm.webSearchQueries ?? [];
        const sources = (gm.groundingChunks ?? [])
          .map((c) => c.web)
          .filter((w): w is { title?: string; uri?: string } => Boolean(w))
          .map((w) => ({ title: w.title ?? "", uri: w.uri ?? "" }));
        const searched = queries.length > 0 || sources.length > 0;
        let data: unknown;
        if (offerSearch || (search && !schema)) data = parseStrictJson(text);
        else {
          try {
            data = JSON.parse(text);
          } catch (e) {
            throw new GeminiError("parse", `bad JSON: ${(e as Error).message}`);
          }
        }
        let out: T;
        if (validate) {
          try {
            out = validate(data, { searched });
          } catch (e) {
            throw e instanceof GeminiError ? e : new GeminiError("invalid", (e as Error).message);
          }
        } else out = data as T;
        const ms = this.deps.now() - t0;
        const u = g.usageMetadata;
        this.record(
          {
            ...base,
            ms,
            ok: true,
            searched,
            promptTokens: u?.promptTokenCount ?? null,
            outputTokens: u?.candidatesTokenCount ?? null,
            thoughtTokens: u?.thoughtsTokenCount ?? null,
          },
          run,
          u,
        );
        if (offerSearch && searched) this.groundingStrikes = 0;
        return {
          data: out,
          ms,
          searched,
          queries,
          sources,
          attempts: attempt,
          groundingOffered: offerSearch,
        };
      } catch (e) {
        const err = e instanceof GeminiError ? e : new GeminiError("network", (e as Error).message);
        this.record(
          {
            ...base,
            ms: this.deps.now() - t0,
            ok: false,
            error: err.kind,
            status: err.status ?? null,
          },
          null,
        );
        if (err.kind === "aborted") throw err;
        lastErr = err;
        if (err.kind === "grounding-daily") {
          this.groundingDown(
            msUntilPacificMidnight(),
            `daily search quota: ${err.quotaIds.join(", ")}`,
          );
          if (!search || groundingRetried) break;
          groundingRetried = true;
          attempt--; // retried without search; not the model's fault
          continue;
        }
        if (err.kind === "rate" && offerSearch && !err.classified && ++this.groundingStrikes >= 5) {
          this.groundingDown(10 * 60_000, "5 unclassified 429s in a row on searched calls");
          this.groundingStrikes = 0;
        }
        if (err.kind === "invalid" && ++invalidRetries > 1) break;
        if (!isRetryable(err) || attempt === attempts) break;
        const wait = err.retryAfterMs ?? Math.min(8000, 600 * 2 ** (attempt - 1));
        this.deps.log(
          `${label} ${model}: ${err.kind} (${err.message.slice(0, 120)}) — retry ${attempt + 1}/${attempts}`,
        );
        await this.deps.sleep(wait);
      }
    }
    this.markFailed(run);
    throw lastErr ?? new GeminiError("network", "no attempt made");
  }
}

let client: GeminiClient | null = null;
/** The process-wide client. Needs QUIZ_CAPTURE_GEMINI_KEY (a Gemini API key; requests send store:false). */
export function geminiClient(): GeminiClient {
  client ??= new GeminiClient({
    fetch: (...a) => fetch(...a),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: () => Date.now(),
    apiBase:
      process.env.QUIZ_CAPTURE_GEMINI_API_BASE ??
      "https://generativelanguage.googleapis.com/v1beta/models",
    key: () => {
      const k = process.env.QUIZ_CAPTURE_GEMINI_KEY;
      if (!k) throw new Error("QUIZ_CAPTURE_GEMINI_KEY is not set");
      return k;
    },
    concurrency: Math.max(1, Number(process.env.QUIZ_CAPTURE_CONCURRENCY) || 8),
    log: (line) => console.log(`[quiz-capture] ${line}`),
  });
  return client;
}

/** A short-lived token for the phone's Gemini Live session, so the API key never reaches the phone. */
export async function mintLiveToken(): Promise<string> {
  const key = process.env.QUIZ_CAPTURE_GEMINI_KEY;
  if (!key) throw new GeminiError("config", "QUIZ_CAPTURE_GEMINI_KEY is not set");
  const now = Date.now();
  const r = await fetch("https://generativelanguage.googleapis.com/v1alpha/auth_tokens", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      uses: 1,
      expireTime: new Date(now + 30 * 60_000).toISOString(),
      newSessionExpireTime: new Date(now + 60_000).toISOString(),
    }),
  });
  const body = (await r.json().catch(() => ({}))) as { name?: string; error?: unknown };
  if (!r.ok || !body.name) throw classifyHttpError(r.status, body);
  return body.name;
}

// The AI ledger, kept in the database (migration 0077). The ledger's memory
// holds only the last few hundred calls and a deploy clears it; this writes
// every call in full — summary, user prompt, parsed answer, meta — so a game's
// calls can be read back days later (admin `/api/admin/ai-calls`).
//
// Writes never touch the caller: records queue in memory and go out in one
// batch every couple of seconds (or sooner when the queue fills). A failed
// write is logged once a minute and dropped — logging must never take a game
// down. System prompts repeat on nearly every call of a feature, so each is
// stored once, by its hash. Rows past the retention window are pruned.

import { createHash } from "node:crypto";
import type { Client, InStatement, Row } from "@libsql/client";
import { z } from "zod";
import { jsonColumn, parseRows } from "../db-rows.ts";
import type { AiCallRecord, AiCallUsage } from "./ledger.ts";

const FLUSH_MS = 2000;
const FLUSH_AT = 25;
/** Never hold more than this many unwritten records (a dead database must not eat memory). */
const QUEUE_LIMIT = 2000;
const PRUNE_EVERY_MS = 6 * 60 * 60 * 1000;
const DEFAULT_RETENTION_DAYS = 30;
/** A single prompt or answer bigger than this is cut (a stray base64 image, say). */
const TEXT_LIMIT = 400_000;

function retentionDays(): number {
  const n = Number(process.env.AI_CALL_RETENTION_DAYS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_RETENTION_DAYS;
}

const cut = (text: string) =>
  text.length > TEXT_LIMIT
    ? `${text.slice(0, TEXT_LIMIT)}… [cut ${text.length - TEXT_LIMIT}]`
    : text;

function hashOf(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}

/** The game a call belongs to, from its meta (`game`: a BotC/Decrypto seed, a session id…). */
function gameOf(record: AiCallRecord): string | null {
  const g = record.meta?.game;
  return g === undefined ? null : String(g);
}

function insertsFor(records: readonly AiCallRecord[]): InStatement[] {
  const out: InStatement[] = [];
  const systems = new Set<string>();
  for (const r of records) {
    const system = r.system === null ? null : hashOf(r.system);
    if (r.system !== null && system && !systems.has(system)) {
      systems.add(system);
      out.push({
        sql: "INSERT OR IGNORE INTO ai_call_systems (hash, text, first_at) VALUES (?, ?, ?)",
        args: [system, cut(r.system), r.at],
      });
    }
    out.push({
      sql: `INSERT OR IGNORE INTO ai_calls
        (id, at, feature, label, model, transport, ms, ok, error, attempts, run_id, game,
         usage_json, meta_json, system_hash, user_text, output_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        r.id,
        r.at,
        r.feature,
        r.label,
        r.model,
        r.transport,
        Math.round(r.ms),
        r.ok ? 1 : 0,
        r.error,
        r.attempts,
        r.runId ?? null,
        gameOf(r),
        JSON.stringify(r.usage),
        r.meta ? JSON.stringify(r.meta) : null,
        system,
        cut(r.user),
        r.output === undefined ? null : cut(JSON.stringify(r.output)),
      ],
    });
  }
  return out;
}

export interface AiCallStore {
  /** Queue a record to be written (never throws, never waits). */
  add(record: AiCallRecord): void;
  /** Write whatever is queued now (tests, shutdown). */
  flush(): Promise<void>;
  /** Delete rows past the retention window. */
  prune(now?: Date): Promise<void>;
  /** Newest first, optionally one feature's or one game's. */
  list(opts: { feature?: string; game?: string; limit: number }): Promise<AiCallRecord[]>;
  find(id: string): Promise<AiCallRecord | undefined>;
  stop(): void;
}

const UsageColumn = jsonColumn(z.custom<AiCallUsage>((v) => typeof v === "object" && v !== null));
const MetaColumn = jsonColumn(z.record(z.string(), z.union([z.string(), z.number()])));

const SummaryRowSchema = z.object({
  id: z.string(),
  at: z.string(),
  feature: z.string(),
  label: z.string(),
  model: z.string(),
  transport: z.string(),
  ms: z.number(),
  ok: z.number(),
  error: z.string().nullable(),
  attempts: z.number(),
  run_id: z.string().nullable(),
  usage_json: UsageColumn,
  meta_json: MetaColumn.nullable(),
});

const DetailRowSchema = SummaryRowSchema.extend({
  user_text: z.string(),
  output_json: z.string().nullable(),
  system: z.string().nullable(),
});

function summaryOf(row: z.output<typeof SummaryRowSchema>): AiCallRecord {
  return {
    id: row.id,
    at: row.at,
    feature: row.feature,
    label: row.label,
    model: row.model,
    transport: row.transport,
    ms: row.ms,
    ok: row.ok === 1,
    error: row.error,
    attempts: row.attempts,
    usage: row.usage_json,
    ...(row.run_id ? { runId: row.run_id } : {}),
    ...(row.meta_json ? { meta: row.meta_json } : {}),
    system: null,
    user: "",
    output: null,
  };
}

function parseOutput(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const SUMMARY_COLUMNS =
  "id, at, feature, label, model, transport, ms, ok, error, attempts, run_id, usage_json, meta_json";

export function createAiCallStore(getClient: () => Client | null): AiCallStore {
  const db = (): Client | null => {
    try {
      return getClient();
    } catch {
      return null;
    }
  };
  let queue: AiCallRecord[] = [];
  let writing: Promise<void> | null = null;
  let warnedAt = 0;
  const warn = (what: string, err: unknown) => {
    if (Date.now() - warnedAt < 60_000) return;
    warnedAt = Date.now();
    console.warn(`[ai] call log ${what}: ${String(err)}`);
  };

  const write = async (): Promise<void> => {
    if (queue.length === 0) return;
    const client = db();
    if (!client) return;
    const batch = queue;
    queue = [];
    try {
      await client.batch(insertsFor(batch), "write");
    } catch (err) {
      warn(`not written (${batch.length} calls dropped)`, err);
    }
  };
  const flush = async (): Promise<void> => {
    while (writing) await writing;
    writing = write().finally(() => {
      writing = null;
    });
    await writing;
  };

  const flushTimer = setInterval(() => void flush(), FLUSH_MS);
  flushTimer.unref?.();

  const prune = async (now = new Date()): Promise<void> => {
    const client = db();
    if (!client) return;
    const before = new Date(now.getTime() - retentionDays() * 86_400_000).toISOString();
    try {
      await client.execute({ sql: "DELETE FROM ai_calls WHERE at < ?", args: [before] });
      await client.execute(
        "DELETE FROM ai_call_systems WHERE hash NOT IN (SELECT system_hash FROM ai_calls WHERE system_hash IS NOT NULL)",
      );
    } catch (err) {
      warn("not pruned", err);
    }
  };
  const pruneTimer = setInterval(() => void prune(), PRUNE_EVERY_MS);
  pruneTimer.unref?.();

  return {
    add(record) {
      if (queue.length >= QUEUE_LIMIT) queue.shift();
      queue.push(record);
      if (queue.length >= FLUSH_AT) void flush();
    },
    flush,
    prune,
    async list({ feature, game, limit }) {
      const client = db();
      if (!client) return [];
      const where: string[] = [];
      const args: (string | number)[] = [];
      if (feature) {
        where.push("feature = ?");
        args.push(feature);
      }
      if (game) {
        where.push("game = ?");
        args.push(game);
      }
      const rows = await client.execute({
        sql: `SELECT ${SUMMARY_COLUMNS} FROM ai_calls ${
          where.length ? `WHERE ${where.join(" AND ")}` : ""
        } ORDER BY at DESC, id DESC LIMIT ?`,
        args: [...args, limit],
      });
      return parseRows(SummaryRowSchema, rows.rows as Row[], "ai_calls").map(summaryOf);
    },
    async find(id) {
      const client = db();
      if (!client) return undefined;
      const rows = await client.execute({
        sql: `SELECT ${SUMMARY_COLUMNS.split(", ")
          .map((c) => `c.${c}`)
          .join(", ")}, c.user_text, c.output_json, s.text AS system
          FROM ai_calls c LEFT JOIN ai_call_systems s ON s.hash = c.system_hash
          WHERE c.id = ?`,
        args: [id],
      });
      const row = parseRows(DetailRowSchema, rows.rows as Row[], "ai_calls")[0];
      if (!row) return undefined;
      return {
        ...summaryOf(row),
        system: row.system,
        user: row.user_text,
        output: parseOutput(row.output_json),
      };
    },
    stop() {
      clearInterval(flushTimer);
      clearInterval(pruneTimer);
    },
  };
}

// D&D Singleplayer persistence (migration 0074).
//
// Packs: a draft per pack (the Adventure desk edits it) and immutable published versions. Runs:
// the start + an append-only command log (event sourcing — core run/commands.ts replayRun) with a
// state snapshot at `state_seq` as a cache. The command log's primary key (run_id, seq) is the
// optimistic lock: two writers racing for the same seq can't both land, the loser re-reads.

import { randomUUID } from "node:crypto";
import type { EngineEvent } from "@boardgames/core/games/dungeons-and-dragons/engine/events";
import { EngineEventSchema } from "@boardgames/core/games/dungeons-and-dragons/engine/events";
import {
  type AdventurePack,
  AdventurePackSchema,
} from "@boardgames/core/games/dungeons-and-dragons/pack/schema";
import {
  type RunCommand,
  RunCommandSchema,
} from "@boardgames/core/games/dungeons-and-dragons/run/commands";
import {
  type RunStart,
  RunStartSchema,
  type RunState,
  RunStateSchema,
} from "@boardgames/core/games/dungeons-and-dragons/run/state";
import { PendingRollSchema, SpeechSchema, TurnStatusSchema } from "@boardgames/core/protocol";
import { z } from "zod";
import { getDb } from "../../db.ts";
import { jsonColumn, parseRow, parseRows } from "../db-rows.ts";

const now = () => new Date().toISOString();

/* ------------------------------------------------------------------ packs */

const PackRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  source_campaign_id: z.string().nullable(),
  draft_json: jsonColumn(z.unknown()),
  problems_json: jsonColumn(
    z.array(
      z.object({ severity: z.enum(["error", "warning"]), where: z.string(), message: z.string() }),
    ),
  ),
  compile_json: jsonColumn(z.record(z.string(), z.unknown())),
  latest_version: z.number(),
  updated_at: z.string(),
});
export type PackRow = z.infer<typeof PackRowSchema>;

export async function listPacks(): Promise<PackRow[]> {
  const r = await getDb().execute(
    "SELECT id, title, source_campaign_id, draft_json, problems_json, compile_json, latest_version, updated_at FROM dnd_adventure_packs ORDER BY title",
  );
  return parseRows(PackRowSchema, r.rows, "dnd_adventure_packs");
}

export async function getPackRow(id: string): Promise<PackRow | null> {
  const r = await getDb().execute({
    sql: "SELECT id, title, source_campaign_id, draft_json, problems_json, compile_json, latest_version, updated_at FROM dnd_adventure_packs WHERE id = ?",
    args: [id],
  });
  const row = r.rows[0];
  return row ? parseRow(PackRowSchema, row, "dnd_adventure_packs") : null;
}

/** Create or replace a pack's draft (the compiler and the desk both write here). */
export async function saveDraft(args: {
  pack: AdventurePack;
  problems: readonly { severity: "error" | "warning"; where: string; message: string }[];
  compile?: Record<string, unknown>;
  userId: string;
}): Promise<void> {
  const t = now();
  await getDb().execute({
    sql: `INSERT INTO dnd_adventure_packs (id, title, source_campaign_id, draft_json, problems_json, compile_json, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET title = excluded.title, source_campaign_id = excluded.source_campaign_id,
            draft_json = excluded.draft_json, problems_json = excluded.problems_json,
            compile_json = CASE WHEN ? THEN excluded.compile_json ELSE dnd_adventure_packs.compile_json END,
            updated_at = excluded.updated_at`,
    args: [
      args.pack.meta.id,
      args.pack.meta.title,
      args.pack.meta.sourceCampaignId,
      JSON.stringify(args.pack),
      JSON.stringify(args.problems),
      JSON.stringify(args.compile ?? {}),
      args.userId,
      t,
      t,
      args.compile ? 1 : 0,
    ],
  });
}

/** Freeze the current draft as the next version. The caller checks it is publishable. */
export async function publishDraft(packId: string, userId: string): Promise<number> {
  const row = await getPackRow(packId);
  if (!row) throw new Error(`no pack ${packId}`);
  const pack = AdventurePackSchema.parse(row.draft_json);
  const version = row.latest_version + 1;
  await getDb().batch(
    [
      {
        sql: "INSERT INTO dnd_adventure_versions (pack_id, version, pack_json, published_by, published_at) VALUES (?, ?, ?, ?, ?)",
        args: [packId, version, JSON.stringify(pack), userId, now()],
      },
      {
        sql: "UPDATE dnd_adventure_packs SET latest_version = ? WHERE id = ? AND latest_version = ?",
        args: [version, packId, row.latest_version],
      },
    ],
    "write",
  );
  return version;
}

const versionCache = new Map<string, AdventurePack>();

/** A published version (immutable, so cached for the process's life). */
export async function getPackVersion(
  packId: string,
  version: number,
): Promise<AdventurePack | null> {
  const k = `${packId}@${version}`;
  const hit = versionCache.get(k);
  if (hit) return hit;
  const r = await getDb().execute({
    sql: "SELECT pack_json FROM dnd_adventure_versions WHERE pack_id = ? AND version = ?",
    args: [packId, version],
  });
  const row = r.rows[0];
  if (!row) return null;
  const pack = parseRow(
    z.object({ pack_json: jsonColumn(AdventurePackSchema) }),
    row,
    "dnd_adventure_versions",
  ).pack_json;
  versionCache.set(k, pack);
  return pack;
}

/** Every pack with a published version, at its latest version. */
export async function listPublished(): Promise<{ pack: AdventurePack; version: number }[]> {
  const r = await getDb().execute(
    "SELECT id, latest_version FROM dnd_adventure_packs WHERE latest_version > 0 ORDER BY title",
  );
  const rows = parseRows(
    z.object({ id: z.string(), latest_version: z.number() }),
    r.rows,
    "dnd_adventure_packs.published",
  );
  const out: { pack: AdventurePack; version: number }[] = [];
  for (const row of rows) {
    const pack = await getPackVersion(row.id, row.latest_version);
    if (pack) out.push({ pack, version: row.latest_version });
  }
  return out;
}

/* ------------------------------------------------------------------- runs */

const RunRowSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  pack_id: z.string(),
  pack_version: z.number(),
  start_json: jsonColumn(RunStartSchema),
  state_json: jsonColumn(RunStateSchema),
  state_seq: z.number(),
  status: z.enum(["active", "won", "lost", "abandoned"]),
  title: z.string(),
  spend_usd: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type RunRow = z.infer<typeof RunRowSchema>;

const RUN_COLS =
  "id, user_id, pack_id, pack_version, start_json, state_json, state_seq, status, title, spend_usd, created_at, updated_at";

export async function insertRun(args: {
  userId: string;
  start: RunStart;
  state: RunState;
  title: string;
}): Promise<string> {
  const id = randomUUID();
  const t = now();
  await getDb().execute({
    sql: `INSERT INTO dnd_solo_runs (${RUN_COLS}) VALUES (?, ?, ?, ?, ?, ?, 0, 'active', ?, 0, ?, ?)`,
    args: [
      id,
      args.userId,
      args.start.packId,
      args.start.packVersion,
      JSON.stringify(args.start),
      JSON.stringify(args.state),
      args.title,
      t,
      t,
    ],
  });
  return id;
}

export async function getRun(runId: string, userId: string): Promise<RunRow | null> {
  const r = await getDb().execute({
    // The owner, or anyone who joined the run (Multiplayer).
    sql: `SELECT ${RUN_COLS} FROM dnd_solo_runs WHERE id = ? AND (user_id = ?
            OR EXISTS (SELECT 1 FROM dnd_solo_run_members m WHERE m.run_id = dnd_solo_runs.id AND m.user_id = ?))`,
    args: [runId, userId, userId],
  });
  const row = r.rows[0];
  return row ? parseRow(RunRowSchema, row, "dnd_solo_runs") : null;
}

export async function getRunById(runId: string): Promise<RunRow | null> {
  const r = await getDb().execute({
    sql: `SELECT ${RUN_COLS} FROM dnd_solo_runs WHERE id = ?`,
    args: [runId],
  });
  const row = r.rows[0];
  return row ? parseRow(RunRowSchema, row, "dnd_solo_runs") : null;
}

export async function listRuns(userId: string): Promise<RunRow[]> {
  const r = await getDb().execute({
    sql: `SELECT ${RUN_COLS} FROM dnd_solo_runs WHERE status != 'abandoned' AND (user_id = ?
            OR EXISTS (SELECT 1 FROM dnd_solo_run_members m WHERE m.run_id = dnd_solo_runs.id AND m.user_id = ?))
          ORDER BY updated_at DESC LIMIT 50`,
    args: [userId, userId],
  });
  return parseRows(RunRowSchema, r.rows, "dnd_solo_runs");
}

export class SeqConflict extends Error {
  constructor() {
    super("the run moved on — reload");
    this.name = "SeqConflict";
  }
}

export interface CommandEntry {
  readonly command: RunCommand;
  readonly events: readonly EngineEvent[];
  readonly actor: "player" | "dm" | "ai" | "companion";
  readonly turnId: string | null;
}

/**
 * Append commands starting at `fromSeq` (the state's seq before them) and move
 * the snapshot to `state`. Fails with SeqConflict when someone else got there first.
 */
export async function appendCommands(
  runId: string,
  fromSeq: number,
  entries: readonly CommandEntry[],
  state: RunState,
): Promise<void> {
  if (entries.length === 0) return;
  const t = now();
  try {
    await getDb().batch(
      [
        ...entries.map((e, i) => ({
          sql: "INSERT INTO dnd_solo_commands (run_id, seq, command_json, events_json, actor, turn_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          args: [
            runId,
            fromSeq + i + 1,
            JSON.stringify(e.command),
            JSON.stringify(e.events),
            e.actor,
            e.turnId,
            t,
          ],
        })),
        {
          sql: "UPDATE dnd_solo_runs SET state_json = ?, state_seq = ?, status = ?, updated_at = ? WHERE id = ?",
          args: [JSON.stringify(state), state.seq, state.status, t, runId],
        },
      ],
      "write",
    );
  } catch (err) {
    if (/UNIQUE|PRIMARY KEY|constraint/i.test(String(err))) throw new SeqConflict();
    throw err;
  }
}

const CommandRowSchema = z.object({
  seq: z.number(),
  command_json: jsonColumn(RunCommandSchema),
  events_json: jsonColumn(z.array(EngineEventSchema)),
  actor: z.string(),
  turn_id: z.string().nullable(),
});
export type CommandRow = z.infer<typeof CommandRowSchema>;

export async function listCommands(
  runId: string,
  afterSeq = 0,
  limit = 5000,
): Promise<CommandRow[]> {
  const r = await getDb().execute({
    sql: "SELECT seq, command_json, events_json, actor, turn_id FROM dnd_solo_commands WHERE run_id = ? AND seq > ? ORDER BY seq LIMIT ?",
    args: [runId, afterSeq, limit],
  });
  return parseRows(CommandRowSchema, r.rows, "dnd_solo_commands");
}

/** Rewind: drop everything after `seq` and store the replayed state. */
export async function truncateRun(runId: string, seq: number, state: RunState): Promise<void> {
  await getDb().batch(
    [
      { sql: "DELETE FROM dnd_solo_commands WHERE run_id = ? AND seq > ?", args: [runId, seq] },
      { sql: "DELETE FROM dnd_solo_autosaves WHERE run_id = ? AND seq > ?", args: [runId, seq] },
      {
        sql: "UPDATE dnd_solo_turns SET status = 'cancelled' WHERE run_id = ? AND seq_start >= ?",
        args: [runId, seq],
      },
      { sql: "DELETE FROM dnd_solo_memory WHERE run_id = ? AND upto_seq > ?", args: [runId, seq] },
      {
        sql: "UPDATE dnd_solo_runs SET state_json = ?, state_seq = ?, status = ?, updated_at = ? WHERE id = ?",
        args: [JSON.stringify(state), state.seq, state.status, now(), runId],
      },
    ],
    "write",
  );
}

export async function addSpend(runId: string, usd: number): Promise<void> {
  if (usd <= 0) return;
  await getDb().execute({
    sql: "UPDATE dnd_solo_runs SET spend_usd = spend_usd + ? WHERE id = ?",
    args: [usd, runId],
  });
}

export async function setRunStatus(
  runId: string,
  userId: string,
  status: "abandoned",
): Promise<void> {
  await getDb().execute({
    sql: "UPDATE dnd_solo_runs SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    args: [status, now(), runId, userId],
  });
}

/** Today's spend for a member across their runs (the daily cap). */
export async function spendToday(userId: string): Promise<number> {
  const r = await getDb().execute({
    sql: "SELECT COALESCE(SUM(t.cost_usd), 0) AS usd FROM dnd_solo_turns t WHERE t.user_id = ? AND t.created_at >= ?",
    args: [userId, `${new Date().toISOString().slice(0, 10)}T00:00:00`],
  });
  return Number(r.rows[0]?.usd ?? 0);
}

/* ------------------------------------------------------------------ turns */

export const StoredTurnSchema = z.object({
  id: z.string(),
  run_id: z.string(),
  user_id: z.string(),
  seq_start: z.number(),
  status: TurnStatusSchema,
  input_json: jsonColumn(
    z.object({ text: z.string(), to: z.string().nullable(), auto: z.boolean().default(false) }),
  ),
  messages_json: jsonColumn(z.array(z.unknown())),
  narration: z.string(),
  speech_json: jsonColumn(z.array(SpeechSchema)),
  suggestions_json: jsonColumn(z.array(z.string())),
  pending_json: jsonColumn(
    PendingRollSchema.extend({
      toolCallId: z.string(),
      clue: z.string().nullable(),
      ability: z.string(),
      skill: z.string().nullable(),
    }),
  ).nullable(),
  cost_usd: z.number(),
  call_ids_json: jsonColumn(z.array(z.string())),
  error: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type StoredTurn = z.infer<typeof StoredTurnSchema>;

const TURN_COLS =
  "id, run_id, user_id, seq_start, status, input_json, messages_json, narration, speech_json, suggestions_json, pending_json, cost_usd, call_ids_json, error, created_at, updated_at";

export async function insertTurn(args: {
  runId: string;
  userId: string;
  seqStart: number;
  input: { text: string; to: string | null; auto?: boolean };
}): Promise<string> {
  const id = randomUUID();
  const t = now();
  await getDb().execute({
    sql: `INSERT INTO dnd_solo_turns (id, run_id, user_id, seq_start, status, input_json, created_at, updated_at) VALUES (?, ?, ?, ?, 'processing', ?, ?, ?)`,
    args: [
      id,
      args.runId,
      args.userId,
      args.seqStart,
      JSON.stringify({ auto: false, ...args.input }),
      t,
      t,
    ],
  });
  return id;
}

export interface TurnPatch {
  status?: StoredTurn["status"];
  messages?: readonly unknown[];
  narration?: string;
  speech?: StoredTurn["speech_json"];
  suggestions?: readonly string[];
  pending?: StoredTurn["pending_json"];
  addCost?: number;
  callIds?: readonly string[];
  error?: string | null;
}

export async function updateTurn(id: string, p: TurnPatch): Promise<void> {
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  const set = (col: string, v: string | number | null) => {
    sets.push(`${col} = ?`);
    args.push(v);
  };
  if (p.status) set("status", p.status);
  // A turn that finishes (or pauses) carries no error, whatever a sweep wrote meanwhile.
  if (p.status && p.status !== "error" && p.error === undefined) set("error", null);
  if (p.messages) set("messages_json", JSON.stringify(p.messages));
  if (p.narration !== undefined) set("narration", p.narration);
  if (p.speech) set("speech_json", JSON.stringify(p.speech));
  if (p.suggestions) set("suggestions_json", JSON.stringify(p.suggestions));
  if (p.pending !== undefined)
    set("pending_json", p.pending === null ? null : JSON.stringify(p.pending));
  if (p.callIds) set("call_ids_json", JSON.stringify(p.callIds));
  if (p.error !== undefined) set("error", p.error);
  if (p.addCost) {
    sets.push("cost_usd = cost_usd + ?");
    args.push(p.addCost);
  }
  set("updated_at", now());
  args.push(id);
  await getDb().execute({ sql: `UPDATE dnd_solo_turns SET ${sets.join(", ")} WHERE id = ?`, args });
}

export async function getTurn(id: string): Promise<StoredTurn | null> {
  const r = await getDb().execute({
    sql: `SELECT ${TURN_COLS} FROM dnd_solo_turns WHERE id = ?`,
    args: [id],
  });
  const row = r.rows[0];
  return row ? parseRow(StoredTurnSchema, row, "dnd_solo_turns") : null;
}

export async function listTurns(
  runId: string,
  limit = 40,
  beforeCreated?: string,
): Promise<StoredTurn[]> {
  const r = await getDb().execute({
    sql: `SELECT ${TURN_COLS} FROM dnd_solo_turns WHERE run_id = ? AND status != 'cancelled' ${beforeCreated ? "AND created_at < ?" : ""} ORDER BY created_at DESC LIMIT ?`,
    args: beforeCreated ? [runId, beforeCreated, limit] : [runId, limit],
  });
  return parseRows(StoredTurnSchema, r.rows, "dnd_solo_turns").reverse();
}

export async function openTurn(runId: string): Promise<StoredTurn | null> {
  const r = await getDb().execute({
    sql: `SELECT ${TURN_COLS} FROM dnd_solo_turns WHERE run_id = ? AND status IN ('processing', 'awaiting-roll') ORDER BY created_at DESC LIMIT 1`,
    args: [runId],
  });
  const row = r.rows[0];
  return row ? parseRow(StoredTurnSchema, row, "dnd_solo_turns") : null;
}

/** A DM turn never runs this long (12 agent steps at low effort finish in a minute or two). */
export const STALE_TURN_MS = 10 * 60_000;

/**
 * A turn still `processing` long after its last write belonged to a process that died. Only
 * those: during a deploy the old instance is still finishing its turns while the new one boots,
 * and scripts (the pipeline's playtests) share the database with the server — a sweep of every
 * processing turn killed live ones (2026-12-14 suite run). Run at boot and every few minutes.
 */
export async function failStaleTurns(olderThanMs = STALE_TURN_MS): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanMs).toISOString();
  const r = await getDb().execute({
    sql: "UPDATE dnd_solo_turns SET status = 'error', error = 'The Dungeon Master was interrupted (the server restarted). Send your move again.', updated_at = ? WHERE status = 'processing' AND updated_at < ?",
    args: [now(), cutoff],
  });
  return r.rowsAffected;
}

/* ----------------------------------------------------------------- memory */

const MemoryRowSchema = z.object({
  kind: z.enum(["chronicle", "npc", "companion"]),
  key: z.string(),
  text: z.string(),
  upto_seq: z.number(),
});
export type MemoryRow = z.infer<typeof MemoryRowSchema>;

export async function getMemory(runId: string): Promise<MemoryRow[]> {
  const r = await getDb().execute({
    sql: "SELECT kind, key, text, upto_seq FROM dnd_solo_memory WHERE run_id = ?",
    args: [runId],
  });
  return parseRows(MemoryRowSchema, r.rows, "dnd_solo_memory");
}

export async function setMemory(
  runId: string,
  kind: MemoryRow["kind"],
  key: string,
  text: string,
  uptoSeq: number,
): Promise<void> {
  await getDb().execute({
    sql: `INSERT INTO dnd_solo_memory (run_id, kind, key, text, upto_seq, updated_at) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(run_id, kind, key) DO UPDATE SET text = excluded.text, upto_seq = excluded.upto_seq, updated_at = excluded.updated_at`,
    args: [runId, kind, key, text, uptoSeq, now()],
  });
}

/* -------------------------------------------------------------- autosaves */

export async function addAutosave(runId: string, seq: number, label: string): Promise<void> {
  await getDb().execute({
    sql: "INSERT OR IGNORE INTO dnd_solo_autosaves (run_id, seq, label, created_at) VALUES (?, ?, ?, ?)",
    args: [runId, seq, label.slice(0, 120), now()],
  });
}

export async function listAutosaves(
  runId: string,
): Promise<{ seq: number; label: string; at: string }[]> {
  const r = await getDb().execute({
    sql: "SELECT seq, label, created_at FROM dnd_solo_autosaves WHERE run_id = ? ORDER BY seq DESC LIMIT 20",
    args: [runId],
  });
  return parseRows(
    z.object({ seq: z.number(), label: z.string(), created_at: z.string() }),
    r.rows,
    "dnd_solo_autosaves",
  ).map((x) => ({ seq: x.seq, label: x.label, at: x.created_at }));
}

/* ----------------------------------------------------- members (Multiplayer) */

const MemberRowSchema = z.object({
  user_id: z.string(),
  unit_id: z.string().nullable(),
  role: z.enum(["host", "player"]),
  name: z.string().nullable(),
});
export type MemberRow = z.infer<typeof MemberRowSchema>;

export async function addMembers(
  runId: string,
  members: readonly { userId: string; unitId: string | null; role: "host" | "player" }[],
): Promise<void> {
  if (members.length === 0) return;
  const t = now();
  await getDb().batch(
    members.map((m) => ({
      sql: "INSERT OR REPLACE INTO dnd_solo_run_members (run_id, user_id, unit_id, role, joined_at) VALUES (?, ?, ?, ?, ?)",
      args: [runId, m.userId, m.unitId, m.role, t],
    })),
    "write",
  );
}

export async function listMembers(runId: string): Promise<MemberRow[]> {
  const r = await getDb().execute({
    sql: `SELECT m.user_id, m.unit_id, m.role, u.name FROM dnd_solo_run_members m
          LEFT JOIN "user" u ON u.id = m.user_id WHERE m.run_id = ? ORDER BY m.joined_at`,
    args: [runId],
  });
  return parseRows(MemberRowSchema, r.rows, "dnd_solo_run_members");
}

/* ------------------------------------------------------ lobbies (Multiplayer) */

export const LobbySeatSchema = z.object({
  userId: z.string(),
  /** The hero this member will play (premade or quick), null until picked. */
  hero: z.unknown().nullable(),
});

const LobbyRowSchema = z.object({
  id: z.string(),
  host_id: z.string(),
  invite_code: z.string(),
  pack_id: z.string(),
  options_json: jsonColumn(z.unknown()),
  seats_json: jsonColumn(z.array(LobbySeatSchema)),
  companions_json: jsonColumn(z.array(z.string())),
  status: z.enum(["open", "started", "closed"]),
  run_id: z.string().nullable(),
  updated_at: z.string(),
});
export type LobbyRow = z.infer<typeof LobbyRowSchema>;

const LOBBY_COLS =
  "id, host_id, invite_code, pack_id, options_json, seats_json, companions_json, status, run_id, updated_at";

/** 6 characters with no 0/O/1/I — read aloud across a table without mistakes. */
export function newInviteCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

export async function createLobby(args: {
  hostId: string;
  packId: string;
  options: unknown;
}): Promise<LobbyRow> {
  const t = now();
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = randomUUID();
    const code = newInviteCode();
    try {
      await getDb().execute({
        sql: `INSERT INTO dnd_solo_lobbies (id, host_id, invite_code, pack_id, options_json, seats_json, status, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
        args: [
          id,
          args.hostId,
          code,
          args.packId,
          JSON.stringify(args.options),
          JSON.stringify([{ userId: args.hostId, hero: null }]),
          t,
          t,
        ],
      });
      const row = await getLobby(id);
      if (row) return row;
    } catch (err) {
      if (!/UNIQUE/i.test(String(err))) throw err;
    }
  }
  throw new Error("couldn't find a free invite code");
}

export async function getLobby(id: string): Promise<LobbyRow | null> {
  const r = await getDb().execute({
    sql: `SELECT ${LOBBY_COLS} FROM dnd_solo_lobbies WHERE id = ?`,
    args: [id],
  });
  const row = r.rows[0];
  return row ? parseRow(LobbyRowSchema, row, "dnd_solo_lobbies") : null;
}

export async function getLobbyByCode(code: string): Promise<LobbyRow | null> {
  const r = await getDb().execute({
    sql: `SELECT ${LOBBY_COLS} FROM dnd_solo_lobbies WHERE invite_code = ? AND status = 'open'`,
    args: [code.trim().toUpperCase()],
  });
  const row = r.rows[0];
  return row ? parseRow(LobbyRowSchema, row, "dnd_solo_lobbies") : null;
}

export async function listOpenLobbies(userId: string): Promise<LobbyRow[]> {
  const r = await getDb().execute({
    sql: `SELECT ${LOBBY_COLS} FROM dnd_solo_lobbies WHERE status = 'open' AND seats_json LIKE ? ORDER BY updated_at DESC LIMIT 10`,
    args: [`%"userId":"${userId}"%`],
  });
  return parseRows(LobbyRowSchema, r.rows, "dnd_solo_lobbies");
}

export async function updateLobby(
  id: string,
  patch: {
    seats?: unknown[];
    companions?: string[];
    status?: LobbyRow["status"];
    runId?: string;
    options?: unknown;
  },
): Promise<void> {
  const sets: string[] = [];
  const args: (string | null)[] = [];
  if (patch.seats) {
    sets.push("seats_json = ?");
    args.push(JSON.stringify(patch.seats));
  }
  if (patch.companions) {
    sets.push("companions_json = ?");
    args.push(JSON.stringify(patch.companions));
  }
  if (patch.options !== undefined) {
    sets.push("options_json = ?");
    args.push(JSON.stringify(patch.options));
  }
  if (patch.status) {
    sets.push("status = ?");
    args.push(patch.status);
  }
  if (patch.runId) {
    sets.push("run_id = ?");
    args.push(patch.runId);
  }
  sets.push("updated_at = ?");
  args.push(now());
  args.push(id);
  await getDb().execute({
    sql: `UPDATE dnd_solo_lobbies SET ${sets.join(", ")} WHERE id = ?`,
    args,
  });
}

/* -------------------------------------------- queued lines (Multiplayer) */

const QueueRowSchema = z.object({
  user_id: z.string(),
  unit_id: z.string(),
  text: z.string(),
  created_at: z.string(),
});
export type QueueRow = z.infer<typeof QueueRowSchema>;

/** A member's line while the DM speaks; a newer line replaces their older one. */
export async function queueLine(
  runId: string,
  userId: string,
  unitId: string,
  text: string,
): Promise<void> {
  await getDb().execute({
    sql: `INSERT INTO dnd_solo_queue (run_id, user_id, unit_id, text, created_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(run_id, user_id) DO UPDATE SET text = excluded.text, unit_id = excluded.unit_id, created_at = excluded.created_at`,
    args: [runId, userId, unitId, text, now()],
  });
}

export async function listQueue(runId: string): Promise<QueueRow[]> {
  const r = await getDb().execute({
    sql: "SELECT user_id, unit_id, text, created_at FROM dnd_solo_queue WHERE run_id = ? ORDER BY created_at",
    args: [runId],
  });
  return parseRows(QueueRowSchema, r.rows, "dnd_solo_queue");
}

export async function clearQueue(runId: string, userIds: readonly string[]): Promise<void> {
  if (userIds.length === 0) return;
  await getDb().execute({
    sql: `DELETE FROM dnd_solo_queue WHERE run_id = ? AND user_id IN (${userIds.map(() => "?").join(", ")})`,
    args: [runId, ...userIds],
  });
}

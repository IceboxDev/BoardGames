// Quiz Capture storage (migration 0073). Rounds are per admin, per night, per round number and kind.
// Music: a segment = one recording cut into takes (boundaries only, never audio); a run = one reveal;
// hearings = the cached lyric transcriptions of a segment's clips.

import {
  type CaptureKind,
  type CaptureRound,
  type CaptureSlot,
  CaptureSlotSchema,
} from "@boardgames/core/protocol";
import type { Client } from "@libsql/client";
import { z } from "zod";

const SlotsSchema = z.array(CaptureSlotSchema.nullable());
const parseSlots = (json: unknown): (CaptureSlot | null)[] => {
  try {
    const r = SlotsSchema.safeParse(JSON.parse(String(json ?? "[]")));
    return r.success ? r.data : [];
  } catch {
    return [];
  }
};
const nowIso = () => new Date().toISOString();

export async function saveRound(
  db: Client,
  userId: string,
  r: {
    night: string;
    round: number;
    kind: CaptureKind;
    slots: (CaptureSlot | null)[];
    startedAt: number | null;
    endedAt: number | null;
    category?: string | null;
    categorySource?: "host" | "questions" | null;
  },
): Promise<void> {
  // A saved round keeps any slot a person confirmed, whatever the phone sends.
  const existing = await readRound(db, userId, r.night, r.round, r.kind);
  const slots = r.slots.map(
    (s, i) => (existing?.slots[i]?.confirmed ? existing.slots[i] : s) ?? null,
  );
  await db.execute({
    sql: `INSERT INTO quiz_capture_rounds (user_id, night, round_no, kind, slots_json, started_at, ended_at, category, category_source, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (user_id, night, round_no, kind) DO UPDATE SET
            slots_json = excluded.slots_json, started_at = excluded.started_at, ended_at = excluded.ended_at,
            category = COALESCE(excluded.category, quiz_capture_rounds.category),
            category_source = COALESCE(excluded.category_source, quiz_capture_rounds.category_source),
            updated_at = excluded.updated_at`,
    args: [
      userId,
      r.night,
      r.round,
      r.kind,
      JSON.stringify(slots),
      r.startedAt,
      r.endedAt,
      r.category ?? null,
      r.category ? (r.categorySource ?? null) : null,
      nowIso(),
    ],
  });
}

const toRound = (row: Record<string, unknown>): CaptureRound => ({
  night: String(row.night),
  round: Number(row.round_no),
  kind: row.kind === "music" ? "music" : "quiz",
  slots: parseSlots(row.slots_json),
  startedAt: row.started_at == null ? null : Number(row.started_at),
  endedAt: row.ended_at == null ? null : Number(row.ended_at),
  acceptedRun: row.accepted_run == null ? null : String(row.accepted_run),
  category: row.category == null ? null : String(row.category),
  categorySource:
    row.category_source === "host" || row.category_source === "questions"
      ? row.category_source
      : null,
  updatedAt: String(row.updated_at),
});

export async function readRound(
  db: Client,
  userId: string,
  night: string,
  round: number,
  kind: CaptureKind,
): Promise<CaptureRound | null> {
  const { rows } = await db.execute({
    sql: "SELECT * FROM quiz_capture_rounds WHERE user_id = ? AND night = ? AND round_no = ? AND kind = ?",
    args: [userId, night, round, kind],
  });
  return rows[0] ? toRound(rows[0] as Record<string, unknown>) : null;
}

export async function listRounds(
  db: Client,
  userId: string,
  night?: string,
): Promise<CaptureRound[]> {
  const { rows } = await db.execute({
    sql: night
      ? "SELECT * FROM quiz_capture_rounds WHERE user_id = ? AND night = ? ORDER BY night, round_no, kind"
      : "SELECT * FROM quiz_capture_rounds WHERE user_id = ? ORDER BY night DESC, round_no LIMIT 400",
    args: night ? [userId, night] : [userId],
  });
  return rows.map((r) => toRound(r as Record<string, unknown>));
}

async function writeSlots(
  db: Client,
  userId: string,
  night: string,
  round: number,
  slots: (CaptureSlot | null)[],
  acceptedRun?: string,
) {
  await db.execute({
    sql: `INSERT INTO quiz_capture_rounds (user_id, night, round_no, kind, slots_json, accepted_run, updated_at)
          VALUES (?, ?, ?, 'music', ?, ?, ?)
          ON CONFLICT (user_id, night, round_no, kind) DO UPDATE SET
            slots_json = excluded.slots_json,
            accepted_run = COALESCE(excluded.accepted_run, quiz_capture_rounds.accepted_run),
            updated_at = excluded.updated_at`,
    args: [userId, night, round, JSON.stringify(slots), acceptedRun ?? null, nowIso()],
  });
}

// ── Music ────────────────────────────────────────────────────────────────

export interface StoredTake {
  n: number;
  pass: number;
  start: number;
  end: number;
  bars: number[];
  file: string;
}
export interface StoredSegment {
  id: string;
  night: string;
  round: number;
  n: number;
  seconds: number;
  audioSha: string;
  takes: StoredTake[];
  clips: { n: number; start: number; end: number; takes: number; bars: number[] }[];
  attempts: number[];
  notes: string[];
  version: string;
}

export async function saveSegment(db: Client, userId: string, s: StoredSegment): Promise<void> {
  await db.execute({
    sql: `INSERT INTO quiz_capture_segments (id, user_id, night, round_no, n, seconds, audio_sha, seg_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [s.id, userId, s.night, s.round, s.n, s.seconds, s.audioSha, JSON.stringify(s), nowIso()],
  });
}
export async function readSegment(
  db: Client,
  userId: string,
  id: string,
): Promise<StoredSegment | null> {
  const { rows } = await db.execute({
    sql: "SELECT seg_json FROM quiz_capture_segments WHERE id = ? AND user_id = ?",
    args: [id, userId],
  });
  return rows[0] ? (JSON.parse(String(rows[0].seg_json)) as StoredSegment) : null;
}

export async function readHearing(db: Client, key: string): Promise<unknown | null> {
  const { rows } = await db.execute({
    sql: "SELECT json FROM quiz_capture_hearings WHERE cache_key = ?",
    args: [key],
  });
  return rows[0] ? JSON.parse(String(rows[0].json)) : null;
}
export async function writeHearing(
  db: Client,
  key: string,
  segId: string,
  value: unknown,
): Promise<void> {
  await db.execute({
    sql: "INSERT OR REPLACE INTO quiz_capture_hearings (cache_key, seg_id, json, created_at) VALUES (?, ?, ?, ?)",
    args: [key, segId, JSON.stringify(value), nowIso()],
  });
}

export async function saveRun(
  db: Client,
  userId: string,
  segId: string,
  id: string,
  record: unknown,
): Promise<void> {
  await db.execute({
    sql: "INSERT INTO quiz_capture_runs (id, seg_id, user_id, record_json, created_at) VALUES (?, ?, ?, ?, ?)",
    args: [id, segId, userId, JSON.stringify(record), nowIso()],
  });
}
export async function readRun(
  db: Client,
  userId: string,
  id: string,
): Promise<{
  segId: string;
  record: { answers: { n: number; title: string; artist: string; confidence: number }[] };
} | null> {
  const { rows } = await db.execute({
    sql: "SELECT seg_id, record_json FROM quiz_capture_runs WHERE id = ? AND user_id = ?",
    args: [id, userId],
  });
  const row = rows[0];
  return row ? { segId: String(row.seg_id), record: JSON.parse(String(row.record_json)) } : null;
}

/** Your tap on "Save answers": the run's answers fill the round, except the slots you confirmed. */
export async function acceptRun(
  db: Client,
  userId: string,
  night: string,
  round: number,
  runId: string,
): Promise<{ slots: (CaptureSlot | null)[]; kept: number[] }> {
  const run = await readRun(db, userId, runId);
  if (!run) throw new Error(`run ${runId} not found`);
  const existing = (await readRound(db, userId, night, round, "music"))?.slots ?? [];
  const answers = run.record.answers;
  const n = Math.max(answers.length, existing.length);
  const kept: number[] = [];
  const slots = Array.from({ length: n }, (_, i): CaptureSlot | null => {
    const old = existing[i] ?? null;
    const a = answers.find((x) => x.n === i + 1);
    if (old?.confirmed) {
      kept.push(i + 1);
      return old;
    }
    if (!a || a.title === "?") return old;
    return {
      text: `${a.title} — ${a.artist}${a.confidence < 0.6 ? " (unsure)" : ""}`,
      src: "audio",
      run: runId,
      confidence: a.confidence,
    };
  });
  await writeSlots(db, userId, night, round, slots, runId);
  return { slots, kept };
}

/** Your correction of one song: stored as confirmed, so no later reveal or accept can change it. */
export async function confirmSlot(
  db: Client,
  userId: string,
  night: string,
  round: number,
  n: number,
  text: string,
): Promise<CaptureSlot> {
  const slots = [...((await readRound(db, userId, night, round, "music"))?.slots ?? [])];
  while (slots.length < n) slots.push(null);
  const before = slots[n - 1]?.text;
  const slot: CaptureSlot = {
    text,
    src: "person",
    confirmed: true,
    at: nowIso(),
    ...(before && before !== text ? { was: before } : {}),
  };
  slots[n - 1] = slot;
  await writeSlots(db, userId, night, round, slots);
  return slot;
}

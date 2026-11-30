// Migration 0073 — Quiz Capture (admin).
//
// The rounds a phone captured at a pub quiz, and the music round's reveal runs. No audio is ever
// stored: the phone keeps a music round's recording and sends it with each step; a segment row holds
// only its clip boundaries and the recording's sha256 (so a reveal can check it got the same audio).
// `quiz_capture_hearings` caches the lyric transcriptions of a segment's clips by prompt version and
// model, so a repeated reveal does not listen again. A slot a person confirmed (`confirmed: true` in
// slots_json) is never overwritten by a reveal (lib/quiz-capture/store.ts).

import type { Migration } from "./types.ts";

export const quizCapture: Migration = {
  version: 73,
  name: "quiz_capture",
  statements: [
    `CREATE TABLE IF NOT EXISTS quiz_capture_rounds (
      user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      night TEXT NOT NULL,
      round_no INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('quiz', 'music')),
      slots_json TEXT NOT NULL DEFAULT '[]',
      started_at INTEGER,
      ended_at INTEGER,
      accepted_run TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, night, round_no, kind)
    )`,
    `CREATE TABLE IF NOT EXISTS quiz_capture_segments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      night TEXT NOT NULL,
      round_no INTEGER NOT NULL,
      n INTEGER NOT NULL,
      seconds INTEGER NOT NULL,
      audio_sha TEXT NOT NULL,
      seg_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS quiz_capture_segments_round ON quiz_capture_segments(user_id, night, round_no)",
    `CREATE TABLE IF NOT EXISTS quiz_capture_runs (
      id TEXT PRIMARY KEY,
      seg_id TEXT NOT NULL REFERENCES quiz_capture_segments(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      record_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS quiz_capture_runs_seg ON quiz_capture_runs(seg_id)",
    `CREATE TABLE IF NOT EXISTS quiz_capture_hearings (
      cache_key TEXT PRIMARY KEY,
      seg_id TEXT NOT NULL REFERENCES quiz_capture_segments(id) ON DELETE CASCADE,
      json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
  ],
};

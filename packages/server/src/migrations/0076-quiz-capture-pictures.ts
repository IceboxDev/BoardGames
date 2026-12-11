// Migration 0076 — Quiz Capture: picture rounds.
//
// A picture round is photographed AFTER the table has answered it: one row per analysed sheet, holding
// what the paper asks for (`task`) and, per picture, the crop from the photo, what the picture shows, the
// table's handwritten answer (or that it was empty / unreadable) and the closest matches found online.

import type { Migration } from "./types.ts";

export const quizCapturePictures: Migration = {
  version: 76,
  name: "quiz_capture_pictures",
  statements: [
    `CREATE TABLE IF NOT EXISTS quiz_capture_pictures (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      night TEXT NOT NULL,
      after_round INTEGER NOT NULL,
      task TEXT,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS quiz_capture_pictures_night ON quiz_capture_pictures(user_id, night)",
  ],
};

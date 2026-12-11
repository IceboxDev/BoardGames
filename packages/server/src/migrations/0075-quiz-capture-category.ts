// Migration 0075 — Quiz Capture: each round's category ("Geography", "Film & TV").
//
// `category_source` says where it came from: 'host' = the host was heard naming it, 'questions' = no
// announcement was heard and the end-of-round step guessed it from the questions.

import type { Migration } from "./types.ts";

export const quizCaptureCategory: Migration = {
  version: 75,
  name: "quiz_capture_category",
  statements: [
    "ALTER TABLE quiz_capture_rounds ADD COLUMN category TEXT",
    "ALTER TABLE quiz_capture_rounds ADD COLUMN category_source TEXT CHECK (category_source IN ('host', 'questions'))",
  ],
};

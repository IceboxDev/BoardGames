// Migration 0072 — Board Games Wrapped.
//
// An edition is one year's review, built by the admin as a draft (every
// member's story computed and frozen) and then published. Stories never
// recompute once published: what a member saw is what stays. `last_slide` /
// `finished_at` let the player resume; `first_seen_at` ends the greeting and
// `later_count` caps how often it is offered again after "Later".
// `candidates_json` holds every personal card the story could tell (kept and
// cut) and `defaults_json` the automatic cut's choice; `added_json` /
// `removed_json` are the admin's hand edits, which survive rebuilds.

import type { Migration } from "./types.ts";

export const wrapped: Migration = {
  version: 72,
  name: "wrapped",
  statements: [
    `CREATE TABLE IF NOT EXISTS wrapped_editions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      year INTEGER NOT NULL UNIQUE,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'retracted')),
      computed_at TEXT NOT NULL,
      published_at TEXT,
      awards_json TEXT NOT NULL DEFAULT '[]'
    )`,
    `CREATE TABLE IF NOT EXISTS wrapped_stories (
      edition_id INTEGER NOT NULL REFERENCES wrapped_editions(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      story_json TEXT NOT NULL,
      archetype TEXT NOT NULL,
      fact_lines_json TEXT NOT NULL DEFAULT '[]',
      ai_verdict TEXT,
      verdict_edited INTEGER NOT NULL DEFAULT 0,
      first_seen_at TEXT,
      later_count INTEGER NOT NULL DEFAULT 0,
      last_slide INTEGER NOT NULL DEFAULT 0,
      finished_at TEXT,
      shared_at TEXT,
      candidates_json TEXT NOT NULL DEFAULT '[]',
      defaults_json TEXT NOT NULL DEFAULT '[]',
      added_json TEXT NOT NULL DEFAULT '[]',
      removed_json TEXT NOT NULL DEFAULT '[]',
      PRIMARY KEY (edition_id, user_id)
    )`,
    "CREATE INDEX IF NOT EXISTS wrapped_stories_user ON wrapped_stories(user_id)",
  ],
};

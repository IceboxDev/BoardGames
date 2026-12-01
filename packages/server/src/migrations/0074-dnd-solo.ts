// Migration 0074 — D&D Singleplayer (an AI Dungeon Master over preloaded adventures).
//
// Adventure packs: a module compiled into structured play data, edited as a DRAFT in the admin
// Adventure desk and PUBLISHED as immutable versions; runs pin the version they started on. Pack
// JSON holds commercial module content, so it lives only here (never in git).
//
// Runs are event-sourced: `start_json` + the ordered `dnd_solo_commands` rebuild the state exactly
// (core run/commands.ts replayRun); `state_json` is a snapshot cache at `state_seq`. A slow DM turn
// is a job row in `dnd_solo_turns` ("the row is the job"): it carries the agent's messages so far,
// so a deploy mid-turn resumes or fails cleanly at boot. `dnd_solo_memory` holds the chronicle
// summaries and companion/NPC notebooks; `dnd_solo_autosaves` are the rewind points.

import type { Migration } from "./types.ts";

export const dndSolo: Migration = {
  version: 74,
  name: "dnd_solo",
  statements: [
    `CREATE TABLE IF NOT EXISTS dnd_adventure_packs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      source_campaign_id TEXT,
      draft_json TEXT NOT NULL,
      problems_json TEXT NOT NULL DEFAULT '[]',
      compile_json TEXT NOT NULL DEFAULT '{}',
      latest_version INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL REFERENCES "user"(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS dnd_adventure_versions (
      pack_id TEXT NOT NULL REFERENCES dnd_adventure_packs(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      pack_json TEXT NOT NULL,
      published_by TEXT NOT NULL REFERENCES "user"(id),
      published_at TEXT NOT NULL,
      PRIMARY KEY (pack_id, version)
    )`,
    `CREATE TABLE IF NOT EXISTS dnd_solo_runs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      pack_id TEXT NOT NULL,
      pack_version INTEGER NOT NULL,
      start_json TEXT NOT NULL,
      state_json TEXT NOT NULL,
      state_seq INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('active', 'won', 'lost', 'abandoned')),
      title TEXT NOT NULL,
      spend_usd REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS dnd_solo_runs_user ON dnd_solo_runs(user_id, updated_at)",
    `CREATE TABLE IF NOT EXISTS dnd_solo_commands (
      run_id TEXT NOT NULL REFERENCES dnd_solo_runs(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      command_json TEXT NOT NULL,
      events_json TEXT NOT NULL,
      actor TEXT NOT NULL CHECK (actor IN ('player', 'dm', 'ai', 'companion')),
      turn_id TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (run_id, seq)
    )`,
    `CREATE TABLE IF NOT EXISTS dnd_solo_turns (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES dnd_solo_runs(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      seq_start INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('processing', 'awaiting-roll', 'done', 'error', 'cancelled')),
      input_json TEXT NOT NULL,
      messages_json TEXT NOT NULL DEFAULT '[]',
      narration TEXT NOT NULL DEFAULT '',
      speech_json TEXT NOT NULL DEFAULT '[]',
      suggestions_json TEXT NOT NULL DEFAULT '[]',
      pending_json TEXT,
      cost_usd REAL NOT NULL DEFAULT 0,
      call_ids_json TEXT NOT NULL DEFAULT '[]',
      error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS dnd_solo_turns_run ON dnd_solo_turns(run_id, created_at)",
    `CREATE TABLE IF NOT EXISTS dnd_solo_memory (
      run_id TEXT NOT NULL REFERENCES dnd_solo_runs(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('chronicle', 'npc', 'companion')),
      key TEXT NOT NULL,
      text TEXT NOT NULL,
      upto_seq INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (run_id, kind, key)
    )`,
    `CREATE TABLE IF NOT EXISTS dnd_solo_autosaves (
      run_id TEXT NOT NULL REFERENCES dnd_solo_runs(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      label TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (run_id, seq)
    )`,
  ],
};

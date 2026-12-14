// Migration 0080 — D&D Multiplayer: several people in one adventure run with the AI Dungeon Master.
//
// `dnd_solo_lobbies` is a party forming before the run exists: the host picks the adventure and
// options, friends join by invite code and pick heroes, the host starts — which creates the run
// (lobby.run_id). `dnd_solo_run_members` says who may open a run and which hero each plays (the
// owner is a member too). `dnd_solo_queue` holds what a member said while the DM was still
// speaking — at most one line per member — folded into the DM's next turn.

import type { Migration } from "./types.ts";

export const dndGroupRuns: Migration = {
  version: 80,
  name: "dnd_group_runs",
  statements: [
    `CREATE TABLE IF NOT EXISTS dnd_solo_lobbies (
      id TEXT PRIMARY KEY,
      host_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      invite_code TEXT NOT NULL UNIQUE,
      pack_id TEXT NOT NULL,
      options_json TEXT NOT NULL,
      seats_json TEXT NOT NULL DEFAULT '[]',
      companions_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL CHECK (status IN ('open', 'started', 'closed')),
      run_id TEXT REFERENCES dnd_solo_runs(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS dnd_solo_run_members (
      run_id TEXT NOT NULL REFERENCES dnd_solo_runs(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      unit_id TEXT,
      role TEXT NOT NULL CHECK (role IN ('host', 'player')),
      joined_at TEXT NOT NULL,
      PRIMARY KEY (run_id, user_id)
    )`,
    "CREATE INDEX IF NOT EXISTS dnd_solo_run_members_user ON dnd_solo_run_members(user_id)",
    `CREATE TABLE IF NOT EXISTS dnd_solo_queue (
      run_id TEXT NOT NULL REFERENCES dnd_solo_runs(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      unit_id TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (run_id, user_id)
    )`,
  ],
};

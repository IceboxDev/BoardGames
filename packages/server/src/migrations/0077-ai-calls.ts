// Migration 0077 — the AI ledger, kept.
//
// Every structured AI call (lib/ai/ledger.ts) was held only in memory — the
// last few hundred, gone at each deploy — so a production game's surprising
// move often couldn't be read back. Each call is now also written here in full
// (lib/ai/call-store.ts): its summary, the user prompt, the parsed answer and
// its meta (a game's seed, decision key, seat…). System prompts repeat on
// nearly every call of a feature, so they are stored once each, by hash.
// Rows older than the retention window (30 days by default) are pruned.

import type { Migration } from "./types.ts";

export const aiCalls: Migration = {
  version: 77,
  name: "ai_calls",
  statements: [
    `CREATE TABLE IF NOT EXISTS ai_call_systems (
      hash TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      first_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ai_calls (
      id TEXT PRIMARY KEY,
      at TEXT NOT NULL,
      feature TEXT NOT NULL,
      label TEXT NOT NULL,
      model TEXT NOT NULL,
      transport TEXT NOT NULL,
      ms INTEGER NOT NULL,
      ok INTEGER NOT NULL,
      error TEXT,
      attempts INTEGER NOT NULL,
      run_id TEXT,
      game TEXT,
      usage_json TEXT NOT NULL,
      meta_json TEXT,
      system_hash TEXT,
      user_text TEXT NOT NULL,
      output_json TEXT
    )`,
    "CREATE INDEX IF NOT EXISTS ai_calls_at ON ai_calls(at)",
    "CREATE INDEX IF NOT EXISTS ai_calls_feature_at ON ai_calls(feature, at)",
    "CREATE INDEX IF NOT EXISTS ai_calls_game_at ON ai_calls(game, at)",
  ],
};

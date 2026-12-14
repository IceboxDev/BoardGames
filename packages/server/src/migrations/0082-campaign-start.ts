// Migration 0082 — where a campaign starts.
//
// A campaign night's thread used to count every night of the game as one
// campaign, so a new D&D adventure months later read as "Session 3" of the
// old one. `campaign_start` lets an admin say so: 1 = this night starts a
// new campaign, 0 = it continues the last one, NULL — every existing row —
// = decide automatically (a long pause starts a new campaign). Schema-only.

import type { Migration } from "./types.ts";

export const campaignStart: Migration = {
  version: 82,
  name: "campaign_start",
  statements: ["ALTER TABLE locked_dates ADD COLUMN campaign_start INTEGER"],
};

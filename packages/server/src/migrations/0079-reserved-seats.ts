// Migration 0079 — a private night's invitee can have a seat saved for them.
//
// Private nights seated invitees first come, first served. The host can now
// mark some invitees as having a sure seat: `reserved_user_ids_json` lists
// them (a subset of `expected_user_ids_json`, never the host). Their seats are
// held while they haven't answered and go back to the first-come seats only
// if they decline; the others share what is left. NULL — every existing row —
// reads as nobody reserved, the old first-come rule. Schema-only.

import type { Migration } from "./types.ts";

export const reservedSeats: Migration = {
  version: 79,
  name: "reserved_seats",
  statements: ["ALTER TABLE locked_dates ADD COLUMN reserved_user_ids_json TEXT"],
};

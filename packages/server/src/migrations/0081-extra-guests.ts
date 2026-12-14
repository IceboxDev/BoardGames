// Migration 0081 — unnamed guests on an open night.
//
// A big night can bring many people with no account. Naming each as a guest
// stub is busywork; `extra_guests` is a bare count an admin sets ("+12") that
// widens the night's headcount, so the games up for voting fit the real
// group. NULL — every existing row — reads as 0. Schema-only.

import type { Migration } from "./types.ts";

export const extraGuests: Migration = {
  version: 81,
  name: "extra_guests",
  statements: ["ALTER TABLE locked_dates ADD COLUMN extra_guests INTEGER"],
};

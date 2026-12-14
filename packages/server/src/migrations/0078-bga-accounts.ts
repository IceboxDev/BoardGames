// Migration 0078 — members' Board Game Arena sign-ins, for Play on BGA.
//
// Our server signs in to BGA for a member once (lib/bga/client.ts) and keeps
// only BGA's session cookies, AES-256-GCM encrypted with BGA_COOKIE_KEY
// (lib/bga/crypto.ts) — never the password. When BGA ends the session the row
// is marked expired and the member signs in again.

import type { Migration } from "./types.ts";

export const bgaAccounts: Migration = {
  version: 78,
  name: "bga_accounts",
  statements: [
    `CREATE TABLE IF NOT EXISTS bga_accounts (
      user_id TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
      bga_user_id TEXT NOT NULL,
      bga_username TEXT NOT NULL,
      cookies_enc TEXT NOT NULL,
      linked_at TEXT NOT NULL,
      last_ok_at TEXT NOT NULL,
      expired INTEGER NOT NULL DEFAULT 0
    )`,
  ],
};

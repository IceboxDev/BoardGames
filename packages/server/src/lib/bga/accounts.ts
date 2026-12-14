// Members' BGA sign-ins (migration 0078): BGA's session cookies, encrypted.
// The password never reaches this file.

import { getDb } from "../../db.ts";
import { bgaCookieKey, openBgaCookies, sealBgaCookies } from "./crypto.ts";

export interface BgaAccount {
  bgaUserId: string;
  bgaUsername: string;
  /** Decrypted cookie header, for a BgaClient. */
  cookies: string;
  expired: boolean;
}

export async function loadBgaAccount(userId: string): Promise<BgaAccount | null> {
  const key = bgaCookieKey();
  if (!key) return null;
  const res = await getDb().execute({
    sql: "SELECT bga_user_id, bga_username, cookies_enc, expired FROM bga_accounts WHERE user_id = ?",
    args: [userId],
  });
  const row = res.rows[0];
  if (!row) return null;
  let cookies = "";
  try {
    cookies = openBgaCookies(String(row.cookies_enc), key);
  } catch {
    // Another key (rotated): the session is gone, sign in again.
    return {
      bgaUserId: String(row.bga_user_id),
      bgaUsername: String(row.bga_username),
      cookies: "",
      expired: true,
    };
  }
  return {
    bgaUserId: String(row.bga_user_id),
    bgaUsername: String(row.bga_username),
    cookies,
    expired: Number(row.expired) === 1,
  };
}

export async function saveBgaAccount(
  userId: string,
  account: { bgaUserId: string; bgaUsername: string; cookies: string },
): Promise<void> {
  const key = bgaCookieKey();
  if (!key) throw new Error("Play on BGA isn't configured (BGA_COOKIE_KEY)");
  const now = new Date().toISOString();
  await getDb().execute({
    sql: `INSERT INTO bga_accounts (user_id, bga_user_id, bga_username, cookies_enc, linked_at, last_ok_at, expired)
          VALUES (?, ?, ?, ?, ?, ?, 0)
          ON CONFLICT(user_id) DO UPDATE SET bga_user_id = excluded.bga_user_id,
            bga_username = excluded.bga_username, cookies_enc = excluded.cookies_enc,
            linked_at = excluded.linked_at, last_ok_at = excluded.last_ok_at, expired = 0`,
    args: [
      userId,
      account.bgaUserId,
      account.bgaUsername,
      sealBgaCookies(account.cookies, key),
      now,
      now,
    ],
  });
}

/** Keeps BGA's refreshed cookies after a working call. */
export async function touchBgaAccount(userId: string, cookies: string): Promise<void> {
  const key = bgaCookieKey();
  if (!key) return;
  await getDb().execute({
    sql: "UPDATE bga_accounts SET cookies_enc = ?, last_ok_at = ?, expired = 0 WHERE user_id = ?",
    args: [sealBgaCookies(cookies, key), new Date().toISOString(), userId],
  });
}

export async function markBgaAccountExpired(userId: string): Promise<void> {
  await getDb().execute({
    sql: "UPDATE bga_accounts SET expired = 1 WHERE user_id = ?",
    args: [userId],
  });
}

export async function deleteBgaAccount(userId: string): Promise<void> {
  await getDb().execute({ sql: "DELETE FROM bga_accounts WHERE user_id = ?", args: [userId] });
}

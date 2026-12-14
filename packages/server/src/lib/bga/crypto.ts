// Encryption for members' Board Game Arena session cookies (Play on BGA).
// AES-256-GCM with BGA_COOKIE_KEY (32 bytes, base64). Without the key the
// feature is off: nothing is stored and the routes say so.
//
// Format: "v1." + base64(iv (12) | tag (16) | ciphertext).

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const IV_BYTES = 12;
const TAG_BYTES = 16;

/** The key, or null when Play on BGA isn't configured. Throws on a malformed key. */
export function bgaCookieKey(env: NodeJS.ProcessEnv = process.env): Buffer | null {
  const raw = env.BGA_COOKIE_KEY?.trim();
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("BGA_COOKIE_KEY must be 32 bytes, base64-encoded");
  return key;
}

export function sealBgaCookies(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64")}`;
}

export function openBgaCookies(sealed: string, key: Buffer): string {
  if (!sealed.startsWith("v1.")) throw new Error("unknown BGA cookie format");
  const blob = Buffer.from(sealed.slice(3), "base64");
  const iv = blob.subarray(0, IV_BYTES);
  const tag = blob.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(blob.subarray(IV_BYTES + TAG_BYTES)),
    decipher.final(),
  ]).toString("utf8");
}

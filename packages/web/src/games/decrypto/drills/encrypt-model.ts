import type { EncryptDrillResponse } from "@boardgames/core/protocol";
import { type Drill, drillOrder } from "./model";

// Encrypt drills: the intercept drills' positions from the other side. The
// player sees their own four keywords, the public tape their team has already
// given away and this round's code, and writes the three clues; fixed AI
// readers take them as a game would — the teammate decoding with the
// keywords, an interceptor from the tape alone. The clues the AI really sent
// in that game show beside the result as a reference, not as the answer.
// Pure functions, no React.

/** Each answer costs two model reads: sessions are short. */
export const ENCRYPT_SESSION_SIZE = 5;

export interface EncryptResult {
  id: string;
  clues: string[];
  /** Per clue: did the teammate / the interceptor put it on its keyword? */
  decodeHits: boolean[];
  interceptHits: boolean[];
  decoded: boolean;
  intercepted: boolean;
}

/** How the readers took the player's clues for `drill`. */
export function scoreEncrypt(
  drill: Drill,
  clues: readonly string[],
  read: EncryptDrillResponse,
): EncryptResult {
  const decodeHits = drill.code.map((d, i) => read.decode.code[i] === d);
  const interceptHits = drill.code.map((d, i) => read.intercept.code[i] === d);
  return {
    id: drill.id,
    clues: [...clues],
    decodeHits,
    interceptHits,
    decoded: decodeHits.every(Boolean),
    intercepted: interceptHits.every(Boolean),
  };
}

/** The one line a result comes to: a clean transmission is decoded and not intercepted. */
export function encryptVerdict(r: EncryptResult): { text: string; good: boolean } {
  if (r.decoded && !r.intercepted)
    return { text: "Decoded — and the interceptor missed it", good: true };
  if (r.decoded) return { text: "Decoded — but intercepted too", good: false };
  if (r.intercepted)
    return { text: "Misread by your teammate, cracked by the interceptor", good: false };
  return { text: "Safe from the interceptor — but your teammate misread it", good: false };
}

export interface EncryptSummary {
  drills: number;
  /** Decoded and not intercepted: what a transmission is for. */
  clean: number;
  decoded: number;
  intercepted: number;
}

export function summarizeEncrypt(results: readonly EncryptResult[]): EncryptSummary {
  return {
    drills: results.length,
    clean: results.filter((r) => r.decoded && !r.intercepted).length,
    decoded: results.filter((r) => r.decoded).length,
    intercepted: results.filter((r) => r.intercepted).length,
  };
}

/** The drills an encrypt drill can use: a code to send and every keyword known. */
export function encryptDrills(drills: readonly Drill[]): Drill[] {
  return drills.filter(
    (d) => d.keywords !== null && d.keywords.length === 4 && d.code.length === 3,
  );
}

/** Its own stable order (a different seed from the intercept drills'), so the two don't track. */
export function encryptOrder(drills: readonly Drill[]): Drill[] {
  return drillOrder(encryptDrills(drills), 20261214);
}

// ── Progress (this browser only) ─────────────────────────────────────────

export interface EncryptProgress {
  /** Drill ids written in the current pass through the order. */
  seen: string[];
  played: number;
  clean: number;
}

const STORAGE_KEY = "decrypto-encrypt-drills-v1";
const EMPTY: EncryptProgress = { seen: [], played: 0, clean: 0 };

export function loadEncryptProgress(): EncryptProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const p = JSON.parse(raw) as Partial<EncryptProgress> | null;
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    return {
      seen: Array.isArray(p?.seen) ? p.seen.filter((s): s is string => typeof s === "string") : [],
      played: num(p?.played),
      clean: num(p?.clean),
    };
  } catch {
    return EMPTY;
  }
}

export function saveEncryptProgress(p: EncryptProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Private window / storage blocked: progress just isn't kept.
  }
}

export function recordEncrypt(p: EncryptProgress, r: EncryptResult): EncryptProgress {
  return {
    seen: p.seen.includes(r.id) ? p.seen : [...p.seen, r.id],
    played: p.played + 1,
    clean: p.clean + (r.decoded && !r.intercepted ? 1 : 0),
  };
}

/** The next drills not written yet; once fewer remain, the pass starts over. */
export function nextEncryptSession(
  order: readonly Drill[],
  p: EncryptProgress,
  size = ENCRYPT_SESSION_SIZE,
): { drills: Drill[]; progress: EncryptProgress } {
  const fresh = order.filter((d) => !p.seen.includes(d.id));
  if (fresh.length >= size) return { drills: fresh.slice(0, size), progress: p };
  const ids = new Set(fresh.map((d) => d.id));
  const top = order.filter((d) => !ids.has(d.id)).slice(0, size - fresh.length);
  return { drills: [...fresh, ...top], progress: { ...p, seen: [] } };
}

import { DECRYPTO_AI_MODELS } from "@boardgames/core/games/decrypto/ai/models";

// Intercept drills: one rival transmission from a real AI-vs-AI game. The
// player reads the rival's public tape and names the code; the answer shows
// the keywords and how the AI interceptors did on the same transmission.
// Pure functions, no React.

export type DrillDigit = 1 | 2 | 3 | 4;

export interface TapeLine {
  round: number;
  clue: string;
}

export interface DrillScore {
  /** How many times this tier intercepted this transmission (table + bench). */
  tries: number;
  /** …of which exactly right. */
  hits: number;
  /** Digits right, summed over the tries. */
  digits: number;
}

export interface Drill {
  id: string;
  round: number;
  /** The tier id that sent it. */
  sender: string;
  /** The rival's four keywords (revealed with the answer). */
  keywords: string[] | null;
  /** Per keyword digit 1–4, every earlier clue that meant it. */
  tape: TapeLine[][];
  clues: string[];
  code: number[];
  /** Per AI tier id, how it did intercepting this transmission. */
  ai: Partial<Record<string, DrillScore>>;
}

/** A guess in progress: one digit (or nothing yet) per clue. */
export type Guess = readonly (DrillDigit | null)[];

export const EMPTY_GUESS: Guess = [null, null, null];

export function isCompleteGuess(guess: Guess): guess is readonly DrillDigit[] {
  return guess.length === 3 && guess.every((d) => d !== null) && new Set(guess).size === 3;
}

/**
 * Tap digit `d` on clue `slot`: a digit means one keyword, so if another clue
 * held it, that clue is cleared. Tapping the digit a clue already has clears it.
 */
export function pickDigit(guess: Guess, slot: number, d: DrillDigit): Guess {
  if (guess[slot] === d) return guess.map((g, i) => (i === slot ? null : g));
  return guess.map((g, i) => (i === slot ? d : g === d ? null : g));
}

/** A typed digit fills the first empty clue; a digit already used is ignored. */
export function typeDigit(guess: Guess, d: DrillDigit): Guess {
  if (guess.includes(d)) return guess;
  const slot = guess.indexOf(null);
  return slot < 0 ? guess : guess.map((g, i) => (i === slot ? d : g));
}

/** Backspace clears the last filled clue. */
export function eraseDigit(guess: Guess): Guess {
  let slot = guess.length - 1;
  while (slot >= 0 && guess[slot] === null) slot--;
  return slot < 0 ? guess : guess.map((g, i) => (i === slot ? null : g));
}

export interface DrillResult {
  id: string;
  perClue: boolean[];
  digits: number;
  exact: boolean;
  /** The AIs' average over every try on this drill: exact share and digits right. */
  aiExact: number | null;
  aiDigits: number | null;
}

export function scoreDrill(drill: Drill, guess: readonly number[]): DrillResult {
  const perClue = drill.code.map((d, i) => guess[i] === d);
  const digits = perClue.filter(Boolean).length;
  const avg = aiAverage(drill);
  return {
    id: drill.id,
    perClue,
    digits,
    exact: digits === 3,
    aiExact: avg?.exact ?? null,
    aiDigits: avg?.digits ?? null,
  };
}

/** Every AI try on the drill pooled: share exactly right, mean digits right. */
export function aiAverage(drill: Drill): { exact: number; digits: number } | null {
  let tries = 0;
  let hits = 0;
  let digits = 0;
  for (const s of Object.values(drill.ai)) {
    if (!s) continue;
    tries += s.tries;
    hits += s.hits;
    digits += s.digits;
  }
  return tries ? { exact: hits / tries, digits: digits / tries } : null;
}

export function tierLabel(id: string): string {
  return DECRYPTO_AI_MODELS.find((m) => m.id === id)?.label ?? "AI";
}

export interface AiLine {
  id: string;
  label: string;
  tries: number;
  hits: number;
}

/** Strongest tier first: "Mastermind got this 3 of 4". */
export function aiLines(drill: Drill): AiLine[] {
  return DECRYPTO_AI_MODELS.map((m) => ({ m, s: drill.ai[m.id] }))
    .filter((x): x is { m: (typeof DECRYPTO_AI_MODELS)[number]; s: DrillScore } => !!x.s?.tries)
    .map(({ m, s }) => ({ id: m.id, label: m.label, tries: s.tries, hits: s.hits }))
    .reverse();
}

export function aiLineText({ label, tries, hits }: AiLine): string {
  if (tries === 1) return `${label} ${hits ? "cracked it" : "missed it"}`;
  if (hits === tries) return `${label} cracked it every time (${tries} of ${tries})`;
  if (hits === 0) return `${label} missed it every time (0 of ${tries})`;
  return `${label} got this ${hits} of ${tries}`;
}

export interface SessionSummary {
  drills: number;
  exact: number;
  digits: number;
  /** The AIs' expected exact codes and digits over the same drills. */
  aiExact: number;
  aiDigits: number;
}

export function summarize(results: readonly DrillResult[]): SessionSummary {
  // Every bundled drill has AI tries; a drill without any counts as 0 for them.
  return {
    drills: results.length,
    exact: results.filter((r) => r.exact).length,
    digits: results.reduce((n, r) => n + r.digits, 0),
    aiExact: results.reduce((n, r) => n + (r.aiExact ?? 0), 0),
    aiDigits: results.reduce((n, r) => n + (r.aiDigits ?? 0), 0),
  };
}

// ── Session order ────────────────────────────────────────────────────────

export const SESSION_SIZE = 10;

/** mulberry32 — a small seeded PRNG for the one fixed drill order. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every drill in one stable shuffled order (the same on every device). */
export function drillOrder(drills: readonly Drill[], seed = 20261126): Drill[] {
  const out = [...drills];
  const next = rng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j] as Drill, out[i] as Drill];
  }
  return out;
}

/**
 * The next session: the first `size` drills in the fixed order not seen yet.
 * Once fewer remain, the session is topped up from the start of the order
 * and `seen` starts over (`wrapped`).
 */
export function nextSession(
  order: readonly Drill[],
  seen: ReadonlySet<string>,
  size = SESSION_SIZE,
): { drills: Drill[]; wrapped: boolean } {
  const fresh = order.filter((d) => !seen.has(d.id));
  if (fresh.length >= size) return { drills: fresh.slice(0, size), wrapped: false };
  const ids = new Set(fresh.map((d) => d.id));
  const top = order.filter((d) => !ids.has(d.id)).slice(0, size - fresh.length);
  return { drills: [...fresh, ...top], wrapped: true };
}

// ── Progress (this browser only) ─────────────────────────────────────────

export interface DrillProgress {
  /** Drill ids seen in the current pass through the order. */
  seen: string[];
  /** Best exact codes in one session. */
  best: number;
  sessions: number;
  /** Lifetime totals. */
  played: number;
  exact: number;
}

const STORAGE_KEY = "decrypto-drills-v1";
const EMPTY_PROGRESS: DrillProgress = { seen: [], best: 0, sessions: 0, played: 0, exact: 0 };

export function loadProgress(): DrillProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    const p = JSON.parse(raw) as Partial<DrillProgress> | null;
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    return {
      seen: Array.isArray(p?.seen) ? p.seen.filter((s): s is string => typeof s === "string") : [],
      best: num(p?.best),
      sessions: num(p?.sessions),
      played: num(p?.played),
      exact: num(p?.exact),
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function saveProgress(p: DrillProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Private window / storage blocked: progress just isn't kept.
  }
}

/** Fold one finished drill into the progress (the drill counts as seen). */
export function recordDrill(p: DrillProgress, r: DrillResult): DrillProgress {
  return {
    ...p,
    seen: p.seen.includes(r.id) ? p.seen : [...p.seen, r.id],
    played: p.played + 1,
    exact: p.exact + (r.exact ? 1 : 0),
  };
}

/**
 * Start a session: the next drills, and the progress with `seen` cleared when
 * the pass through the order wrapped (the leftovers are seen again in this session).
 */
export function startSession(
  order: readonly Drill[],
  p: DrillProgress,
): { drills: Drill[]; progress: DrillProgress } {
  const { drills, wrapped } = nextSession(order, new Set(p.seen));
  return { drills, progress: wrapped ? { ...p, seen: [] } : p };
}

/** Fold a finished session in. */
export function recordSession(p: DrillProgress, s: SessionSummary): DrillProgress {
  return { ...p, sessions: p.sessions + 1, best: Math.max(p.best, s.exact) };
}

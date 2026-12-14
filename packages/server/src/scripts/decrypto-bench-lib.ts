// What every Decrypto bench shares (2026-12-13, after the review that found
// the 11-22/11-23 numbers unrecorded and partly contaminated):
//   - arms: a tier string plus flags, parsed and refused up front (unknown
//     flags, two names for one config), with a hash of everything that
//     changes play — the flags, the behaviour env, the models they resolve to;
//   - run meta written into every row (git sha + dirty flag and diff hash,
//     models, DECRYPTO_* env), so no comparison is reconstructed by hand;
//   - void games: a game where any transmission is the keyless stand-in
//     ("signal 2.1") measured the outage, not the arm;
//   - frozen interception items with ids and a held-out split.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { GuessInput } from "@boardgames/core/games/decrypto/ai/agent";
import type { GuessNote } from "@boardgames/core/games/decrypto/notes";
import {
  type DecryptoContext,
  type Digit,
  INTERCEPTOR_MAX_ROUNDS,
} from "@boardgames/core/games/decrypto/types";
import { researchData } from "@boardgames/core/lib/research";
import { modelForTier, tierOf } from "../games/decrypto-agent.ts";
import {
  armModelsOf,
  codeChance,
  guessFlagsOf,
  keywordFlagsOf,
  normalizeRow,
  peopleModels,
  unknownFlags,
  variantOf,
} from "../games/decrypto-mastermind.ts";
import { tierModel } from "../lib/ai";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Stable JSON: keys sorted, undefined dropped — the same config always hashes the same. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.entries(v)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`)
      .join(",")}}`;
  return JSON.stringify(v);
}

/** The env that changes what an arm plays: models, the AI profile, every DECRYPTO_ switch but the call cap. */
export function behaviourEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env)
      .filter(([k, v]) => v !== undefined && /^DECRYPTO_|^AI_PROFILE$/.test(k))
      .filter(([k]) => k !== "DECRYPTO_AI_CONCURRENCY")
      .sort(([x], [y]) => x.localeCompare(y)) as [string, string][],
  );
}

/** "decrypto-expert:fable#2" → the tier string the code plays ("#n" marks a replica). */
export const playedAs = (arm: string) => arm.split("#")[0] ?? arm;

/** The models an arm's calls run on, as resolved now. */
export function armModels(arm: string) {
  const tier = playedAs(arm);
  const pinned = armModelsOf(tier);
  return {
    main: modelForTier(tier),
    smart: pinned.smart ?? tierModel("DECRYPTO_MODEL_EXPERT", "smart"),
    balanced: pinned.balanced ?? tierModel("DECRYPTO_MASTER_BALANCED", "balanced"),
  };
}

/**
 * The hash of what an arm PLAYS — its tier, parsed search switches, guess
 * switches and resolved models, plus the behaviour env — not of its name, so
 * "x:base" and "x" (or flags in another order) hash the same.
 */
export function armHash(arm: string, extra: Record<string, unknown> = {}): string {
  const tier = playedAs(arm);
  const v = variantOf(tier);
  return sha(
    stable({
      base: tierOf(tier),
      search: { ...v, lenses: [...v.lenses].sort() },
      guess: guessFlagsOf(tier),
      // Only when set, so every arm hashed before the tiebreak switches keeps its hash.
      ...(keywordFlagsOf(tier).length ? { keywords: keywordFlagsOf(tier) } : {}),
      models: armModels(arm),
      env: behaviourEnv(),
      ...extra,
    }),
  ).slice(0, 12);
}

export interface Arm {
  name: string;
  tier: string;
  hash: string;
}

/**
 * Every arm parsed up front: unknown flags refused (they used to become
 * silently ignored "lenses"), and two names with one config refused unless
 * they are replicas ("x#2") — a replica pair is the noise floor.
 */
export function parseArms(names: readonly string[], extra: Record<string, unknown> = {}): Arm[] {
  if (process.env.DECRYPTO_BENCH_VARIANTS !== "1" && names.some((n) => playedAs(n).includes(":")))
    throw new Error("arm flags need DECRYPTO_BENCH_VARIANTS=1");
  const arms = names.map((name) => {
    const tier = playedAs(name);
    const bad = unknownFlags(tier);
    if (bad.length > 0) throw new Error(`arm ${name}: unknown flags ${bad.join(", ")}`);
    return { name, tier, hash: armHash(name, extra) };
  });
  for (const a of arms)
    for (const b of arms)
      if (a !== b && a.hash === b.hash && playedAs(a.name) !== playedAs(b.name))
        throw new Error(`arms ${a.name} and ${b.name} are one config (${a.hash})`);
  const dup = arms.find((a, i) => arms.findIndex((b) => b.name === a.name) !== i);
  if (dup) throw new Error(`arm ${dup.name} listed twice`);
  return arms;
}

const git = (...a: string[]) => {
  try {
    return execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};

/** Where and how a run was made: written into every row. */
export function runMeta() {
  const root = git("rev-parse", "--show-toplevel");
  const paths = [
    "packages/core/src/games/decrypto",
    "packages/server/src/games",
    "packages/server/src/scripts",
    "packages/server/src/lib/ai",
  ];
  const dirty = root ? git("-C", root, "status", "--porcelain", "--", ...paths) : "";
  return {
    sha: git("rev-parse", "--short=12", "HEAD") || "unknown",
    /** Uncommitted changes under the AI and bench code: the sha alone doesn't say what ran. */
    dirty: dirty.length > 0,
    dirtyHash: dirty ? sha(git("-C", root, "diff", "HEAD", "--", ...paths)).slice(0, 12) : null,
    startedAt: new Date().toISOString(),
    people: peopleModels(),
    env: behaviourEnv(),
  };
}

// ---------------------------------------------------------------------------
// Games
// ---------------------------------------------------------------------------

/** The keyless stand-in's clue (core fallback.ts): never a real clue. */
export const STAND_IN_CLUE = /^signal \d+\.\d+$/;

export interface BenchTx {
  round: number;
  team: 0 | 1;
  tier: string;
  code: string;
  clues: string[] | null;
  decode: string | null;
  intercept: string | null;
  expect?: unknown;
}

export interface BenchGame {
  label: string;
  seed: number;
  white?: string;
  black?: string;
  reason?: string;
  rounds?: number;
  void?: boolean;
  keywords?: string[][];
  transcript?: BenchTx[];
}

export function standInTransmission(tx: Pick<BenchTx, "clues">): boolean {
  return (tx.clues ?? []).some((c) => STAND_IN_CLUE.test(c));
}

/** A game that measured an outage: marked void, or any transmission the stand-in's. */
export function isVoidGame(g: {
  void?: boolean;
  transcript?: readonly Pick<BenchTx, "clues">[];
}): boolean {
  return g.void === true || (g.transcript ?? []).some(standInTransmission);
}

export function readGames(): BenchGame[] {
  return readFileSync(researchData("decrypto", "games.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as BenchGame);
}

// ---------------------------------------------------------------------------
// Frozen interception items
// ---------------------------------------------------------------------------

export interface FrozenItem {
  /** `${label}-${seed}-${team}-${round}-${clue|clue|clue}` — the key the 11-23 rows used. */
  id: string;
  round: number;
  code: string;
  clues: [string, string, string];
  /** The team's public table before this round. */
  table: { round: number; clue: string; digit: Digit }[];
  /** Who wrote the clues, and whether that search left a trace (false = a one-call clue). */
  encryptor: string;
  searched: boolean;
  /** "tune" (benches decide on these) or "holdout" (checked once a decision is made). */
  split: "tune" | "holdout";
}

export interface ItemSet {
  version: string;
  createdAt: string;
  note: string;
  items: FrozenItem[];
}

export const itemKey = (g: BenchGame, tx: BenchTx) =>
  `${g.label}-${g.seed}-${tx.team}-${tx.round}-${(tx.clues ?? []).join("|")}`;

/** Every interceptable transmission in the bench games (round 2+, a full table before it, not void). */
export function eligibleItems(games: readonly BenchGame[], holdoutShare = 0.25): FrozenItem[] {
  const seen = new Set<string>();
  const out: FrozenItem[] = [];
  for (const g of games) {
    if (isVoidGame(g)) continue;
    for (const tx of g.transcript ?? []) {
      if (tx.round < 2 || !tx.clues || tx.clues.length !== 3) continue;
      const before = (g.transcript ?? []).filter((t) => t.team === tx.team && t.round < tx.round);
      if (before.some((t) => !t.clues)) continue;
      const id = itemKey(g, tx);
      if (seen.has(id)) continue;
      seen.add(id);
      const h = Number.parseInt(sha(id).slice(0, 8), 16) / 0xffffffff;
      out.push({
        id,
        round: tx.round,
        code: tx.code,
        clues: tx.clues as [string, string, string],
        table: before.flatMap((t) =>
          (t.clues ?? []).map((clue, i) => ({
            round: t.round,
            clue,
            digit: Number(t.code[i]) as Digit,
          })),
        ),
        encryptor: tx.tier,
        searched: tx.expect !== undefined,
        split: h < holdoutShare ? "holdout" : "tune",
      });
    }
  }
  return out;
}

export function itemSetPath(version: string): string {
  return researchData("decrypto", `intercept-items-${version}.json`);
}

export function loadItemSet(version: string): ItemSet {
  return JSON.parse(readFileSync(itemSetPath(version), "utf8")) as ItemSet;
}

export function guessInputOf(item: FrozenItem, tier: string): GuessInput {
  return {
    model: tier,
    purpose: "intercept",
    keywords: null,
    currentClues: item.clues,
    targetRevealedClues: item.table,
    pastDecodeMistakes: [],
    round: item.round,
  };
}

// ---------------------------------------------------------------------------
// Leak-bench judges
// ---------------------------------------------------------------------------

/**
 * A judge's probability of the TRUE code, from its note's per-clue chances
 * (Mastermind judges keep them; a one-call judge doesn't → null, and the
 * table falls back to its hit). Continuous, so it varies less than a 0/1 hit.
 */
export function trueCodeChance(note: GuessNote | null, code: readonly number[]): number | null {
  const rows = note?.picks.map((p) => p.chances);
  if (!rows || rows.length !== 3 || rows.some((r) => !r)) return null;
  const table = rows.map((r) => normalizeRow(r as number[])) as [
    ReturnType<typeof normalizeRow>,
    ReturnType<typeof normalizeRow>,
    ReturnType<typeof normalizeRow>,
  ];
  return +codeChance(table, code).toFixed(4);
}

export interface JudgeRead {
  tier: string;
  guess: string;
  hit: boolean;
  /** The judge's chance of the true code (null = it kept no chances). */
  p: number | null;
}

/** A row's soft leak: each judge's chance of the true code, its hit where it kept none. */
export function softLeak(judges: readonly JudgeRead[]): number | null {
  if (judges.length === 0) return null;
  return judges.reduce((a, j) => a + (j.p ?? (j.hit ? 1 : 0)), 0) / judges.length;
}

// ---------------------------------------------------------------------------
// Trajectory bench (Interceptor variant)
// ---------------------------------------------------------------------------

/** A game the interceptor never beat scores one more than the last round. */
export const SURVIVED_ALL = INTERCEPTOR_MAX_ROUNDS + 1;

export interface TrajectoryRow {
  label: string;
  seed: number;
  arm: string;
  hash?: string;
  interceptor: string;
  /** The round the interceptor took its second token; SURVIVED_ALL if it never did. */
  survived: number;
  /** Round of the interceptor's first interception (null = none). */
  firstInterception: number | null;
  /** Per round played: [intercepted, miscommunicated]. */
  byRound: [boolean, boolean][];
  void?: boolean;
}

/** What one finished Interceptor-variant game scores. */
export function scoreGame(ctx: DecryptoContext): Pick<
  TrajectoryRow,
  "survived" | "firstInterception" | "byRound"
> & {
  reason: string | undefined;
} {
  const byRound: [boolean, boolean][] = [];
  let firstInterception: number | null = null;
  for (const r of ctx.history) {
    const tx = r.transmissions.find((t) => t.team === 0);
    if (!tx?.resolved) continue;
    byRound.push([tx.resolved.intercepted, tx.resolved.miscommunicated]);
    if (tx.resolved.intercepted && firstInterception === null) firstInterception = r.round;
  }
  const lost = ctx.result?.winner === 1;
  return {
    survived: lost ? (ctx.result?.rounds ?? byRound.length) : SURVIVED_ALL,
    firstInterception,
    byRound,
    reason: ctx.result?.reason,
  };
}

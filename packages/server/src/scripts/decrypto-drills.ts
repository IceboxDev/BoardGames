// Intercept drills: real rival transmissions from the whole-game bench's
// transcripts (research/decrypto/data/games.jsonl), each with the team's
// public tape before that round, the three clues, the true code and keywords,
// and how the AI interceptors did on it — the rival at the table that game
// plus every interception bench run on the same item (intercepts.jsonl, bare
// tier ids only; bench variants are left out). Free: reads files, calls no
// model. Deterministic: the same inputs always write the same module.
//
//   cd packages/server
//   pnpm exec tsx src/scripts/decrypto-drills.ts [--count=120]
//
// Writes packages/web/src/games/decrypto/drills/drills.generated.ts.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { researchData } from "@boardgames/core/lib/research";
import { isVoidGame } from "./decrypto-bench-lib.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../../..");
const BENCH = researchData("decrypto");
const OUT = resolve(ROOT, "packages/web/src/games/decrypto/drills/drills.generated.ts");
const count = Number(process.argv.find((a) => a.startsWith("--count="))?.split("=")[1] ?? 120);

const TIERS = ["decrypto-medium", "decrypto-hard", "decrypto-expert"] as const;
type Tier = (typeof TIERS)[number];
const isTier = (id: unknown): id is Tier => TIERS.includes(id as Tier);

/** Share of the drills per round (rare rounds are taken first, so they get theirs). */
const ROUND_SHARE: Record<number, number> = {
  2: 0.32,
  3: 0.33,
  4: 0.22,
  5: 0.11,
  6: 0.02,
  7: 0.02,
};
/** At most this many drills from one keyword set, never two of the same round. */
const PER_KEYWORDS = 2;

interface TxLine {
  round: number;
  team: 0 | 1;
  tier: string;
  code: string;
  clues: [string, string, string] | null;
  intercept: string | null;
}

interface Game {
  seed: number;
  label: string;
  keywords?: [string[], string[]];
  transcript?: TxLine[];
}

interface Score {
  tries: number;
  hits: number;
  digits: number;
}

interface Candidate {
  key: string;
  round: number;
  clues: [string, string, string];
  code: [number, number, number];
  keywords: string[] | null;
  sender: string;
  tape: { round: number; clue: string }[][];
  ai: Partial<Record<Tier, Score>>;
}

/** FNV-1a: a stable order that doesn't follow the file's. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

const lines = (file: string) =>
  readFileSync(resolve(BENCH, file), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as unknown);

// Bench results per item key (the key `decrypto-intercepts.ts` writes).
const bench = new Map<string, Partial<Record<Tier, Score>>>();
for (const row of lines("intercepts.jsonl") as {
  item: string;
  variant: string;
  hit: boolean;
  digits: number;
}[]) {
  if (!isTier(row.variant)) continue;
  const scores = bench.get(row.item) ?? {};
  const s = scores[row.variant] ?? { tries: 0, hits: 0, digits: 0 };
  s.tries++;
  if (row.hit) s.hits++;
  s.digits += row.digits;
  scores[row.variant] = s;
  bench.set(row.item, scores);
}

const triples = new Map<string, Candidate>();
const tries = (c: Candidate) => Object.values(c.ai).reduce((n, s) => n + (s?.tries ?? 0), 0);
const hits = (c: Candidate) => Object.values(c.ai).reduce((n, s) => n + (s?.hits ?? 0), 0);
for (const g of lines("games.jsonl") as Game[]) {
  // A game a stand-in played ("signal 2.1" clues, an outage) teaches nothing.
  if (isVoidGame(g)) continue;
  const transcript = g.transcript ?? [];
  for (const tx of transcript) {
    if (tx.round < 2 || !tx.clues) continue;
    const before = transcript.filter((t) => t.team === tx.team && t.round < tx.round);
    if (before.some((t) => !t.clues)) continue;
    const code = tx.code.split("").map(Number) as [number, number, number];
    const tape: { round: number; clue: string }[][] = [[], [], [], []];
    for (const t of before) {
      (t.clues ?? []).forEach((clue, i) => {
        tape[Number(t.code[i]) - 1]?.push({ round: t.round, clue });
      });
    }
    const benchKey = `${g.label}-${g.seed}-${tx.team}-${tx.round}-${tx.clues.join("|")}`;
    const ai: Partial<Record<Tier, Score>> = structuredClone(bench.get(benchKey) ?? {});
    const rival = transcript.find((t) => t.round === tx.round && t.team !== tx.team)?.tier;
    if (tx.intercept && isTier(rival)) {
      const s = ai[rival] ?? { tries: 0, hits: 0, digits: 0 };
      const guess = tx.intercept.split("").map(Number);
      const digits = guess.filter((d, i) => d === code[i]).length;
      s.tries++;
      s.digits += digits;
      if (digits === 3) s.hits++;
      ai[rival] = s;
    }
    const candidate: Candidate = {
      key: benchKey,
      round: tx.round,
      clues: tx.clues,
      code,
      keywords: g.keywords?.[tx.team] ?? null,
      sender: tx.tier.split(":")[0] ?? tx.tier,
      tape,
      ai,
    };
    // Identical clue triples are one drill: keep the one the AIs tried most.
    const triple = tx.clues.map((c) => c.toLowerCase()).join("|");
    const prev = triples.get(triple);
    if (!prev || tries(candidate) > tries(prev)) triples.set(triple, candidate);
  }
}

const pool = [...triples.values()].filter((c) => tries(c) > 0);
const chosen: Candidate[] = [];
const byKeywords = new Map<string, Set<number>>();
const rounds = [...new Set(pool.map((c) => c.round))].sort((a, b) => b - a);
for (const round of rounds) {
  const quota = Math.round(count * (ROUND_SHARE[round] ?? 0));
  const remaining = rounds.filter((r) => r < round).length === 0;
  const want = remaining ? count - chosen.length : quota;
  // Half the drills stumped some AI at least once, half every AI cracked —
  // a mix of hard and fair ones. Within each, bench-tried items first (more
  // AI evidence), then a stable shuffle.
  const ranked = pool
    .filter((c) => c.round === round)
    .sort((a, b) => tries(b) - tries(a) || hash(a.key) - hash(b.key));
  const stumped = ranked.filter((c) => hits(c) < tries(c));
  const cracked = ranked.filter((c) => hits(c) === tries(c));
  const inRound = Array.from({ length: Math.max(stumped.length, cracked.length) }, (_, i) => [
    stumped[i],
    cracked[i],
  ])
    .flat()
    .filter((c): c is Candidate => c !== undefined);
  let taken = 0;
  for (const c of inRound) {
    if (taken >= want) break;
    const kw = c.keywords?.join("|") ?? c.key;
    const used = byKeywords.get(kw) ?? new Set<number>();
    if (used.size >= PER_KEYWORDS || used.has(round)) continue;
    used.add(round);
    byKeywords.set(kw, used);
    chosen.push(c);
    taken++;
  }
}
chosen.sort((a, b) => a.round - b.round || hash(a.key) - hash(b.key));

const drills = chosen.map((c) => ({
  id: hash(c.key).toString(36).padStart(7, "0"),
  round: c.round,
  sender: c.sender,
  keywords: c.keywords,
  tape: c.tape,
  clues: c.clues,
  code: c.code,
  ai: Object.fromEntries(TIERS.filter((t) => c.ai[t]).map((t) => [t, c.ai[t]])),
}));
if (new Set(drills.map((d) => d.id)).size !== drills.length) throw new Error("drill id collision");

writeFileSync(
  OUT,
  `// Generated by \`packages/server/src/scripts/decrypto-drills.ts\` — do not edit by hand.\n` +
    `// Source: research/decrypto/data/games.jsonl + intercepts.jsonl (AI-vs-AI bench games).\n` +
    `import type { Drill } from "./model";\n\n` +
    `export const DRILLS: readonly Drill[] = ${JSON.stringify(drills)};\n`,
);
execFileSync(resolve(ROOT, "node_modules/.bin/biome"), ["format", "--write", OUT], {
  cwd: ROOT,
  stdio: "inherit",
});
const perRound = new Map<number, number>();
for (const d of drills) perRound.set(d.round, (perRound.get(d.round) ?? 0) + 1);
const rates = chosen.map((c) => hits(c) / tries(c));
console.log(
  `AI exact rate: mean ${(rates.reduce((a, b) => a + b, 0) / rates.length).toFixed(2)},`,
  `always ${rates.filter((r) => r === 1).length}, never ${rates.filter((r) => r === 0).length}`,
);
console.log(
  `${drills.length} drills from ${pool.length} candidates; per round`,
  Object.fromEntries(perRound),
);

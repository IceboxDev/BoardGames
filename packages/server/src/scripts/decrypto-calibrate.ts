// Offline and free: how right are the Mastermind search's estimates? Reads
// the whole-game bench's transcripts (research/decrypto/data/games.jsonl),
// takes every Mastermind transmission from round 2 on and compares the
// search's interception and decode estimates with what really happened.
// Fits isotonic maps (blocks of ≥ 25) for interception and decode on EVEN seeds and scores it on ODD
// seeds (Brier, log loss) against the raw estimate.
//
//   cd packages/server
//   pnpm exec tsx src/scripts/decrypto-calibrate.ts            # report
//   pnpm exec tsx src/scripts/decrypto-calibrate.ts --write    # + games/decrypto-calibration.generated.ts
//
// The estimate fitted is the one BEFORE the play-out pulled it: newer rows
// carry it (`expect.estimate`); for older rows it is recovered from the
// blend (intercept = (estimate·w + hits) / (w + tries), w = 1 for every
// variant except deep/trust, which are left out).
//
// Also prints the own side: how often the Mastermind's teammate misread it,
// and whether those misses came from searches or from fallbacks.

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { provenanceComment, researchData } from "@boardgames/core/lib/research";
import {
  brier,
  interpolate,
  isotonic,
  knotsOf,
  logLoss,
  mergeSmall,
  type Observation,
} from "../games/decrypto-calibration.ts";
import { isVoidGame } from "./decrypto-bench-lib.ts";

const GAMES = researchData("decrypto", "games.jsonl");
const OUT = resolve(import.meta.dirname, "../games/decrypto-calibration.generated.ts");
const write = process.argv.includes("--write");

interface Expect {
  decode: number;
  intercept: number;
  exposure: number;
  played: string[];
  estimate?: { decode: number; intercept: number };
}
interface Tx {
  round: number;
  team: 0 | 1;
  tier: string;
  code: string;
  clues: string[] | null;
  decode: string | null;
  intercept: string | null;
  expect?: Expect;
}
interface Game {
  label: string;
  seed: number;
  transcript?: Tx[];
  void?: boolean;
}

/** "a/b/c d1/1 i0/2" → its clues and hit counts. */
export function parsePlayed(
  s: string,
): { clues: string; dh: number; dt: number; ih: number; it: number } | null {
  const m = /^(.*) d(\d+)\/(\d+) i(\d+)\/(\d+)$/.exec(s);
  if (!m?.[1]) return null;
  return { clues: m[1], dh: +(m[2] ?? 0), dt: +(m[3] ?? 0), ih: +(m[4] ?? 0), it: +(m[5] ?? 0) };
}

/** The estimate before the blend, or null when it can't be told. */
function preBlend(tx: Tx, which: "decode" | "intercept"): number | null {
  const e = tx.expect;
  if (!e) return null;
  if (e.estimate) return e.estimate[which];
  if (/:(.*)(deep|trust)/.test(tx.tier)) return null;
  const mine = (e.played ?? [])
    .map(parsePlayed)
    .find((p) => p && p.clues === (tx.clues ?? []).join("/"));
  if (!mine) return e[which]; // never played: the estimate is the reader's own
  const hits = which === "decode" ? mine.dh : mine.ih;
  const tries = which === "decode" ? mine.dt : mine.it;
  const est = e[which] * (1 + tries) - hits;
  return Math.min(1, Math.max(0, est));
}

const games: Game[] = readFileSync(GAMES, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l) as Game)
  // Stand-in games measured an outage ("signal 2.1" clues): 24 of the v1 games.
  .filter((g) => !isVoidGame(g));

const train: Observation[] = [];
const test: Observation[] = [];
const decodeTrain: Observation[] = [];
const decodeTest: Observation[] = [];
let own = { sent: 0, missed: 0, searched: 0, searchedMissed: 0, fallback: 0, fallbackMissed: 0 };
const misses: string[] = [];
for (const g of games) {
  for (const tx of g.transcript ?? []) {
    if (!tx.tier.startsWith("decrypto-expert") || !tx.clues) continue;
    const decoded = tx.decode === tx.code;
    own = {
      ...own,
      sent: own.sent + 1,
      missed: own.missed + (decoded ? 0 : 1),
      searched: own.searched + (tx.expect ? 1 : 0),
      searchedMissed: own.searchedMissed + (tx.expect && !decoded ? 1 : 0),
      fallback: own.fallback + (tx.expect ? 0 : 1),
      fallbackMissed: own.fallbackMissed + (!tx.expect && !decoded ? 1 : 0),
    };
    if (!decoded && misses.length < 12) {
      misses.push(
        `  ${g.label} ${g.seed} r${tx.round} ${tx.code}→${tx.decode ?? "-"} [${tx.clues.join(" / ")}]${tx.expect ? ` est ${tx.expect.decode.toFixed(2)}` : " (fallback)"}`,
      );
    }
    const d = preBlend(tx, "decode");
    // Only AI teammates decode in these games (the --people runs say so in their label).
    if (d !== null && !g.label.startsWith("p"))
      (g.seed % 2 === 0 ? decodeTrain : decodeTest).push({ x: d, y: decoded ? 1 : 0 });
    if (tx.round < 2) continue;
    const x = preBlend(tx, "intercept");
    if (x === null) continue;
    const o: Observation = { x, y: tx.intercept === tx.code ? 1 : 0 };
    (g.seed % 2 === 0 ? train : test).push(o);
  }
}

const pct = (x: number) => `${Math.round(100 * x)}%`;
function bins(obs: readonly Observation[]): string {
  const edges = [0, 0.1, 0.2, 0.3, 0.4, 0.6, 0.8, 1.0001];
  const rows: string[] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const lo = edges[i] ?? 0;
    const hi = edges[i + 1] ?? 1;
    const inBin = obs.filter((o) => o.x >= lo && o.x < hi);
    if (inBin.length === 0) continue;
    const real = inBin.reduce((s, o) => s + o.y, 0) / inBin.length;
    const est = inBin.reduce((s, o) => s + o.x, 0) / inBin.length;
    rows.push(
      `  ${pct(lo).padStart(4)}–${pct(Math.min(1, hi)).padEnd(5)} n ${String(inBin.length).padStart(4)}  est ${pct(est).padStart(4)}  real ${pct(real).padStart(4)}`,
    );
  }
  return rows.join("\n");
}

/** No knot rests on fewer transmissions than this. */
const MIN_BLOCK = 25;
const knots = knotsOf(mergeSmall(isotonic(train), MIN_BLOCK));
const decodeKnots = knotsOf(mergeSmall(isotonic(decodeTrain), MIN_BLOCK));
const raw = (x: number) => x;
const fitted = (x: number) => interpolate(knots, x);
const fittedDecode = (x: number) => interpolate(decodeKnots, x);
const decodeObs = [...decodeTrain, ...decodeTest];

console.log(
  `Interception, Mastermind transmissions from round 2 (train ${train.length}, test ${test.length})`,
);
console.log(bins([...train, ...test]));
console.log("\nHeld out (odd seeds):");
console.log(
  `  Brier  raw ${brier(test, raw).toFixed(4)}  fitted ${brier(test, fitted).toFixed(4)}\n` +
    `  logloss raw ${logLoss(test, raw).toFixed(4)}  fitted ${logLoss(test, fitted).toFixed(4)}`,
);
console.log(
  `\nKnots (${knots.length}): ${knots.map(([x, y]) => `${x.toFixed(3)}→${y.toFixed(2)}`).join("  ")}`,
);

console.log(
  `\nDecode (own side, AI teammate), Mastermind transmissions (train ${decodeTrain.length}, test ${decodeTest.length}):`,
);
console.log(bins(decodeObs));
console.log(
  `  held out: Brier raw ${brier(decodeTest, raw).toFixed(4)} fitted ${brier(decodeTest, fittedDecode).toFixed(4)}` +
    `; knots ${decodeKnots.map(([x, y]) => `${x.toFixed(3)}→${y.toFixed(2)}`).join("  ")}`,
);
console.log(
  `\nOwn side: ${own.sent} sent, ${own.missed} misread (${pct(own.missed / Math.max(1, own.sent))})` +
    ` — searched ${own.searchedMissed}/${own.searched} (${pct(own.searchedMissed / Math.max(1, own.searched))}),` +
    ` fallback ${own.fallbackMissed}/${own.fallback} (${pct(own.fallbackMissed / Math.max(1, own.fallback))})`,
);
console.log(misses.join("\n"));

if (write) {
  const body = `${provenanceComment([GAMES])}
// Written by src/scripts/decrypto-calibrate.ts --write: isotonic fit of real
// interceptions on the Mastermind search's own estimate, even seeds (n ${train.length});
// held out on odd seeds (n ${test.length}): Brier ${brier(test, raw).toFixed(4)} raw → ${brier(test, fitted).toFixed(4)} fitted.
export const INTERCEPT_KNOTS: readonly (readonly [number, number])[] = [
${knots.map(([x, y]) => `  [${x.toFixed(4)}, ${y.toFixed(4)}],`).join("\n")}
];
// Decode by an AI teammate, same fit (n ${decodeTrain.length}; held out ${decodeTest.length}:
// Brier ${brier(decodeTest, raw).toFixed(4)} raw → ${brier(decodeTest, fittedDecode).toFixed(4)} fitted).
export const DECODE_KNOTS: readonly (readonly [number, number])[] = [
${decodeKnots.map(([x, y]) => `  [${x.toFixed(4)}, ${y.toFixed(4)}],`).join("\n")}
];
`;
  writeFileSync(OUT, body);
  console.log(`\nwrote ${OUT}`);
}

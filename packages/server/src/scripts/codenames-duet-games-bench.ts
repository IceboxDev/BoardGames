// Whole-game Duet bench: both seats one AI tier (clue-giver and guesser), the
// game played by the rules from a seed to its end, arms paired by seed. Arm
// names and what they mean: `codenames-duet-arms.ts` (e.g. pace, bold,
// bold-read, bold-fit, bold#2 = a replica of bold for the noise floor).
//
// Every row records the arm's resolved config and its hash, the git sha and
// whether the AI/bench code was dirty, the models, and — per guess — the
// guesser's whole list with confidences and the key odds of every listed word
// (`guesses`), per clue the giver's candidates (`clueNotes`), so stop and pick
// rules can be scored offline (`codenames-duet-calibrate.ts`) at no cost.
// A label + arm never mixes configs: a run whose config hash differs from the
// rows already there is refused.
//
//   cd packages/server
//   pnpm exec tsx src/scripts/codenames-duet-games-bench.ts --yes --label=g1 --games=60   # BILLS
//   pnpm exec tsx src/scripts/codenames-duet-games-bench.ts --table --label=g1 --base=pace --vs=bold
//   pnpm exec tsx src/scripts/codenames-duet-games-bench.ts --summary --label=g1 --arms=bold
//   --tier=codenames-hard --from=1000 (first seed) --parallel=6 --arms=old,pace --tokens=9
//   --sprt      stop the run once the SPRT on base/vs decides (H1: vs wins 70 % of discordant games)
//   --fit=<model.json>   the fitted pick model for "fit" arms
//   --keep-void          count games an AI stand-in played (default: void)
//
// A game where any call fell back to the stand-in (provider outage, deadline)
// did not measure the arm: it is VOID — left out of tables and summaries, and
// played again (once more in the same run, else by the next run of the same
// command). 2026-12-04 p9n: a 20-minute connect-timeout outage made 13 games
// stand-in games and 12 of them losses.

import "../env.ts";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CodenamesAiModel } from "@boardgames/core/games/codenames/ai/models";
import { createDuet } from "@boardgames/core/games/codenames-duet/rules";
import {
  assassinExposure,
  parseArms,
  playOut,
  quietPipe,
  runMeta,
  sprt,
  straightWinsFor,
} from "./codenames-duet-arms.ts";

quietPipe();
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, "../../../../scratch/bench/codenames/duet-games.jsonl");
const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const label = flag("label") ?? "duet-games";
const games = Number(flag("games") ?? 40);
const from = Number(flag("from") ?? 1000);
const parallel = Number(flag("parallel") ?? 6);
const TIER = (flag("tier") ?? "codenames-hard") as CodenamesAiModel;
const ARMS = (flag("arms") ?? "old,pace").split(",");
const BASE = flag("base") ?? ARMS[0] ?? "old";
const VS = flag("vs") ?? ARMS[1] ?? "pace";
/**
 * `--base` / `--vs` may name another label's arm, `label:arm` (f6:bold v
 * f7:bold — the same seeds played in two runs), paired by seed like one label's arms.
 */
const ref = (s: string) => {
  const at = s.indexOf(":");
  return at < 0 ? { label, arm: s } : { label: s.slice(0, at), arm: s.slice(at + 1) };
};
const TOKENS = Number(flag("tokens") ?? 9);
const FIT = flag("fit");
const KEEP_VOID = args.includes("--keep-void");

// ---------------------------------------------------------------------------
// Scoring (paired by seed)
// ---------------------------------------------------------------------------

type Played = Awaited<ReturnType<typeof playOut>>;
/**
 * A row: v2 rows carry `hash`, `config`, `meta`, `tokens`; rows written before
 * 2026-12-04 (v1) have none of it and their config can't be told — their arm
 * names were also set by process globals (see `codenames-duet-arms.ts`).
 */
type Row = {
  label: string;
  seed: number;
  arm: string;
  v?: number;
  hash?: string;
} & Partial<Played> &
  Pick<Played, "won" | "found" | "tokensLeft" | "assassin" | "reason" | "clues" | "usd">;

/** A game the stand-in played part of: it measured the fallback, not the arm. */
const isVoid = (r: Row) => !KEEP_VOID && (r.standIns ?? 0) > 0;

/** The label's countable rows: void games dropped, the newest row per seed and arm. */
function load(l: string): Row[] {
  if (!existsSync(OUT)) return [];
  const rows = readFileSync(OUT, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((x) => JSON.parse(x) as Row)
    .filter((r) => r.label === l);
  const kept = new Map<string, Row>();
  let voided = 0;
  for (const r of rows) {
    if (isVoid(r)) voided++;
    else kept.set(`${r.seed}:${r.arm}`, r);
  }
  if (voided > 0 && !loadNoted.has(l)) {
    loadNoted.add(l);
    console.log(`${voided} void game(s) left out (a stand-in played; --keep-void counts them)`);
  }
  return [...kept.values()];
}
const loadNoted = new Set<string>();

/** Every config hash an arm's rows were made with ("v1" = unknown). More than one = mixed rows. */
function hashesOf(rows: Row[], arm: string) {
  return [...new Set(rows.filter((r) => r.arm === arm).map((r) => r.hash ?? "v1"))];
}

function warnMixed(rows: Row[], arms: string[]) {
  for (const arm of arms) {
    const h = hashesOf(rows, arm);
    if (h.length > 1)
      console.log(`WARNING ${arm}: rows from ${h.length} configs (${h.join(", ")})`);
    else if (h[0] === "v1")
      console.log(`WARNING ${arm}: v1 rows — config not recorded, may be contaminated by globals`);
  }
}

/** Two-sided p of a paired t statistic (Student t via the incomplete beta). */
function pValue(t: number, df: number): number {
  if (t === 0) return 1;
  const x = df / (df + t * t);
  const a = df / 2;
  const b = 0.5;
  const lg = (z: number): number => {
    const c = [
      0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
      -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
      1.5056327351493116e-7,
    ];
    if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lg(1 - z);
    const zz = z - 1;
    let s = c[0] ?? 1;
    for (let i = 1; i < 9; i++) s += (c[i] ?? 0) / (zz + i);
    const tt = zz + 7.5;
    return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(tt) - tt + Math.log(s);
  };
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b - (lg(a) + lg(b) - lg(a + b))) / a;
  let f = 1;
  let c = 1;
  let d = 0;
  for (let i = 0; i <= 300; i++) {
    const m = Math.floor(i / 2);
    const num =
      i === 0
        ? 1
        : i % 2 === 0
          ? (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m))
          : -((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 + num * d;
    d = Math.abs(d) < 1e-30 ? 1e-30 : 1 / d;
    c = 1 + num / c;
    c = Math.abs(c) < 1e-30 ? 1e-30 : c;
    f *= c * d;
    if (Math.abs(1 - c * d) < 1e-12) break;
  }
  return Math.min(1, front * (f - 1));
}

/** One side's rows (its label, its arm), by seed. */
function sideOf(s: string) {
  const { label: l, arm } = ref(s);
  return new Map(
    load(l)
      .filter((r) => r.arm === arm)
      .map((r) => [r.seed, r] as const),
  );
}

/** BASE and VS rows of one seed, for every seed both played. */
function pairsOf() {
  const base = sideOf(BASE);
  const vs = sideOf(VS);
  return [...base]
    .map(([seed, a]) => [a, vs.get(seed)] as const)
    .filter((p): p is readonly [Row, Row] => !!p[1]);
}

/** Games one arm won and the other lost: VS better / BASE better. */
function discordant(pairs: readonly (readonly [Row, Row])[]) {
  return {
    better: pairs.filter(([a, b]) => b.won && !a.won).length,
    worse: pairs.filter(([a, b]) => a.won && !b.won).length,
  };
}

function table() {
  for (const side of [BASE, VS]) {
    const { label: l, arm } = ref(side);
    warnMixed(load(l), [arm]);
  }
  const pairs = pairsOf();
  console.log(
    `${pairs.length} paired games: ${ref(BASE).label}:${ref(BASE).arm} v ${ref(VS).label}:${ref(VS).arm}`,
  );
  if (pairs.length === 0) return;
  const metrics: [string, (r: Row) => number | undefined][] = [
    ["won %", (r) => (r.won ? 100 : 0)],
    ["agents found", (r) => r.found],
    ["found before sudden death", (r) => r.foundBeforeSd],
    ["tokens left", (r) => r.tokensLeft],
    ["assassin %", (r) => (r.assassin ? 100 : 0)],
    // Continuous risk: separates arms long before their assassin counts do.
    [
      "assassin exposure ×100",
      (r) => {
        const e = assassinExposure(r.guesses);
        return e === undefined ? undefined : 100 * e;
      },
    ],
    [
      "reached sudden death %",
      (r) => (r.guesses ? (r.guesses.some((g) => g.sd) ? 100 : 0) : undefined),
    ],
    ["clues given", (r) => r.clues],
    ["stand-ins per game", (r) => r.standIns],
    ["$ per game", (r) => r.usd],
  ];
  console.log(
    `metric                     ${BASE.padStart(8)} ${VS.padStart(8)}     Δ        t       p      n`,
  );
  for (const [name, f] of metrics) {
    // Only pairs where both rows have the metric: v1 rows lack the newer fields.
    const both = pairs
      .map(([a, b]) => [f(a), f(b)] as const)
      .filter((x): x is readonly [number, number] => x[0] !== undefined && x[1] !== undefined);
    const n = both.length;
    if (n === 0) {
      console.log(`${name.padEnd(26)} (not recorded)`);
      continue;
    }
    const d = both.map(([a, b]) => b - a);
    const m = d.reduce((s, x) => s + x, 0) / n;
    const sd = Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, n - 1));
    const t = sd > 0 ? m / (sd / Math.sqrt(n)) : 0;
    const mean = (i: 0 | 1) => both.reduce((s, x) => s + x[i], 0) / n;
    console.log(
      [
        name.padEnd(26),
        mean(0).toFixed(2).padStart(8),
        mean(1).toFixed(2).padStart(8),
        `${m >= 0 ? "+" : ""}${m.toFixed(2)}`.padStart(8),
        t.toFixed(2).padStart(8),
        (sd > 0 ? pValue(t, n - 1) : 1).toFixed(4).padStart(8),
        String(n).padStart(6),
      ].join(" "),
    );
  }
  const { better, worse } = discordant(pairs);
  const test = sprt(better, worse);
  console.log(
    `discordant games: ${VS} won ${better}, ${BASE} won ${worse}; SPRT (H1 ${VS} wins 70 % of them) LLR ${test.llr.toFixed(2)} in [${test.lower.toFixed(2)}, ${test.upper.toFixed(2)}] → ${test.decision}`,
  );
}

/** Clopper–Pearson upper bound on the loss rate (95 %, two-sided), by bisection on the binomial tail. */
function lossUpperBound(n: number, k: number) {
  const tail = (p: number) => {
    let sum = 0;
    let term = (1 - p) ** n;
    for (let i = 0; i <= k; i++) {
      sum += term;
      term *= ((n - i) / (i + 1)) * (p / (1 - p));
    }
    return sum;
  };
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (tail(mid) > 0.025) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** One arm alone: wins, why it lost, the exact bound on its loss rate, and the bar for "always wins". */
function summary(arm: string) {
  const all = load(label);
  warnMixed(all, [arm]);
  const rows = all.filter((r) => r.arm === arm);
  const won = rows.filter((r) => r.won).length;
  const reasons = new Map<string, number>();
  for (const r of rows) if (!r.won) reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1);
  const n = rows.length;
  let streak = 0;
  for (const r of [...rows].sort((a, b) => a.seed - b.seed)) streak = r.won ? streak + 1 : 0;
  console.log(
    `${arm}: won ${won}/${n} (${((100 * won) / Math.max(1, n)).toFixed(1)} %), losses ${[...reasons].map(([r, c]) => `${r} ${c}`).join(", ") || "none"}; 95 % upper bound on the loss rate ${(100 * lossUpperBound(n, n - won)).toFixed(1)} %; current streak ${streak} (under 5 % losses needs ${straightWinsFor(0.05)} straight, under 1 % ${straightWinsFor(0.01)})`,
  );
}

if (args.includes("--summary")) {
  for (const arm of ARMS) summary(arm);
} else if (args.includes("--table")) {
  table();
} else {
  const arms = parseArms(ARMS, TIER, TOKENS, FIT);
  const existing = load(label);
  for (const a of arms) {
    const h = hashesOf(existing, a.name);
    if (h.length > 0 && (h.length > 1 || h[0] !== a.hash))
      throw new Error(
        `label ${label} already has ${a.name} rows from config ${h.join(", ")}, this run is ${a.hash}: use a new label or arm name`,
      );
  }
  for (const a of arms) console.log(`${a.name} ${a.hash} ${JSON.stringify(a.config)}`);
  if (!args.includes("--yes")) {
    console.log(`${games} seeds × arms ${ARMS.join(",")} (add --yes; it bills the model)`);
  } else {
    const meta = runMeta(TIER);
    if (meta.dirty)
      console.log(`note: AI/bench code is dirty (${meta.dirtyHash}) — recorded in every row`);
    const done = new Set(existing.map((r) => `${r.seed}:${r.arm}`));
    const queue = Array.from({ length: games }, (_, i) => from + i).flatMap((seed) =>
      arms.filter((a) => !done.has(`${seed}:${a.name}`)).map((arm) => ({ seed, arm, tries: 0 })),
    );
    const sequential = args.includes("--sprt");
    let stopped = false;
    await Promise.all(
      Array.from({ length: parallel }, async () => {
        for (let job = queue.shift(); job && !stopped; job = queue.shift()) {
          const { seed, arm, tries } = job;
          try {
            const r = await playOut(
              createDuet({
                seed,
                ai: [TIER, TIER],
                language: "en",
                timerTokens: TOKENS,
                clueTimerSec: 0,
                guessTimerSec: 0,
              }),
              arm.config,
              TIER,
            );
            const row = {
              v: 2,
              label,
              seed,
              arm: arm.name,
              hash: arm.hash,
              tokens: TOKENS,
              config: arm.config,
              meta,
              finishedAt: new Date().toISOString(),
              ...r,
            };
            appendFileSync(OUT, `${JSON.stringify(row)}\n`);
            console.log(
              `${seed} ${arm.name.padEnd(4)} ${r.standIns > 0 && !KEEP_VOID ? "VOID" : r.won ? "WON " : "lost"} found ${r.found} (pre-SD ${r.foundBeforeSd}) clues ${r.sizes} stand-ins ${r.standIns} $${r.usd.toFixed(3)}`,
            );
            if (r.standIns > 0 && !KEEP_VOID && tries < 1)
              queue.push({ seed, arm, tries: tries + 1 });
            if (sequential) {
              const { better, worse } = discordant(pairsOf());
              const test = sprt(better, worse);
              if (test.decision !== "continue") {
                console.log(`SPRT decided (${better}/${worse}): ${test.decision} — stopping`);
                stopped = true;
                queue.length = 0;
              }
            }
          } catch (err) {
            console.error(`${seed} ${arm.name} failed:`, err);
          }
        }
      }),
    );
    table();
  }
}

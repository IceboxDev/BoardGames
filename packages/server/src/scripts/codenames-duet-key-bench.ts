// Duet guesser bench: does the guesser's own key side help it guess?
//
// In Duet every player sees their own side of the key, and the two sides are
// linked (`codenames-duet/key-odds.ts`). Positions are seeded mid-game boards
// (agents found and bystanders shown on both sides, across the timer); each
// gets one clue (the Analyst's, cached so both arms read the same clue), then
// the live operative path (`guessWith`, the tier's own profile) guesses it in
// two arms, paired per position:
//   blind — the guess input without `ownKey` (the guesser before 2026-12-03)
//   key   — the input as the machine builds it: own side + the odds it implies,
//           in the prompt and as the own-assassin veto (both, as shipped)
//   veto / prompt — one half each (`GuessProfile.duetKey`)
// A turn's value is the timer race's win chance after it (`duetTable`), as in
// the stop bench; also agents found and how the turn ended.
//
//   cd packages/server
//   pnpm exec tsx src/scripts/codenames-duet-key-bench.ts                 # list positions
//   pnpm exec tsx src/scripts/codenames-duet-key-bench.ts --yes --label=k1   # BILLS the model
//   pnpm exec tsx src/scripts/codenames-duet-key-bench.ts --table --label=k1
//   --tier=codenames-expert (guesser) --samples=2 --seeds=… --parallel=4 --arms=blind,key

import "../env.ts";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { GuessInput } from "@boardgames/core/games/codenames/ai/agent";
import type { CodenamesAiModel } from "@boardgames/core/games/codenames/ai/models";
import { duetTable } from "@boardgames/core/games/codenames/ai/stop-rule";
import type { Clue } from "@boardgames/core/games/codenames/clue-rules";
import {
  buildDuetClueInput,
  buildDuetGuessInput,
} from "@boardgames/core/games/codenames-duet/machine";
import {
  agentsFound,
  agentsLeftOn,
  applyClue,
  applyEndTurn,
  applyGuess,
  createDuet,
  entryOn,
  judgedSide,
  partnerOf,
} from "@boardgames/core/games/codenames-duet/rules";
import type { DuetState } from "@boardgames/core/games/codenames-duet/types";
import { guessWith, llmCodenamesAgent, profileOf } from "../games/codenames-agent.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(HERE, "../../../../scratch/bench/codenames");
const OUT = resolve(OUT_DIR, "duet-key.jsonl");
const CLUES = resolve(OUT_DIR, "duet-key-clues.json");
const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const label = flag("label") ?? "key";
const samples = Math.max(1, Number(flag("samples") ?? 2));
const parallel = Number(flag("parallel") ?? 4);
const CLUE_TIER = "codenames-hard" as const;
const GUESS_TIER = (flag("tier") ?? "codenames-expert") as CodenamesAiModel;
const ARMS = (flag("arms") ?? "blind,key").split(",") as Arm[];
const SEEDS = flag("seeds")?.split(",").map(Number) ?? [11, 22, 33, 44, 55, 66, 77, 88];
/** [tokens left, distinct agents left]. */
const STATES: [number, number][] = [
  [8, 13],
  [7, 11],
  [6, 10],
  [5, 8],
  [4, 7],
  [3, 5],
  [2, 4],
];

type Kind = "own" | "bystander" | "assassin";
type Arm = "blind" | "key" | "veto" | "prompt";

interface Position {
  id: string;
  state: DuetState;
}

/**
 * A setup turn: the guesser finds `n` of the giver's agents and, every other
 * turn, then touches one of the giver's bystanders — so positions carry
 * bystander marks on both sides, as real games do.
 */
function setupTurn(s: DuetState, n: number, turn: number): DuetState {
  const giver = s.giver;
  const guesser = partnerOf(giver);
  let t = applyClue(s, giver, { word: `zq${"x".repeat(turn + 1)}`, count: Math.max(1, n) });
  const side = judgedSide(t);
  const of = (entry: "agent" | "bystander") =>
    t.words.map((_, i) => i).filter((i) => !t.found[i] && entryOn(t, side, i) === entry);
  for (const card of of("agent").slice(0, n)) {
    if (t.phase !== "guessing") break;
    t = applyGuess(t, guesser, card);
  }
  if (t.phase === "guessing" && turn % 2 === 1) {
    const by = of("bystander").find((i) => !t.bystanders[side][i]);
    if (by !== undefined) t = applyGuess(t, guesser, by);
  }
  if (t.phase === "guessing") t = applyEndTurn(t, guesser);
  return t;
}

function position(seed: number, tokens: number, agentsLeft: number): Position | null {
  let s = createDuet({
    seed,
    ai: [CLUE_TIER, GUESS_TIER],
    language: "en",
    timerTokens: 9,
    clueTimerSec: 0,
    guessTimerSec: 0,
  });
  const turns = 9 - tokens;
  for (let turn = 0; turn < turns; turn++) {
    if (s.phase !== "clue") return null;
    const left = 15 - agentsFound(s) - agentsLeft;
    const n = Math.max(0, Math.ceil(left / (turns - turn)));
    s = setupTurn(s, Math.min(n, agentsLeftOn(s, s.giver)), turn);
  }
  if (s.phase !== "clue" || s.tokens !== tokens) return null;
  if (15 - agentsFound(s) !== agentsLeft) return null;
  if (agentsLeftOn(s, s.giver) === 0) return null;
  return { id: `${seed}-t${tokens}a${agentsLeft}`, state: s };
}

function positions(): Position[] {
  return SEEDS.flatMap((seed) =>
    STATES.map(([t, a]) => position(seed, t, a)).filter((p): p is Position => p !== null),
  );
}

type ClueCache = Record<string, Clue>;

function readClues(): ClueCache {
  return existsSync(CLUES) ? (JSON.parse(readFileSync(CLUES, "utf8")) as ClueCache) : {};
}

const clueCache = readClues();

async function clueFor(p: Position) {
  const cached = clueCache[p.id];
  if (cached) return cached;
  const clue = await llmCodenamesAgent.giveClue({
    ...buildDuetClueInput(p.state),
    model: CLUE_TIER,
  });
  const entry: Clue = { word: clue.word, count: clue.count };
  // Re-read before writing: parallel workers each add their own.
  const all = { ...readClues(), [p.id]: entry };
  clueCache[p.id] = entry;
  writeFileSync(CLUES, `${JSON.stringify(all, null, 1)}\n`);
  return entry;
}

function armInput(gi: GuessInput, arm: Arm): GuessInput {
  if (arm === "key") return gi;
  const { ownKey: _ownKey, ...blind } = gi;
  return blind;
}

async function bench(p: Position) {
  const clue = await clueFor(p);
  const s = applyClue(p.state, p.state.giver, clue);
  const gi = buildDuetGuessInput(s);
  const side = judgedSide(s);
  const kindOf = (card: number): Kind => {
    const e = entryOn(s, side, card);
    return e === "agent" ? "own" : e;
  };
  const profile = profileOf(GUESS_TIER);
  const runs = await Promise.all(
    ARMS.flatMap((arm) =>
      Array.from({ length: samples }, async () => {
        const g = await guessWith(armInput(gi, arm), {
          ...profile,
          duetKey: arm === "prompt" ? "prompt" : arm === "veto" ? "veto" : "both",
        });
        return {
          arm,
          kinds: g.picks.map(kindOf),
          standIn: g.standIn === true,
          usd: g.cost?.usd ?? 0,
        };
      }),
    ),
  );
  const row = {
    label,
    tier: GUESS_TIER,
    id: p.id,
    clue: `${clue.word.toUpperCase()} ${clue.count}`,
    sideLeft: gi.agentsLeft,
    totalLeft: gi.totalAgentsLeft ?? gi.agentsLeft,
    tokens: gi.turnsLeft ?? 0,
    runs,
    at: new Date().toISOString(),
  };
  appendFileSync(OUT, `${JSON.stringify(row)}\n`);
  const short = (ks: Kind[]) => ks.map((k) => (k === "own" ? "o" : k[0])).join("") || "-";
  console.log(
    `${p.id.padEnd(11)} ${row.clue.padEnd(16)} ${ARMS.map(
      (a) =>
        `${a} [${runs
          .filter((r) => r.arm === a)
          .map((r) => short(r.kinds))
          .join(" ")}]`,
    ).join("  ")}`,
  );
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

type Row = {
  label: string;
  id: string;
  clue: string;
  sideLeft: number;
  totalLeft: number;
  tokens: number;
  runs: { arm: Arm; kinds: Kind[]; standIn: boolean; usd: number }[];
};

const TABLE = duetTable(2);

function turnValue(kinds: Kind[], r: Row) {
  let left = r.totalLeft;
  let found = 0;
  for (const k of kinds) {
    if (k === "own") {
      left--;
      found++;
      if (left === 0) return { w: 1, found, ass: 0, bys: 0 };
      continue;
    }
    if (k === "assassin") return { w: 0, found, ass: 1, bys: 0 };
    return { w: TABLE(left, r.tokens - 1), found, ass: 0, bys: 1 };
  }
  return { w: TABLE(left, r.tokens - 1), found, ass: 0, bys: 0 };
}

/** Two-sided p from a t statistic (normal approximation past ~30 pairs; Student t below). */
function pValue(t: number, df: number): number {
  // Student t CDF via the regularised incomplete beta (continued fraction).
  const x = df / (df + t * t);
  const a = df / 2;
  const b = 0.5;
  const lbeta = lgamma(a) + lgamma(b) - lgamma(a + b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b - lbeta) / a;
  let f = 1;
  let c = 1;
  let d = 0;
  for (let i = 0; i <= 200; i++) {
    const m = Math.floor(i / 2);
    let num: number;
    if (i === 0) num = 1;
    else if (i % 2 === 0) num = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    else num = -((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 + num * d;
    d = Math.abs(d) < 1e-30 ? 1e-30 : d;
    d = 1 / d;
    c = 1 + num / c;
    c = Math.abs(c) < 1e-30 ? 1e-30 : c;
    const cd = c * d;
    f *= cd;
    if (Math.abs(1 - cd) < 1e-12) break;
  }
  return Math.min(1, front * (f - 1));
}

function lgamma(z: number): number {
  const g = 7;
  const coef = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  const zz = z - 1;
  let x = coef[0] ?? 1;
  for (let i = 1; i < g + 2; i++) x += (coef[i] ?? 0) / (zz + i);
  const t = zz + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(x);
}

function paired(d: number[]) {
  const n = d.length;
  const m = d.reduce((s, x) => s + x, 0) / n;
  const sd = Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, n - 1));
  const t = sd > 0 ? m / (sd / Math.sqrt(n)) : 0;
  return { m, t, p: sd > 0 ? pValue(t, n - 1) : 1 };
}

function load(l: string): Row[] {
  if (!existsSync(OUT)) return [];
  return readFileSync(OUT, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((x) => JSON.parse(x) as Row)
    .filter((r) => r.label === l);
}

function table() {
  const rows = load(label);
  if (rows.length === 0) return console.log("No results yet.");
  const metrics = ["w", "found", "ass", "bys"] as const;
  const NAMES = {
    w: "race win chance",
    found: "agents found",
    ass: "assassin",
    bys: "ended on bystander",
  };
  const per = (arm: Arm) =>
    rows.map((r) => {
      const vs = r.runs.filter((x) => x.arm === arm).map((x) => turnValue(x.kinds, r));
      const avg = (k: (typeof metrics)[number]) =>
        vs.reduce((s, v) => s + v[k], 0) / Math.max(1, vs.length);
      return Object.fromEntries(metrics.map((k) => [k, avg(k)])) as Record<
        (typeof metrics)[number],
        number
      >;
    });
  const arms = [...new Set(rows.flatMap((r) => r.runs.map((x) => x.arm)))];
  const runs = rows.flatMap((r) => r.runs);
  const blind = per("blind");
  const usd = (a: Arm) => runs.filter((x) => x.arm === a).reduce((s, x) => s + x.usd, 0);
  console.log(`${rows.length} positions, label ${label}`);
  for (const arm of arms) {
    if (arm === "blind") continue;
    const other = per(arm);
    const stand = runs.filter((x) => x.arm === arm && x.standIn).length;
    console.log(
      `\n${arm} v blind (stand-ins ${stand}; cost $${usd(arm).toFixed(2)} v $${usd("blind").toFixed(2)})`,
    );
    console.log("metric              blind     arm      Δ (arm − blind)   t       p");
    for (const k of metrics) {
      const mean = (xs: typeof blind) => xs.reduce((s, x) => s + x[k], 0) / xs.length;
      const d = paired(other.map((x, i) => x[k] - (blind[i]?.[k] ?? 0)));
      const scale = k === "found" ? 1 : 100;
      const unit = k === "found" ? "" : "%";
      console.log(
        [
          NAMES[k].padEnd(19),
          `${(scale * mean(blind)).toFixed(2)}${unit}`.padStart(8),
          `${(scale * mean(other)).toFixed(2)}${unit}`.padStart(9),
          `${d.m >= 0 ? "+" : ""}${(scale * d.m).toFixed(2)}${unit}`.padStart(12),
          d.t.toFixed(2).padStart(10),
          d.p.toFixed(4).padStart(8),
        ].join(" "),
      );
    }
  }
}

if (args.includes("--table")) {
  table();
} else {
  const list = positions();
  if (!args.includes("--yes")) {
    console.log(`${list.length} positions (add --yes to run; it bills the model):`);
    console.log(list.map((p) => p.id).join(" "));
  } else {
    mkdirSync(OUT_DIR, { recursive: true });
    const done = new Set(load(label).map((r) => r.id));
    const queue = list.filter((p) => !done.has(p.id));
    await Promise.all(
      Array.from({ length: parallel }, async () => {
        for (let p = queue.shift(); p; p = queue.shift()) {
          await bench(p).catch((err: unknown) => console.error(`${p.id} failed:`, err));
        }
      }),
    );
    table();
  }
}

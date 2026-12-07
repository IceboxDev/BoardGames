// Duet guesser bench on PEOPLE's clues: the clues the AI partner really has to
// read. Every clue a person gave in a production Duet game (exported once,
// read-only, to scratch/bench/codenames/duet-prod-games.json — scratch is not
// in git) is rebuilt as its position (the game replayed by the rules up to
// that clue); the AI guesser then guesses it from the person's partner's seat
// in several arms, paired per position, scored against the real key:
//   blind    — the guess input without its own key side (before 2026-12-03)
//   veto     — own key used only to drop a doubtful own-assassin word (shipped)
//   duet     — veto + the Duet operative playbook, no number cap (`duetPlaybook`)
// Metric as the other Duet benches: the timer race's win chance after the
// turn (`duetTable`), plus agents found and how the turn ended.
//
//   cd packages/server
//   pnpm exec tsx src/scripts/codenames-duet-people-bench.ts                     # list
//   pnpm exec tsx src/scripts/codenames-duet-people-bench.ts --yes --label=p1      # BILLS
//   pnpm exec tsx src/scripts/codenames-duet-people-bench.ts --table --label=p1 [--base=blind]
//   --tier=codenames-expert --samples=3 --arms=blind,veto,duet --parallel=4

import "../env.ts";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { GuessInput } from "@boardgames/core/games/codenames/ai/agent";
import type { CodenamesAiModel } from "@boardgames/core/games/codenames/ai/models";
import { duetTable } from "@boardgames/core/games/codenames/ai/stop-rule";
import { buildDuetGuessInput } from "@boardgames/core/games/codenames-duet/machine";
import {
  type DuetReplayLog,
  DuetReplayLogSchema,
} from "@boardgames/core/games/codenames-duet/record";
import {
  applyClue,
  applyEndTurn,
  applyGuess,
  applyTimeout,
  createDuet,
  entryOn,
  judgedSide,
} from "@boardgames/core/games/codenames-duet/rules";
import type { DuetState } from "@boardgames/core/games/codenames-duet/types";
import { type GuessProfile, guessWith, profileOf } from "../games/codenames-agent.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(HERE, "../../../../scratch/bench/codenames");
const GAMES = resolve(OUT_DIR, "duet-prod-games.json");
const OUT = resolve(OUT_DIR, "duet-people.jsonl");
const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const label = flag("label") ?? "people";
const samples = Math.max(1, Number(flag("samples") ?? 3));
const parallel = Number(flag("parallel") ?? 4);
const GUESS_TIER = (flag("tier") ?? "codenames-expert") as CodenamesAiModel;
const ARMS = (flag("arms") ?? "blind,veto,duet").split(",") as Arm[];

type Kind = "own" | "bystander" | "assassin";
type Arm = "blind" | "veto" | "duet";

interface Position {
  id: string;
  state: DuetState;
  /** What the person who really guessed it found. */
  person: Kind[];
}

/** The game rebuilt by the rules from its log, up to (not into) turn `upTo`. */
function replay(log: DuetReplayLog, upTo: number): DuetState {
  const first = log.turns[0]?.giver ?? 0;
  let s = createDuet({
    seed: log.seed,
    ai: [null, null],
    language: log.language,
    timerTokens: log.tokensTotal,
    ...(log.mistakesTotal !== undefined ? { mistakes: log.mistakesTotal } : {}),
    clueTimerSec: 0,
    guessTimerSec: 0,
  });
  s = {
    ...s,
    words: [...log.words],
    key: log.key.map((p) => [p[0], p[1]] as [(typeof p)[0], (typeof p)[1]]),
    giver: first,
    turns: [{ giver: first, clue: null, guesses: [], end: null }],
  };
  for (const t of log.turns.slice(0, upTo)) {
    if (t.giver === null) throw new Error("sudden death");
    if (!t.clue) {
      s = applyTimeout(s);
      continue;
    }
    s = applyClue(s, t.giver, t.clue);
    for (const g of t.guesses) s = applyGuess(s, g.by, g.card);
    if (s.phase === "guessing")
      s = t.end === "guess-timeout" ? applyTimeout(s) : applyEndTurn(s, 1 - t.giver);
  }
  return s;
}

function positions(): Position[] {
  if (!existsSync(GAMES)) throw new Error(`export the games to ${GAMES} first`);
  const games = JSON.parse(readFileSync(GAMES, "utf8")) as { id: number; log: unknown }[];
  const out: Position[] = [];
  for (const g of games) {
    const parsed = DuetReplayLogSchema.safeParse(g.log);
    if (!parsed.success) continue;
    const log = parsed.data;
    log.turns.forEach((t, i) => {
      if (t.giver === null || !t.clue || log.ai[t.giver] !== null) return;
      try {
        const before = replay(log, i);
        if (before.phase !== "clue" || before.giver !== t.giver) return;
        const state = applyClue(before, t.giver, t.clue);
        const side = judgedSide(state);
        const person = t.guesses.map((x) => {
          const e = entryOn(state, side, x.card);
          return e === "agent" ? ("own" as const) : e;
        });
        out.push({ id: `${g.id}-${i + 1}`, state, person });
      } catch {
        // A game the rules can't rebuild (an old format) is skipped.
      }
    });
  }
  return out;
}

function armInput(gi: GuessInput, arm: Arm): GuessInput {
  if (arm !== "blind") return gi;
  const { ownKey: _ownKey, ...blind } = gi;
  return blind;
}

function armProfile(base: GuessProfile, arm: Arm): GuessProfile {
  return arm === "duet" ? { ...base, duetPlaybook: true } : base;
}

async function bench(p: Position) {
  const gi = buildDuetGuessInput(p.state);
  const side = judgedSide(p.state);
  const kindOf = (card: number): Kind => {
    const e = entryOn(p.state, side, card);
    return e === "agent" ? "own" : e;
  };
  const base = profileOf(GUESS_TIER);
  const runs = await Promise.all(
    ARMS.flatMap((arm) =>
      Array.from({ length: samples }, async () => {
        const g = await guessWith(armInput(gi, arm), armProfile(base, arm));
        return {
          arm,
          kinds: g.picks.map(kindOf),
          standIn: g.standIn === true,
          usd: g.cost?.usd ?? 0,
        };
      }),
    ),
  );
  const clue = p.state.turns.at(-1)?.clue;
  const row = {
    label,
    tier: GUESS_TIER,
    id: p.id,
    clue: clue ? `${clue.word.toUpperCase()} ${clue.count}` : "?",
    sideLeft: gi.agentsLeft,
    totalLeft: gi.totalAgentsLeft ?? gi.agentsLeft,
    tokens: gi.turnsLeft ?? 0,
    person: p.person,
    runs,
    at: new Date().toISOString(),
  };
  appendFileSync(OUT, `${JSON.stringify(row)}\n`);
  const short = (ks: Kind[]) => ks.map((k) => (k === "own" ? "o" : k[0])).join("") || "-";
  console.log(
    `${p.id.padEnd(8)} ${row.clue.padEnd(18)} person [${short(p.person)}]  ${ARMS.map(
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
  person: Kind[];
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

/** Two-sided p of a paired t statistic: exact Student t via the incomplete beta. */
function pValue(t: number, df: number): number {
  const x = df / (df + t * t);
  return incompleteBeta(x, df / 2, 0.5);
}

function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbeta = lgamma(a) + lgamma(b) - lgamma(a + b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b - lbeta) / a;
  let f = 1;
  let c = 1;
  let d = 0;
  for (let i = 0; i <= 300; i++) {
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
  const coef = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  const zz = z - 1;
  let x = coef[0] ?? 1;
  for (let i = 1; i < 9; i++) x += (coef[i] ?? 0) / (zz + i);
  const t = zz + 7.5;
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
  const per = (arm: Arm | "person") =>
    rows.map((r) => {
      const vs =
        arm === "person"
          ? [turnValue(r.person, r)]
          : r.runs.filter((x) => x.arm === arm).map((x) => turnValue(x.kinds, r));
      const avg = (k: (typeof metrics)[number]) =>
        vs.reduce((s, v) => s + v[k], 0) / Math.max(1, vs.length);
      return Object.fromEntries(metrics.map((k) => [k, avg(k)])) as Record<
        (typeof metrics)[number],
        number
      >;
    });
  const baseArm = (flag("base") ?? "blind") as Arm;
  const arms = [...new Set(rows.flatMap((r) => r.runs.map((x) => x.arm)))];
  const runs = rows.flatMap((r) => r.runs);
  const base = per(baseArm);
  const usd = (a: Arm) => runs.filter((x) => x.arm === a).reduce((s, x) => s + x.usd, 0);
  console.log(`${rows.length} positions, label ${label}, base ${baseArm}`);
  for (const arm of [...arms, "person" as const]) {
    if (arm === baseArm) continue;
    const other = per(arm);
    const extra =
      arm === "person"
        ? "(the person who really guessed)"
        : `(stand-ins ${runs.filter((x) => x.arm === arm && x.standIn).length}; cost $${usd(arm).toFixed(2)} v $${usd(baseArm).toFixed(2)})`;
    console.log(`\n${arm} v ${baseArm} ${extra}`);
    console.log("metric              base      arm      Δ (arm − base)    t       p");
    for (const k of metrics) {
      const mean = (xs: typeof base) => xs.reduce((s, x) => s + x[k], 0) / xs.length;
      const d = paired(other.map((x, i) => x[k] - (base[i]?.[k] ?? 0)));
      const scale = k === "found" ? 1 : 100;
      const unit = k === "found" ? "" : "%";
      console.log(
        [
          NAMES[k].padEnd(19),
          `${(scale * mean(base)).toFixed(2)}${unit}`.padStart(8),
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

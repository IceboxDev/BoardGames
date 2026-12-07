// Duet pick calibration — OFFLINE, no model calls. Replays every logged bench
// game (`duet-games.jsonl`) through the rules from its seed, recovering at each
// guess what the guesser knew (its key odds) and what the word really was,
// then:
//   1. fits P(agent) and P(assassin) for a listed word (`codenames-duet-pick.ts`
//      features) by L2 logistic regression on the train games, and scores the
//      fit on held-out games against the baselines it must beat (the model's
//      raw confidence; the key's own assassin odds);
//   2. tabulates P(win) by agents hidden and tokens left at the start of a
//      turn (the win table the pick rule prices outcomes with);
//   3. evaluates the fitted rule against what the guessers did, on held-out
//      games: the picks it would have skipped (and what they really were),
//      and — from v2 rows, which log the whole read — the listed words it
//      would have touched where the guesser stopped (and what they were).
//      v1 rows only show touched words, so (3b) needs v2 data.
//   --write=<path> saves the fitted model for the bench's "fit" arms.
//
//   cd packages/server
//   pnpm exec tsx src/scripts/codenames-duet-calibrate.ts --labels=p9,p9x,p9c,p9cx,p9v --tokens=9
//   ... --write=../../scratch/bench/codenames/duet-pick-model.json
//   --tokens: timer tokens of v1 rows (v2 rows carry their own); --holdout=odd|even seeds held out

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDuetGuessInput } from "@boardgames/core/games/codenames-duet/machine";
import {
  agentsFound,
  applyClue,
  applyEndTurn,
  applyGuess,
  createDuet,
  entryOn,
  guesserOf,
  judgedSide,
} from "@boardgames/core/games/codenames-duet/rules";
import type { DuetState } from "@boardgames/core/games/codenames-duet/types";
import {
  type DuetPickModel,
  PICK_FEATURES,
  type PickContext,
  pickFeatures,
  predict,
  sigmoid,
  winChance,
  winFeatures,
  winModelChance,
  worthTouching,
} from "../games/codenames-duet-pick.ts";
import { quietPipe, runMeta } from "./codenames-duet-arms.ts";

quietPipe();
const HERE = dirname(fileURLToPath(import.meta.url));
const GAMES = resolve(HERE, "../../../../scratch/bench/codenames/duet-games.jsonl");
const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const LABELS = (flag("labels") ?? "p9,p9x,p9c,p9cx,p9v").split(",");
const V1_TOKENS = Number(flag("tokens") ?? 9);
const HOLDOUT = flag("holdout") ?? "odd";
const LAMBDA = Number(flag("l2") ?? 1);
/** Assassins are rare (a few dozen in 7,800 picks): their model is held closer to zero. */
const LAMBDA_ASSASSIN = Number(flag("l2-assassin") ?? 5);

interface Logged {
  v?: number;
  label: string;
  seed: number;
  arm: string;
  tokens?: number;
  won: boolean;
  log?: string[];
  guesses?: {
    sd: boolean;
    listed?: { word: string; c: number }[];
    touched: { word: string }[];
  }[];
}

type Truth = "agent" | "bystander" | "assassin";
interface Sample {
  ctx: PickContext;
  truth: Truth;
  sd: boolean;
  game: string;
  held: boolean;
  /** For the rule: agents hidden now and tokens left once this turn ends. */
  agents: number;
  tokensAfter: number;
  /** Touched in the game (v1: always; v2: listed words the guesser never reached are false). */
  touched: boolean;
  /** Position in the turn's sequence (0 = first touch / first listed). */
  turnKey: string;
}

const CLUE = /^([01]): (\S+) (\S+) →/;
const GUESS = /^ {3}([01])( SD)? (.+?) (agent|bystander|assassin)( [\d.]+)?$/;

function loadGames(): Logged[] {
  if (!existsSync(GAMES)) return [];
  return readFileSync(GAMES, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Logged)
    .filter((g) => LABELS.includes(g.label) && (g.log?.length ?? 0) > 0);
}

const isHeld = (seed: number) => (HOLDOUT === "odd" ? seed % 2 === 1 : seed % 2 === 0);

/**
 * One game replayed: a sample per touched word (v1 and v2), plus — v2 only —
 * a sample per listed word the guesser did not reach, judged against the key
 * as it stood (`touched: false`). Win-table cells at each turn start.
 */
function replay(
  g: Logged,
  samples: Sample[],
  cells: Map<string, { n: number; won: number }>,
): string | null {
  const tokens = g.tokens ?? V1_TOKENS;
  let s: DuetState = createDuet({
    seed: g.seed,
    ai: ["codenames-hard", "codenames-hard"],
    language: "en",
    timerTokens: tokens,
    clueTimerSec: 0,
    guessTimerSec: 0,
  });
  const game = `${g.label}:${g.seed}:${g.arm}`;
  const held = isHeld(g.seed);
  const cell = (agents: number, t: number) => {
    const k = `${agents}:${t}`;
    const c = cells.get(k) ?? { n: 0, won: 0 };
    c.n++;
    if (g.won) c.won++;
    cells.set(k, c);
  };
  let rank = 0;
  let found = 0;
  let turn = -1;
  let guessCall = -1;
  let sdSeen = false;
  const v2 = g.v === 2 && g.guesses;
  const listedOf = (i: number) => (v2 ? g.guesses?.[i] : undefined);
  for (const line of g.log ?? []) {
    const clue = CLUE.exec(line);
    if (clue) {
      if (s.phase === "guessing") s = applyEndTurn(s, guesserOf(s));
      if (s.phase !== "clue") return `clue in phase ${s.phase}`;
      cell(15 - agentsFound(s), s.tokens);
      const count = Number(clue[3]);
      s = applyClue(s, s.giver, {
        word: clue[2] ?? "",
        count: (Number.isFinite(count) ? count : "unlimited") as never,
      });
      rank = 0;
      found = 0;
      turn++;
      guessCall++;
      continue;
    }
    const m = GUESS.exec(line);
    if (!m) continue;
    const sd = Boolean(m[2]);
    if (sd && !sdSeen) {
      if (s.phase === "guessing") s = applyEndTurn(s, guesserOf(s));
      sdSeen = true;
      cell(15 - agentsFound(s), 0);
    }
    if (sd) guessCall++;
    if (Number(m[1]) !== guesserOf(s)) return `seat ${m[1]} guessed, ${guesserOf(s)} expected`;
    const card = s.words.indexOf(m[3] ?? "");
    if (card < 0) return `unknown word ${m[3]}`;
    const gi = buildDuetGuessInput(s);
    const k = gi.ownKey?.find((x) => x.index === card);
    const truth = entryOn(s, judgedSide(s), card) as Truth;
    if (truth !== m[4]) return `replay drift: ${m[3]} logged ${m[4]}, key says ${truth}`;
    const confidence = m[5] ? Number(m[5]) : null;
    if (k && confidence !== null) {
      samples.push({
        ctx: {
          confidence,
          rank,
          clueCount: typeof gi.clue.count === "number" ? gi.clue.count : 0,
          foundThisTurn: found,
          agentChance: k.agentChance,
          assassinChance: k.assassinChance,
          mine: k.mine,
        },
        truth,
        sd,
        game,
        held,
        agents: 15 - agentsFound(s),
        tokensAfter: Math.max(0, (gi.turnsLeft ?? 1) - 1),
        touched: true,
        turnKey: `${game}:${turn}`,
      });
    }
    // v2: the listed words after the last one touched this turn, judged now.
    const rec = listedOf(guessCall);
    s = applyGuess(s, guesserOf(s), card);
    rank++;
    if (truth === "agent") found++;
    // The turn's last touch was an agent and the turn goes on: the guesser
    // stopped by choice. What were the listed words after it?
    if (rec?.listed && !sd && truth === "agent" && rec.touched.at(-1)?.word === m[3]) {
      const after = rec.listed.slice(rec.listed.findIndex((l) => l.word === m[3]) + 1);
      const gi2 = s.phase === "guessing" ? buildDuetGuessInput(s) : null;
      let r = rank;
      for (const l of after) {
        if (!gi2) break;
        const c2 = s.words.indexOf(l.word);
        const k2 = gi2.ownKey?.find((x) => x.index === c2);
        if (c2 < 0 || !k2 || s.found[c2]) continue;
        samples.push({
          ctx: {
            confidence: l.c,
            rank: r,
            clueCount: typeof gi2.clue.count === "number" ? gi2.clue.count : 0,
            foundThisTurn: found,
            agentChance: k2.agentChance,
            assassinChance: k2.assassinChance,
            mine: k2.mine,
          },
          truth: entryOn(s, judgedSide(s), c2) as Truth,
          sd: false,
          game,
          held,
          agents: 15 - agentsFound(s),
          tokensAfter: Math.max(0, (gi2.turnsLeft ?? 1) - 1),
          touched: false,
          turnKey: `${game}:${turn}`,
        });
        r++;
      }
    }
    if (s.phase === "over") break;
  }
  return null;
}

/** L2-regularised logistic regression by Newton's method (the bias is not penalised). */
function fit(xs: number[][], ys: number[], lambda = LAMBDA): number[] {
  const d = xs[0]?.length ?? 0;
  let w: number[] = new Array(d).fill(0);
  for (let it = 0; it < 50; it++) {
    const grad: number[] = new Array(d).fill(0);
    const hess: number[][] = Array.from({ length: d }, () => new Array(d).fill(0));
    xs.forEach((x, i) => {
      const p = sigmoid(x.reduce((s, xi, j) => s + xi * (w[j] ?? 0), 0));
      const e = p - (ys[i] ?? 0);
      const v = p * (1 - p);
      for (let a = 0; a < d; a++) {
        const xa = x[a] ?? 0;
        grad[a] = (grad[a] ?? 0) + e * xa;
        const row = hess[a] ?? [];
        for (let b = 0; b < d; b++) row[b] = (row[b] ?? 0) + v * xa * (x[b] ?? 0);
      }
    });
    for (let a = 1; a < d; a++) {
      grad[a] = (grad[a] ?? 0) + lambda * (w[a] ?? 0);
      const row = hess[a] ?? [];
      row[a] = (row[a] ?? 0) + lambda;
    }
    const step = solve(hess, grad);
    w = w.map((wi, j) => wi - (step[j] ?? 0));
    if (Math.max(...step.map(Math.abs)) < 1e-8) break;
  }
  return w;
}

/** Gaussian elimination with partial pivoting: A x = b. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i] ?? 0]);
  const at = (r: number, c: number) => M[r]?.[c] ?? 0;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(at(r, c)) > Math.abs(at(p, c))) p = r;
    const pr = M[p];
    const cr = M[c];
    if (!pr || !cr) continue;
    M[c] = pr;
    M[p] = cr;
    const piv = at(c, c) || 1e-12;
    for (let r = 0; r < n; r++) {
      const row = M[r];
      const pivot = M[c];
      if (r === c || !row || !pivot) continue;
      const f = (row[c] ?? 0) / piv;
      for (let k = c; k <= n; k++) row[k] = (row[k] ?? 0) - f * (pivot[k] ?? 0);
    }
  }
  return M.map((row, i) => (row[n] ?? 0) / (row[i] || 1e-12));
}

const logLoss = (ps: number[], ys: number[]) =>
  -ps.reduce((s, p, i) => {
    const q = Math.min(1 - 1e-6, Math.max(1e-6, p));
    return s + (ys[i] ? Math.log(q) : Math.log(1 - q));
  }, 0) / Math.max(1, ps.length);
const brier = (ps: number[], ys: number[]) =>
  ps.reduce((s, p, i) => s + (p - (ys[i] ?? 0)) ** 2, 0) / Math.max(1, ps.length);

/** A predictor's calibration on held-out data, by predicted decile. */
function calibration(name: string, ps: number[], ys: number[]) {
  const order = ps.map((p, i) => [p, ys[i] ?? 0] as const).sort((a, b) => a[0] - b[0]);
  const bins = 5;
  const rows: string[] = [];
  for (let b = 0; b < bins; b++) {
    const part = order.slice(
      Math.floor((b * order.length) / bins),
      Math.floor(((b + 1) * order.length) / bins),
    );
    if (part.length === 0) continue;
    const mp = part.reduce((s, x) => s + x[0], 0) / part.length;
    const my = part.reduce((s, x) => s + x[1], 0) / part.length;
    rows.push(`${(100 * mp).toFixed(1)}→${(100 * my).toFixed(1)}`);
  }
  console.log(`  ${name.padEnd(28)} predicted→observed % by fifth: ${rows.join("  ")}`);
}

/** P(agent) from the confidence alone, binned on the train set (what a hand floor assumes). */
function binnedConfidence(train: Sample[]) {
  const bins = new Map<number, { n: number; a: number }>();
  for (const x of train) {
    const b = Math.min(9, Math.floor(x.ctx.confidence * 10));
    const c = bins.get(b) ?? { n: 0, a: 0 };
    c.n++;
    if (x.truth === "agent") c.a++;
    bins.set(b, c);
  }
  return (conf: number) => {
    const c = bins.get(Math.min(9, Math.floor(conf * 10)));
    return c ? (c.a + 1) / (c.n + 2) : conf;
  };
}

// ---------------------------------------------------------------------------

const games = loadGames();
const samples: Sample[] = [];
const cells = new Map<string, { n: number; won: number }>();
const skipped = new Map<string, number>();
for (const g of games) {
  const why = replay(g, samples, cells);
  if (why) skipped.set(why.split(":")[0] ?? why, (skipped.get(why.split(":")[0] ?? why) ?? 0) + 1);
}
const turnSamples = samples.filter((x) => !x.sd);
const touched = turnSamples.filter((x) => x.touched);

// Calibration table: every listed word outside sudden death (touched or not — v2
// rows log whole reads, so untouched words show what the floor left behind).
{
  const rows = new Map<number, { n: number; a: number; s: number; t: number }>();
  for (const x of samples) {
    if (x.sd) continue;
    const b = Math.min(9, Math.floor(x.ctx.confidence * 10));
    const c = rows.get(b) ?? { n: 0, a: 0, s: 0, t: 0 };
    c.n++;
    if (x.truth === "agent") c.a++;
    if (x.truth === "assassin") c.s++;
    if (x.touched) c.t++;
    rows.set(b, c);
  }
  console.log("\n0. Stated confidence → observed (all listed words, sudden death excluded):");
  for (const b of [...rows.keys()].sort((x, y) => x - y)) {
    const c = rows.get(b);
    if (!c) continue;
    const pc = (k: number) => `${((100 * k) / c.n).toFixed(1)}%`.padStart(6);
    console.log(
      `  ${(b / 10).toFixed(1)}–${((b + 1) / 10).toFixed(1)}  n ${String(c.n).padStart(5)}  agent ${pc(c.a)}  assassin ${pc(c.s)}  touched ${pc(c.t)}`,
    );
  }
}
const train = touched.filter((x) => !x.held);
const test = touched.filter((x) => x.held);
console.log(
  `${games.length} games (${LABELS.join(",")}), ${skipped.size ? `skipped ${[...skipped].map(([w, n]) => `${n} ${w}`).join(", ")}` : "none skipped"}; ${touched.length} touched turn picks (train ${train.length}, held out ${test.length} on ${HOLDOUT} seeds), ${turnSamples.length - touched.length} listed-not-touched (v2), ${samples.length - turnSamples.length} sudden-death picks`,
);
if (train.length < 50 || test.length < 50) {
  console.log("too few samples to fit");
  process.exit(1);
}

const X = (xs: Sample[]) => xs.map((x) => pickFeatures(x.ctx));
const isAgent = (xs: Sample[]): number[] => xs.map((x) => (x.truth === "agent" ? 1 : 0));
const isAssassin = (xs: Sample[]): number[] => xs.map((x) => (x.truth === "assassin" ? 1 : 0));
const wAgent = fit(X(train), isAgent(train));
const wAssassin = fit(X(train), isAssassin(train), LAMBDA_ASSASSIN);

// The smooth win model the rule prices with: one row per turn start seen.
const winX: number[][] = [];
const winY: number[] = [];
for (const [k, c] of cells) {
  const [agents = 0, tokens = 0] = k.split(":").map(Number);
  for (let i = 0; i < c.n; i++) {
    winX.push(winFeatures(agents, tokens));
    winY.push(i < c.won ? 1 : 0);
  }
}
const winModel = fit(winX, winY, 0.01);
// The table: each observed cell shrunk toward the model (weight of WIN_PRIOR
// games), then pooled so W never rises with more agents hidden (PAV per column).
const WIN_PRIOR = 10;
const win: Record<string, number> = {};
const tokenSet = [...new Set([...cells.keys()].map((k) => Number(k.split(":")[1])))];
for (const t of tokenSet) {
  const column: { a: number; w: number; n: number }[] = [];
  for (let a = 1; a <= 15; a++) {
    const c = cells.get(`${a}:${t}`);
    if (!c) continue;
    const m = winModelChance(winModel, a, t);
    column.push({ a, w: (c.won + WIN_PRIOR * m) / (c.n + WIN_PRIOR), n: c.n + WIN_PRIOR });
  }
  // Pool adjacent violators: non-increasing in agents.
  const blocks: { from: number; to: number; w: number; n: number }[] = [];
  for (const x of column) {
    blocks.push({ from: x.a, to: x.a, w: x.w, n: x.n });
    for (;;) {
      const last = blocks[blocks.length - 1];
      const prev = blocks[blocks.length - 2];
      if (!last || !prev || prev.w >= last.w) break;
      blocks.splice(blocks.length - 2, 2, {
        from: prev.from,
        to: last.to,
        w: (prev.w * prev.n + last.w * last.n) / (prev.n + last.n),
        n: prev.n + last.n,
      });
    }
  }
  for (const bl of blocks)
    for (const x of column) if (x.a >= bl.from && x.a <= bl.to) win[`${x.a}:${t}`] = bl.w;
}
const model: DuetPickModel = {
  features: [...PICK_FEATURES],
  agent: wAgent,
  assassin: wAssassin,
  win,
  winModel,
};

console.log("\n1. Fit (coefficients, train):");
for (const [i, f] of PICK_FEATURES.entries())
  console.log(
    `  ${f.padEnd(20)} agent ${(wAgent[i] ?? 0).toFixed(3).padStart(8)}   assassin ${(wAssassin[i] ?? 0).toFixed(3).padStart(8)}`,
  );

const pa = test.map((x) => predict(model, x.ctx).agent);
const ps = test.map((x) => predict(model, x.ctx).assassin);
const raw = test.map((x) => x.ctx.confidence);
const binned = test.map((x) => binnedConfidence(train)(x.ctx.confidence));
const keyAssassin = test.map((x) => x.ctx.assassinChance);
const ya = isAgent(test);
const ys = isAssassin(test);
console.log(
  `\n1. Held out (${test.length} touched picks; assassins: train ${isAssassin(train).reduce((a, b) => a + b, 0)}, held out ${isAssassin(test).reduce((a, b) => a + b, 0)}):`,
);
console.log(
  `  P(agent)    log-loss: raw confidence ${logLoss(raw, ya).toFixed(4)}, binned confidence ${logLoss(binned, ya).toFixed(4)}, fitted ${logLoss(pa, ya).toFixed(4)}   Brier ${brier(raw, ya).toFixed(4)} / ${brier(binned, ya).toFixed(4)} / ${brier(pa, ya).toFixed(4)}`,
);
console.log(
  `  P(assassin) log-loss: key odds ${logLoss(keyAssassin, ys).toFixed(4)}, fitted ${logLoss(ps, ys).toFixed(4)}   Brier ${brier(keyAssassin, ys).toFixed(4)} / ${brier(ps, ys).toFixed(4)}   (${ys.reduce((a, b) => a + b, 0)} assassins held out)`,
);
calibration("P(agent) raw confidence", raw, ya);
calibration("P(agent) fitted", pa, ya);
calibration("P(assassin) key odds", keyAssassin, ys);
calibration("P(assassin) fitted", ps, ys);

console.log(
  "\n2. P(win) at a turn's start, observed/priced (shrunk, monotone), by agents hidden (rows) and tokens left (columns):",
);
const tokenCols = [...new Set([...cells.keys()].map((k) => Number(k.split(":")[1])))].sort(
  (a, b) => a - b,
);
console.log(`  agents ${tokenCols.map((t) => `t=${t}`.padStart(15)).join("")}`);
for (let a = 1; a <= 15; a++) {
  const line = tokenCols.map((t) => {
    const c = cells.get(`${a}:${t}`);
    return (
      c
        ? `${((100 * c.won) / c.n).toFixed(0)}/${(100 * winChance(model, a, t)).toFixed(0)}% n${c.n}`
        : ""
    ).padStart(15);
  });
  if (line.some((x) => x.trim())) console.log(`  ${String(a).padStart(6)} ${line.join("")}`);
}

console.log("\n3. The fitted rule against what the guessers did (held-out games):");
// 3a: touched picks at rank ≥ 1 the rule would not have taken — and every later pick of that turn.
const byTurn = new Map<string, Sample[]>();
for (const x of turnSamples.filter((x) => x.held))
  byTurn.set(x.turnKey, [...(byTurn.get(x.turnKey) ?? []), x]);
const skip = { agent: 0, bystander: 0, assassin: 0 };
const extra = { agent: 0, bystander: 0, assassin: 0 };
let turnsCut = 0;
let turnsExtended = 0;
for (const turn of byTurn.values()) {
  const seq = [...turn].sort((a, b) => a.ctx.rank - b.ctx.rank);
  let stopAt = seq.length;
  for (let i = 0; i < seq.length; i++) {
    const x = seq[i];
    if (!x || x.ctx.rank === 0) continue;
    if (!worthTouching(model, x.ctx, x.agents, x.tokensAfter).go) {
      stopAt = i;
      break;
    }
  }
  const lost = seq.slice(stopAt);
  if (lost.some((x) => x.touched)) turnsCut++;
  for (const x of lost) if (x.touched) skip[x.truth]++;
  const gained = seq.slice(0, stopAt).filter((x) => !x.touched);
  if (gained.length) turnsExtended++;
  // The guesser stopped by choice before these; the first one a miss ends the turn.
  for (const x of gained) {
    extra[x.truth]++;
    if (x.truth !== "agent") break;
  }
}
console.log(
  `  3a. picks the guessers took that the rule would skip (${turnsCut} turns): ${skip.agent} agents, ${skip.bystander} bystanders, ${skip.assassin} assassins`,
);
console.log(
  `  3b. listed words the rule would add where the guessers stopped (${turnsExtended} turns, v2 rows only): ${extra.agent} agents, ${extra.bystander} bystanders, ${extra.assassin} assassins`,
);
const sd = samples.filter((x) => x.sd);
if (sd.length) {
  calibration(
    "sudden death: P(agent) raw",
    sd.map((x) => x.ctx.confidence),
    isAgent(sd),
  );
  calibration(
    "sudden death: P(agent) fitted",
    sd.map((x) => predict(model, x.ctx).agent),
    isAgent(sd),
  );
}

const out = flag("write");
if (out) {
  const meta = runMeta("codenames-hard");
  writeFileSync(
    out,
    `${JSON.stringify(
      {
        ...model,
        fittedOn: {
          labels: LABELS,
          games: games.length,
          train: train.length,
          heldOut: test.length,
          holdout: HOLDOUT,
          l2: LAMBDA,
          sha: meta.sha,
          dirty: meta.dirty,
          at: meta.startedAt,
        },
      },
      null,
      1,
    )}\n`,
  );
  console.log(`\nwrote ${out}`);
}

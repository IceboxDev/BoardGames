/**
 * Paired-seed bench for Mason (the tuned Architect) in Leaders / Cities / Armada
 * games: the expansion-aware evaluation (`expansion-eval.ts`) against the stand-in
 * it replaced (the same tuned weights with no `expansion` block: base features only,
 * the Leaders draft by `draftValue`).
 *
 *   pnpm --filter @boardgames/core exec tsx src/games/7-wonders/ai/heuristic/expansion-bench.ts \
 *     --setup leaders|cities|armada|all|all+edifice --players 3 --deals 100 [--seed 1] \
 *     [--a mason] [--b standin] [--xa key=value;…] [--xb key=value;…] [--out <file.jsonl>]
 *
 * Every deal is played twice with the two sides on alternating seats, swapped the
 * second time, so each side holds half the seats over the pair (par = 50 % of
 * games won by a seat of side `a`). Reported per pair of games (independent
 * samples): the win share of `a` and the mean score margin (a's mean seat minus
 * b's), each with a 95 % normal interval. `--xa` / `--xb` override Mason's
 * expansion weights on that side (values are JSON), to try a variant.
 */
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  actionKey,
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../../game-engine";
import { getLegalActions } from "../../rules";
import { scoreFinal } from "../../scoring";
import type { GameState, SevenWondersAction } from "../../types";
import { scholarReads } from "../agent";
import { learnedAction, loadLearnedNet, type PolicyNet } from "../learned";
import { heuristicAction } from "./choose";
import { EXPANSION_WEIGHTS, type ExpansionWeights } from "./expansion-weights";
import { standInWeights, tunedWeights } from "./weights";

type Bot = (state: GameState, seat: number) => SevenWondersAction | null;

function variant(spec: string | undefined): ExpansionWeights {
  const out: Record<string, unknown> = { ...EXPANSION_WEIGHTS };
  for (const pair of spec ? spec.split(";") : []) {
    const [key, raw] = pair.split("=");
    if (!(key in EXPANSION_WEIGHTS)) throw new Error(`no expansion weight ${key}`);
    out[key] = JSON.parse(raw);
  }
  return out as unknown as ExpansionWeights;
}

let net: PolicyNet | null = null;

/** Scholar as `agent.ts` plays an expansion game: its net where it reads the position, else Mason. */
const scholar: Bot = (s, i) => {
  if (net && scholarReads(s, i)) {
    try {
      const action = learnedAction(s, i, net);
      const key = action && actionKey(action);
      if (action && getLegalActions(s, i).some((a) => actionKey(a) === key)) return action;
    } catch {
      // An input the net has no slot for: Mason decides.
    }
  }
  return heuristicAction(s, i, tunedWeights(s.playerCount));
};

function botFor(id: string, spec: string | undefined): Bot {
  if (id === "scholar") return scholar;
  if (id === "standin") return (s, i) => heuristicAction(s, i, standInWeights(s.playerCount));
  if (id !== "mason") throw new Error(`unknown bot ${id}`);
  const expansion = variant(spec);
  return (s, i) => heuristicAction(s, i, { ...tunedWeights(s.playerCount), expansion });
}

const SETUPS: Record<
  string,
  { leaders?: boolean; cities?: boolean; armada?: boolean; edifice?: boolean }
> = {
  leaders: { leaders: true },
  cities: { cities: true },
  armada: { armada: true },
  all: { leaders: true, cities: true, armada: true },
  "all+edifice": { leaders: true, cities: true, armada: true, edifice: true },
};

function playGame(seed: number, n: number, setup: string, bots: readonly Bot[]): number[] {
  let state = createInitialState({ playerCount: n, seed, sideMode: "random", ...SETUPS[setup] });
  const decide = (seat: number) => {
    const action = bots[seat](state, seat);
    if (!action) throw new Error(`seat ${seat} found no move`);
    return action;
  };
  for (let guard = 0; guard < 2000 && state.phase !== "game-over"; guard++) {
    if (state.phase === "selecting") {
      for (let seat = 0; seat < n; seat++) {
        if (state.selections[seat] === null) state = applySelection(state, seat, decide(seat));
      }
      if (state.phase === "revealing") state = applyReveal(state);
    } else if (state.phase === "revealing") {
      state = applyReveal(state);
    } else if (state.phase === "pending") {
      const seat = state.pendingQueue[0].playerIndex;
      state = applyPendingAction(state, seat, decide(seat));
    } else {
      throw new Error(`unexpected phase ${state.phase}`);
    }
  }
  if (state.phase !== "game-over") throw new Error("game did not end");
  return scoreFinal(state).map((b) => b.total);
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const half = (xs: readonly number[]) => {
  const m = mean(xs);
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, xs.length - 1));
  return (1.96 * sd) / Math.sqrt(xs.length);
};

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      setup: { type: "string", default: "leaders" },
      players: { type: "string", default: "3" },
      deals: { type: "string", default: "50" },
      seed: { type: "string", default: "1" },
      a: { type: "string", default: "mason" },
      b: { type: "string", default: "standin" },
      xa: { type: "string" },
      xb: { type: "string" },
      out: { type: "string" },
    },
  });
  if (values.a === "scholar" || values.b === "scholar") net = await loadLearnedNet();
  const n = Number(values.players);
  const setup = values.setup;
  if (!SETUPS[setup]) throw new Error(`unknown setup ${setup}`);
  const a = botFor(values.a, values.xa);
  const b = botFor(values.b, values.xb);
  const label = (id: string, spec: string | undefined) => (spec ? `${id}[${spec}]` : id);
  const wins: number[] = [];
  const margins: number[] = [];
  const t0 = performance.now();
  for (let d = 0; d < Number(values.deals); d++) {
    const seed = Number(values.seed) + d;
    let w = 0;
    let m = 0;
    for (const swap of [false, true]) {
      const isA = (i: number) => (i % 2 === 0) !== swap;
      const totals = playGame(
        seed,
        n,
        setup,
        Array.from({ length: n }, (_, i) => (isA(i) ? a : b)),
      );
      const side = (pick: boolean) => mean(totals.filter((_, i) => isA(i) === pick));
      m += side(true) - side(false);
      const top = Math.max(...totals);
      // A shared top place splits the game between the sides holding it.
      const tops = totals.map((t, i) => (t === top ? i : -1)).filter((i) => i >= 0);
      w += tops.filter(isA).length / tops.length;
      if (values.out) {
        appendFileSync(
          values.out,
          `${JSON.stringify({ setup, n, seed, swap, a: label(values.a, values.xa), b: label(values.b, values.xb), totals })}\n`,
        );
      }
    }
    wins.push(w / 2);
    margins.push(m / 2);
  }
  const secs = (performance.now() - t0) / 1000;
  console.log(
    `${label(values.a, values.xa)} vs ${label(values.b, values.xb)} · ${setup} · ${n}p · ${wins.length * 2} games · ` +
      `win ${(mean(wins) * 100).toFixed(1)}% ± ${(half(wins) * 100).toFixed(1)} · ` +
      `margin ${mean(margins).toFixed(2)} ± ${half(margins).toFixed(2)} · ${secs.toFixed(0)} s`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) void main();

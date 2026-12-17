/**
 * The Scholar-X gate: an SWP3 net (Scholar in Leaders / Cities / Armada games) against
 * Mason (the TS tuned Architect with its expansion evaluation), paired.
 *
 *   node x-bench.mjs --net gen020.policy.bin --setup leaders|cities|armada|all|all+edifice \
 *     --players 5 --deals 100 [--first 0] [--seed 20001] [--b mason|<other.policy.bin>] [--out rows.jsonl]
 *
 * Every deal (seed + index, random sides) is played twice with Scholar-X on the even seats and
 * the other bot on the odd ones, swapped the second time (expansion-bench.ts's design), each
 * holding half the seats over the pair. One JSON line per game in --out: totals, which seats
 * were Scholar-X, the winner. Summary per pair: Scholar-X's share of the game wins (a shared top
 * place split) and the margin (its mean seat score minus the other's), 95 % normal intervals.
 * train/xgate.py pools the rows of many shards into the gate table.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../../game-engine";
import { getActivePlayer } from "../../rules";
import { determineWinner, scoreFinal } from "../../scoring";
import type { GameState, SevenWondersAction } from "../../types";
import { heuristicAction } from "../heuristic/choose";
import { tunedWeights } from "../heuristic/weights";
import { decodeXPolicyNet, type PolicyNet } from "./net";
import { xLearnedAction } from "./x-policy";

type Bot = (state: GameState, seat: number) => SevenWondersAction | null;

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

const loadNet = (path: string): PolicyNet => decodeXPolicyNet(new Uint8Array(readFileSync(path)));
const scholarX =
  (net: PolicyNet): Bot =>
  (s, i) =>
    xLearnedAction(s, i, net);
const mason: Bot = (s, i) => heuristicAction(s, i, tunedWeights(s.playerCount));

function playGame(seed: number, n: number, setup: string, bots: readonly Bot[]): GameState {
  let state = createInitialState({ playerCount: n, seed, sideMode: "random", ...SETUPS[setup] });
  const decide = (seat: number) => {
    const action = bots[seat](state, seat);
    if (!action) throw new Error(`seat ${seat} found no move`);
    return action;
  };
  for (let guard = 0; guard < 6000 && state.phase !== "game-over"; guard++) {
    if (state.phase === "selecting") {
      for (let seat = 0; seat < n; seat++)
        if (state.selections[seat] === null) state = applySelection(state, seat, decide(seat));
      if (state.phase === "revealing") state = applyReveal(state);
    } else if (state.phase === "revealing") {
      state = applyReveal(state);
    } else if (state.phase === "pending") {
      const seat = getActivePlayer(state);
      state = applyPendingAction(state, seat, decide(seat));
    } else {
      throw new Error(`unexpected phase ${state.phase}`);
    }
  }
  if (state.phase !== "game-over") throw new Error("game did not end");
  return state;
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const half = (xs: readonly number[]) => {
  const m = mean(xs);
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, xs.length - 1));
  return (1.96 * sd) / Math.sqrt(xs.length);
};

function main(): void {
  const { values } = parseArgs({
    options: {
      net: { type: "string" },
      setup: { type: "string", default: "leaders" },
      players: { type: "string", default: "3" },
      deals: { type: "string", default: "50" },
      first: { type: "string", default: "0" },
      seed: { type: "string", default: "20001" },
      b: { type: "string", default: "mason" },
      out: { type: "string" },
    },
  });
  if (!values.net) throw new Error("--net <SWP3 policy file> is required");
  const setup = values.setup;
  if (!SETUPS[setup]) throw new Error(`unknown setup ${setup}`);
  const n = Number(values.players);
  const a = scholarX(loadNet(values.net));
  const b = values.b === "mason" ? mason : scholarX(loadNet(values.b));
  const wins: number[] = [];
  const margins: number[] = [];
  const t0 = performance.now();
  const first = Number(values.first);
  for (let d = first; d < first + Number(values.deals); d++) {
    const seed = Number(values.seed) + d;
    let w = 0;
    let m = 0;
    for (const swap of [false, true]) {
      const isA = (i: number) => (i % 2 === 0) !== swap;
      const end = playGame(
        seed,
        n,
        setup,
        Array.from({ length: n }, (_, i) => (isA(i) ? a : b)),
      );
      const scores = scoreFinal(end);
      const totals = scores.map((s) => s.total);
      const side = (pick: boolean) => mean(totals.filter((_, i) => isA(i) === pick));
      m += side(true) - side(false);
      const top = Math.max(...totals);
      const tops = totals.map((t, i) => (t === top ? i : -1)).filter((i) => i >= 0);
      w += tops.filter(isA).length / tops.length;
      if (values.out)
        appendFileSync(
          values.out,
          `${JSON.stringify({
            setup,
            n,
            seed,
            swap,
            net: values.net,
            b: values.b,
            totals,
            scholar: totals.map((_, i) => isA(i)),
            winner: determineWinner(end, scores),
          })}\n`,
        );
    }
    wins.push(w / 2);
    margins.push(m / 2);
  }
  const secs = (performance.now() - t0) / 1000;
  console.log(
    `scholar-x vs ${values.b} · ${setup} · ${n}p · ${wins.length * 2} games · ` +
      `win ${(mean(wins) * 100).toFixed(1)}% ± ${(half(wins) * 100).toFixed(1)} · ` +
      `margin ${mean(margins).toFixed(2)} ± ${half(margins).toFixed(2)} · ${secs.toFixed(0)} s`,
  );
}

if (process.argv[1]?.match(/x-bench\.(ts|mjs|js)$/)) main();

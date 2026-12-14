/**
 * Whole 7 Wonders games straight on the engine (no machine, no reveal pause),
 * for the bench and the heavy strength tests: bots by id, one game, and a
 * paired match (each deal twice, seats swapped).
 */
import { createRng } from "../../../../lib/rng";
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../../game-engine";
import { getLegalActions } from "../../rules";
import { scoreFinal } from "../../scoring";
import type { GameState, SevenWondersAction } from "../../types";
import { randomLegalAction } from "../random";
import { heuristicAction } from "./choose";
import { type HeuristicWeights, tunedWeights, WEIGHTS } from "./weights";

export type Bot = (state: GameState, seat: number) => SevenWondersAction | null;

/** "Build the first card you can afford, else a stage, else sell" — the review's baseline. */
export const greedyFirstBuild: Bot = (state, seat) => {
  const legal = getLegalActions(state, seat);
  return (
    legal.find((a) => a.type === "play-card") ??
    legal.find((a) => a.type === "build-wonder") ??
    legal.find((a) => a.type === "play-seventh" && a.action.type === "play-card") ??
    legal.find((a) => a.type === "pick-discard") ??
    legal[0] ??
    null
  );
};

export function botFor(id: string, seed: number, weights: HeuristicWeights = WEIGHTS): Bot {
  if (id === "heuristic") return (s, i) => heuristicAction(s, i, weights);
  // The tuned Architect: its own weights for the table size (overrides ignored).
  if (id === "tuned") return (s, i) => heuristicAction(s, i, tunedWeights(s.playerCount));
  if (id === "greedy") return greedyFirstBuild;
  if (id === "random") {
    const rng = createRng(seed ^ 0x5eed);
    return (s, i) => randomLegalAction(s, i, rng);
  }
  throw new Error(`unknown bot ${id}`);
}

/** Plays one game to the end; returns each seat's final total and the decision times. */
export function playGame(
  seed: number,
  bots: readonly Bot[],
  edifice = false,
  times?: number[],
): number[] {
  let state = createInitialState({
    playerCount: bots.length,
    seed,
    sideMode: "random",
    edifice,
  });
  const decide = (seat: number) => {
    const t0 = performance.now();
    const action = bots[seat](state, seat);
    times?.push(performance.now() - t0);
    if (!action) throw new Error(`seat ${seat} found no move`);
    return action;
  };
  for (let guard = 0; guard < 500 && state.phase !== "game-over"; guard++) {
    if (state.phase === "selecting") {
      for (let seat = 0; seat < bots.length; seat++) {
        if (state.selections[seat] === null) state = applySelection(state, seat, decide(seat));
      }
      if (state.phase === "revealing") state = applyReveal(state);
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

export interface PairedResult {
  games: number;
  /** Mean of (a's mean seat score − b's) per game, with its 95% half-width. */
  delta: number;
  ci: number;
  /** Share of games a seat of side `a` won (ties to `a` when it holds a top score). */
  aWins: number;
  /** a's share of top places divided by its share of seats (1 = par). */
  aWinRatio: number;
}

export function pairedMatch(
  a: (seed: number) => Bot,
  b: (seed: number) => Bot,
  players: number,
  deals: number,
  edifice = false,
  firstSeed = 1,
  times?: number[],
): PairedResult {
  const deltas: number[] = [];
  let aWins = 0;
  let aSeats = 0;
  for (let d = 0; d < deals; d++) {
    const seed = firstSeed + d;
    for (const swap of [false, true]) {
      const isA = (i: number) => (i % 2 === 0) !== swap;
      const bots = Array.from({ length: players }, (_, i) => (isA(i) ? a(seed) : b(seed)));
      const totals = playGame(seed, bots, edifice, times);
      const mean = (pick: (i: number) => boolean) => {
        const xs = totals.filter((_, i) => pick(i));
        return xs.reduce((x, y) => x + y, 0) / xs.length;
      };
      deltas.push(mean(isA) - mean((i) => !isA(i)));
      const top = Math.max(...totals);
      if (totals.some((t, i) => isA(i) && t === top)) aWins++;
      aSeats += totals.filter((_, i) => isA(i)).length / players;
    }
  }
  const nGames = deltas.length;
  const delta = deltas.reduce((x, y) => x + y, 0) / nGames;
  const sd = Math.sqrt(deltas.reduce((s, x) => s + (x - delta) ** 2, 0) / Math.max(1, nGames - 1));
  return {
    games: nGames,
    delta,
    ci: (1.96 * sd) / Math.sqrt(nGames),
    aWins: aWins / nGames,
    aWinRatio: aWins / nGames / (aSeats / nGames),
  };
}

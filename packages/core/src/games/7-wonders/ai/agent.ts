/**
 * How a 7 Wonders AI seat decides. Core stays pure (no subprocess or native
 * dependencies). The ladder:
 * - `tuned` (Mason, Easy): Architect's move scoring with the weights CMA-ES tuned
 *   per table size (`tunedWeights`).
 * - `learned` (Scholar, Medium): the self-play policy net (`ai/learned/`), reading
 *   only what its seat may see.
 * - `search` (Oracle, Hard): the machine's search agent, which the server supplies
 *   per session with `withSevenWondersAgent` (the C++ search). Without an agent —
 *   or when it declines (no binary, a failure) — the seat plays as Scholar.
 * Retired, still played for old games and replays: `random` (a random legal move)
 * and `heuristic` (Architect, the default weights).
 */
import type { Rng } from "../../../lib/rng";
import type { GameState, SevenWondersAction } from "../types";
import { heuristicAction, tunedWeights } from "./heuristic";
import { learnedAction, loadLearnedNet } from "./learned";
import { randomLegalAction } from "./random";

export type SevenWondersStrategyId = "tuned" | "learned" | "search" | "random" | "heuristic";

export const SEVEN_WONDERS_STRATEGY_IDS: readonly { readonly id: SevenWondersStrategyId }[] = [
  { id: "tuned" },
  { id: "learned" },
  { id: "search" },
  { id: "random" },
  { id: "heuristic" },
];

/** Each seat's AI (`null` = a person), so a search knows whom it can model. */
export type SeatStrategies = readonly (SevenWondersStrategyId | null)[];

/** A search engine for one seat; `null` declines (the seat then plays as Scholar). */
export type SevenWondersAgent = (
  state: GameState,
  playerIndex: number,
  strategies?: SeatStrategies,
) => Promise<SevenWondersAction | null>;

export async function chooseAiAction(
  state: GameState,
  playerIndex: number,
  strategy: SevenWondersStrategyId,
  agent: SevenWondersAgent | null,
  rng?: Rng,
  strategies?: SeatStrategies,
): Promise<SevenWondersAction | null> {
  // Random keeps the side it was dealt; the others judge theirs.
  if (strategy === "random" && state.phase === "choosing-sides") {
    return state.sideChoices?.[playerIndex] === null
      ? { type: "choose-side", side: state.players[playerIndex].side }
      : null;
  }
  if (strategy === "random") return randomLegalAction(state, playerIndex, rng);
  if (strategy === "search" && agent) {
    const action = await agent(state, playerIndex, strategies);
    if (action) return action;
  }
  if (strategy === "tuned") {
    return (
      heuristicAction(state, playerIndex, tunedWeights(state.playerCount)) ??
      randomLegalAction(state, playerIndex, rng)
    );
  }
  if (strategy === "learned" || strategy === "search") {
    const net = await loadLearnedNet();
    return learnedAction(state, playerIndex, net) ?? randomLegalAction(state, playerIndex, rng);
  }
  return heuristicAction(state, playerIndex) ?? randomLegalAction(state, playerIndex, rng);
}

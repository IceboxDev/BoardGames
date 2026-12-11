/**
 * How a 7 Wonders AI seat decides. Core stays pure (no subprocess or native
 * dependencies): a seat set to `random` picks a random legal move; `heuristic`
 * (Architect) scores every legal move with `heuristicAction`; a seat set to
 * `search` asks the machine's search agent, which the server supplies per
 * session with `withSevenWondersAgent` (the C++ search). Without an agent —
 * or when it declines (no binary, a table size it can't play) — a search seat
 * plays as Architect.
 */
import type { Rng } from "../../../lib/rng";
import type { GameState, SevenWondersAction } from "../types";
import { heuristicAction } from "./heuristic";
import { randomLegalAction } from "./random";

export type SevenWondersStrategyId = "random" | "heuristic" | "search";

export const SEVEN_WONDERS_STRATEGY_IDS: readonly { readonly id: SevenWondersStrategyId }[] = [
  { id: "random" },
  { id: "heuristic" },
  { id: "search" },
];

/** Each seat's AI (`null` = a person), so a search knows whom it can model. */
export type SeatStrategies = readonly (SevenWondersStrategyId | null)[];

/** A search engine for one seat; `null` declines (the seat then plays as Architect). */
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
  if (strategy === "random") return randomLegalAction(state, playerIndex, rng);
  if (strategy === "search" && agent) {
    const action = await agent(state, playerIndex, strategies);
    if (action) return action;
  }
  return heuristicAction(state, playerIndex) ?? randomLegalAction(state, playerIndex, rng);
}

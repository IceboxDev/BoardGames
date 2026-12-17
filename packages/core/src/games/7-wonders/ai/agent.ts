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
import { CARD_BY_NAME } from "../cards";
import { actionKey } from "../game-engine";
import { getLegalActions } from "../rules";
import type { GameState, SevenWondersAction } from "../types";
import { cardIdName, WONDER_IDS } from "../types";
import { heuristicAction, tunedWeights } from "./heuristic";
import { learnedAction, loadLearnedNet, scholarXAction } from "./learned";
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
  // Leaders / Cities / Armada: the C++ search plays them too (positions and history
  // go over the wire; it redeals what the seat hasn't seen). When it declines — no
  // binary, a failure, a time-out, a side choice — the seat plays as Scholar, whose
  // net reads only base positions: past its inputs or outputs the seat plays as Mason.
  if (state.expansions && (strategy === "learned" || strategy === "search")) {
    if (strategy === "search" && agent) {
      const action = await agent(state, playerIndex, strategies);
      if (action) return action;
    }
    // Scholar-X: the SWP3 net trained for the expansions (ai/learned/x-policy.ts).
    const xAction = await scholarXAction(state, playerIndex);
    if (xAction) return xAction;
    if (scholarReads(state, playerIndex)) {
      try {
        const net = await loadLearnedNet();
        const action = learnedAction(state, playerIndex, net);
        // Its payments come from the base solver: keep the move only if the
        // expansion rules list it (a Leader's discount can change the options).
        const key = action && actionKey(action);
        if (action && getLegalActions(state, playerIndex).some((a) => actionKey(a) === key)) {
          return action;
        }
      } catch {
        // An input the net has no slot for: Mason decides.
      }
    }
    return (
      heuristicAction(state, playerIndex, tunedWeights(state.playerCount)) ??
      randomLegalAction(state, playerIndex, rng)
    );
  }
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

/**
 * Whether Scholar's net can read this decision of an expansion game: an Age-card
 * choice (no draft, Recruitment or Coin-loss step, no pending expansion choice)
 * in a position holding only base cards and base boards.
 */
export function scholarReads(state: GameState, seat: number): boolean {
  if (state.phase !== "selecting" || state.step) return false;
  const base = (id: string) => CARD_BY_NAME.has(cardIdName(id));
  const boards: readonly string[] = WONDER_IDS;
  return (
    state.players.every((p) => boards.includes(p.wonderId) && p.tableau.every(base)) &&
    state.hands[seat].every(base)
  );
}

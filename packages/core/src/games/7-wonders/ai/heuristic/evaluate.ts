import { scoreFinal } from "../../scoring";
import type { GameState } from "../../types";
import { expansionParts } from "./expansion-eval";
import {
  chainValue,
  economyValue,
  edificeValue,
  liquidityValue,
  militaryValue,
  type Pricer,
  scienceValue,
  stageSpecialsValue,
} from "./features";
import type { HeuristicWeights } from "./weights";

/** One seat's position in VP-equivalents, term by term (kept for tests and the bench). */
export interface Evaluation {
  /** Points if the game ended now, coins counted as coins/3 until the very end. */
  readonly vp: number;
  readonly liquidity: number;
  readonly military: number;
  readonly economy: number;
  readonly science: number;
  readonly chains: number;
  readonly specials: number;
  readonly edifice: number;
  /** Leaders / Cities / Armada only (`expansion-eval.ts`): the Naval Conflicts ahead… */
  readonly naval?: number;
  /** …and what the expansion effects in play will still give. */
  readonly effects?: number;
  readonly total: number;
}

/**
 * How good `seat`'s position is, read only from what that seat may know: its
 * own board and hand, every public board, the Age and turn, and the printed
 * card list. Never another hand, the Age decks or the discard pile's contents.
 */
export function evaluateSeat(
  state: GameState,
  seat: number,
  w: HeuristicWeights,
  pricer: Pricer,
): Evaluation {
  const breakdown = scoreFinal(state)[seat];
  const coins = state.players[seat].coins;
  // Until the game ends a coin is worth a third of a point, not a step function.
  const vp =
    state.phase === "game-over" ? breakdown.total : breakdown.total - breakdown.coins + coins / 3;
  if (state.expansions && w.expansion) {
    const x = expansionParts(state, seat, vp, w, w.expansion, pricer);
    return { ...x, total: Object.values(x).reduce((a, b) => a + b, 0) };
  }
  const parts = {
    vp,
    liquidity: liquidityValue(state, seat, w),
    military: militaryValue(state, seat, w),
    economy: economyValue(state, seat, w, pricer),
    science: scienceValue(state, seat, w),
    chains: chainValue(state, seat, w, pricer),
    specials: stageSpecialsValue(state, seat, w),
    edifice: edificeValue(state, seat, w),
  };
  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  return { ...parts, total };
}

/**
 * Mason's minimal handling of the Leaders draft: a Leader is worth the position
 * it would give if recruited now (its end-game points through the real scoring,
 * its instant Coins), less a third of a point per Coin it costs. No tuning — a
 * later pass values Leaders, Black cards and Armada properly.
 */
import { getLeaderDef } from "../../expansions/defs";
import { printedCost } from "../../expansions/leaders-engine";
import type { GameState } from "../../types";
import { evaluateSeat } from "./evaluate";
import type { Pricer } from "./features";
import type { HeuristicWeights } from "./weights";

export function draftValue(
  state: GameState,
  seat: number,
  leader: string,
  w: HeuristicWeights,
  pricer: Pricer,
): number {
  const recruited: GameState = {
    ...state,
    players: state.players.map((p, i) =>
      i === seat ? { ...p, leaders: [...(p.leaders ?? []), leader] } : p,
    ),
  };
  let instant = 0;
  for (const e of getLeaderDef(leader).effects) if (e.kind === "coins") instant += e.amount;
  const cost = printedCost(leader, 2);
  return evaluateSeat(recruited, seat, w, pricer).total + (instant - cost) / 3;
}

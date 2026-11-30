import { rookieAction } from "./ai/heuristics";
import { COUNTER_BUDGET, sharkAction } from "./ai/search";
import { getLegalActions } from "./rules";
import type { AIStrategy, AIStrategyId } from "./types";
import { AI_STRATEGY_LABELS } from "./types";

// ---------------------------------------------------------------------------
// Strategy registry
// ---------------------------------------------------------------------------

const strategies: Record<AIStrategyId, AIStrategy> = {
  random: {
    pickAction(state, player, rng) {
      const legal = getLegalActions(state, player);
      return legal[Math.floor(rng() * legal.length)] ?? { type: "pass" };
    },
  },
  "heuristic-v1": { pickAction: (state, player) => rookieAction(state, player) },
  counter: { pickAction: (state, player, rng) => sharkAction(state, player, rng, COUNTER_BUDGET) },
  shark: { pickAction: (state, player, rng) => sharkAction(state, player, rng) },
};

export function getStrategy(id: AIStrategyId): AIStrategy {
  return strategies[id];
}

export const ALL_STRATEGIES: { id: AIStrategyId; label: string }[] = (
  Object.keys(strategies) as AIStrategyId[]
).map((id) => ({ id, label: AI_STRATEGY_LABELS[id] }));

/** The seed an AI decision draws from: the game's seed and how far it has got. */
export function decisionSeed(seed: number, moves: number): number {
  return (seed ^ Math.imul(moves + 1, 0x9e3779b1)) | 0;
}

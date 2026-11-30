import { roleOf } from "./rules";
import type { AIStrategyId, GameState } from "./types";

/**
 * How long an AI takes before it moves, in ms: a human-ish pause drawn at
 * random within a range. Its own turn (the lead, a defence, its say in
 * priority order) is a short, steady pause. A race to throw in
 * (`throwOrder: "fastest"`) is slower and wider, and quicker the stronger the
 * AI is, so a person paying attention gets their cards in too.
 */
const OWN_TURN: [number, number] = [600, 1300];

const RACE: Record<AIStrategyId, [number, number]> = {
  random: [1600, 3200],
  "heuristic-v1": [1500, 3000],
  counter: [1100, 2400],
  shark: [800, 1800],
};

export function reactionMs(state: GameState, seat: number, rng: () => number): number {
  const role = roleOf(state, seat);
  const racing = role === "throw" && state.config.throwOrder === "fastest";
  const strategy = state.players[seat].aiStrategy ?? "heuristic-v1";
  const [lo, hi] = racing ? RACE[strategy] : OWN_TURN;
  return Math.round(lo + rng() * (hi - lo));
}

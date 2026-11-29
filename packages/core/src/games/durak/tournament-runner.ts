import { createRng } from "../../lib/rng";
import { strategyGuard } from "../../machines/seats";
import type { TournamentSimulator } from "../../tournament/simulator";
import { decisionSeed, getStrategy } from "./ai-strategies";
import { applyAction, createInitialState } from "./game-engine";
import { durakOutcome } from "./outcome";
import { getActivePlayer } from "./rules";
import { AI_STRATEGY_LABELS } from "./types";

const MAX_GAME_STEPS = 3000;
const toStrategy = strategyGuard("Durak", AI_STRATEGY_LABELS);

export const durakSimulator: TournamentSimulator = {
  playerCounts: [2, 3, 4, 5],

  simulate({ strategies, seed }) {
    const ids = strategies.map(toStrategy);
    const state = createInitialState(ids.length, ids, seed);

    for (let steps = 0; state.phase !== "game-over"; steps++) {
      if (steps >= MAX_GAME_STEPS)
        throw new Error(`Durak did not finish in ${MAX_GAME_STEPS} steps`);
      const seat = getActivePlayer(state);
      if (seat < 0) throw new Error("Durak stalled with no active seat");
      const rng = createRng(decisionSeed(seed, steps));
      applyAction(state, getStrategy(ids[seat]).pickAction(state, seat, rng));
    }
    return durakOutcome(state);
  },
};

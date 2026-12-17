import { describe, expect, it } from "vitest";
import { chooseAiAction, type SevenWondersStrategyId } from "../ai/agent";
import {
  actionKey,
  applyPendingAction,
  applyReveal,
  applySelection,
  applySideChoice,
  createInitialState,
} from "../game-engine";
import { getLegalActions } from "../rules";
import { scoreFinal } from "../scoring";
import type { GameState, SevenWondersAction } from "../types";

/** Every flag combination: Leaders, Cities, Armada, Edifice. */
const COMBOS = Array.from({ length: 16 }, (_, m) => ({
  leaders: (m & 1) !== 0,
  cities: (m & 2) !== 0,
  armada: (m & 4) !== 0,
  edifice: (m & 8) !== 0,
}));

const nameOf = (c: (typeof COMBOS)[number]) =>
  (["leaders", "cities", "armada", "edifice"] as const).filter((k) => c[k]).join("+") || "base";

/** Plays a seeded game to the end; each move is checked against the seat's legal list. */
async function playOut(
  state: GameState,
  strategyOf: (seat: number) => SevenWondersStrategyId,
): Promise<GameState> {
  let gs = state;
  const decide = async (seat: number): Promise<SevenWondersAction> => {
    const action = await chooseAiAction(gs, seat, strategyOf(seat), null);
    if (!action) throw new Error(`seat ${seat} found no move`);
    const key = actionKey(action);
    if (!getLegalActions(gs, seat).some((a) => actionKey(a) === key)) {
      throw new Error(`seat ${seat} chose an unlisted move ${key}`);
    }
    return action;
  };
  for (let step = 0; step < 2000 && gs.phase !== "game-over"; step++) {
    if (gs.phase === "choosing-sides") {
      for (let i = 0; i < gs.playerCount; i++) {
        if (gs.sideChoices?.[i] === null) gs = applySideChoice(gs, i, await decide(i));
      }
    } else if (gs.phase === "selecting") {
      const snapshot = gs;
      const picks: (SevenWondersAction | null)[] = [];
      for (let i = 0; i < gs.playerCount; i++) {
        gs = snapshot;
        picks.push(snapshot.selections[i] === null ? await decide(i) : null);
      }
      gs = snapshot;
      picks.forEach((a, i) => {
        if (a) gs = applySelection(gs, i, a);
      });
    } else if (gs.phase === "revealing") {
      gs = applyReveal(gs);
    } else if (gs.phase === "pending") {
      const seat = gs.pendingQueue[0].playerIndex;
      gs = applyPendingAction(gs, seat, await decide(seat));
    }
  }
  return gs;
}

describe("7 Wonders: every expansion combination plays to the end", () => {
  for (const n of [3, 7]) {
    for (const [m, combo] of COMBOS.entries()) {
      it(`${n} players, ${nameOf(combo)}`, async () => {
        const start = createInitialState({
          playerCount: n,
          seed: 100 * n + m,
          sideMode: m % 2 === 0 ? "choose" : "random",
          ...combo,
        });
        // Mason everywhere, with a Scholar seat beside it (Mason past its net).
        const gs = await playOut(start, (seat) => (seat === 1 ? "learned" : "tuned"));
        expect(gs.phase).toBe("game-over");
        const scores = scoreFinal(gs);
        expect(scores).toHaveLength(n);
        for (const s of scores) expect(Number.isFinite(s.total)).toBe(true);
        expect(gs.players.every((p) => p.coins >= 0)).toBe(true);
        if (combo.leaders) expect(gs.actionLog.some((e) => e.type === "draft-done")).toBe(true);
        if (combo.armada) {
          expect(gs.actionLog.filter((e) => e.type === "naval")).toHaveLength(3);
        }
      });
    }
  }
});

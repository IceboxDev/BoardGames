import { describe, expect, it } from "vitest";
import { applyReveal, applySelection, createInitialState } from "../../game-engine";
import { getLegalActions } from "../../rules";
import type { GameState } from "../../types";
import { leftOf, rightOf } from "../../types";
import { heuristicAction } from "./choose";
import { projectPlay } from "./project";

/** Positions from a seeded all-Architect game: the first `turns` selection rounds. */
function positions(playerCount: number, seed: number, turns: number): GameState[] {
  let state = createInitialState({ playerCount, seed, sideMode: "random" });
  const out: GameState[] = [];
  while (out.length < turns && state.phase === "selecting") {
    out.push(state);
    for (let seat = 0; seat < playerCount; seat++) {
      const action = heuristicAction(state, seat);
      if (!action) throw new Error("no move");
      state = applySelection(state, seat, action);
    }
    state = applyReveal(state);
  }
  return out;
}

describe("projectPlay", () => {
  it("plays every legal action through the engine as the real reveal would", () => {
    for (const n of [3, 5, 7]) {
      for (const state of positions(n, 11 * n, 5)) {
        const seat = 0;
        // The other seats' real picks this turn.
        const others = state.players.map((_, i) => (i === seat ? null : heuristicAction(state, i)));
        for (const action of getLegalActions(state, seat)) {
          const projected = projectPlay(state, seat, action);
          expect(projected).not.toBeNull();
          let real = state;
          for (let i = 0; i < n; i++) {
            const pick = i === seat ? action : others[i];
            if (pick) real = applySelection(real, i, pick);
          }
          real = applyReveal(real);
          const mine = projected?.players[seat];
          const truth = real.players[seat];
          expect(mine?.tableau).toEqual(truth.tableau);
          expect(mine?.stagesBuilt).toBe(truth.stagesBuilt);
          // Coins differ only by what the neighbours paid this seat for its goods.
          const income = [leftOf(seat, n), rightOf(seat, n)].reduce((sum, nb) => {
            const pick = others[nb];
            if (
              !pick ||
              pick.type === "discard" ||
              (pick.type !== "play-card" && pick.type !== "build-wonder")
            )
              return sum;
            if (pick.payment.kind !== "resources") return sum;
            // nb's left neighbour is paid `left`, its right neighbour `right`.
            return (
              sum +
              (leftOf(nb, n) === seat ? pick.payment.left : 0) +
              (rightOf(nb, n) === seat ? pick.payment.right : 0)
            );
          }, 0);
          expect((mine?.coins ?? 0) + income).toBe(truth.coins);
        }
      }
    }
  });

  it("ignores the picks other seats have already made (they are hidden)", () => {
    const [state] = positions(4, 3, 1);
    const seat = 2;
    const action = getLegalActions(state, seat)[0];
    const before = projectPlay(state, seat, action);
    let chosen = state;
    for (const i of [0, 1, 3]) {
      const pick = getLegalActions(chosen, i).find((a) => a.type === "play-card");
      if (pick) chosen = applySelection(chosen, i, pick);
    }
    const after = projectPlay(chosen, seat, action);
    expect(after?.players[seat]).toEqual(before?.players[seat]);
  });
});

import { createInitialState } from "@boardgames/core/games/7-wonders/game-engine";
import { buildPlayerView } from "@boardgames/core/games/7-wonders/machine";
import { solvePayments } from "@boardgames/core/games/7-wonders/payment";
import { describe, expect, it } from "vitest";
import { defOf } from "../card-utils";
import { paymentPurchases } from "./purchases";

describe("paymentPurchases", () => {
  it("explains every paid split the solver offers with goods the neighbours sell", () => {
    let paid = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const state = createInitialState({ playerCount: 3, seed, sideMode: "A" });
      const view = buildPlayerView(
        {
          gameState: state,
          strategies: [],
          humanPlayers: [0],
          pendingAiSelections: null,
          moves: [],
          sideMode: "A",
        },
        0,
      );
      for (const cardId of state.hands[0]) {
        const options = solvePayments(state, 0, defOf(cardId).cost) ?? [];
        const bought = paymentPurchases(view, 0, { cardId, intent: "play", options });
        for (const [i, p] of options.entries()) {
          if (p.kind !== "resources" || p.left + p.right === 0) {
            expect(bought[i]).toBeNull();
            continue;
          }
          paid++;
          const b = bought[i];
          expect(b).not.toBeNull();
          expect((b?.left.length ?? 0) > 0).toBe(p.left > 0);
          expect((b?.right.length ?? 0) > 0).toBe(p.right > 0);
        }
      }
    }
    expect(paid).toBeGreaterThan(0);
  });
});

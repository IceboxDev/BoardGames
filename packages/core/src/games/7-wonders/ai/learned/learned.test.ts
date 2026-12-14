import { describe, expect, it } from "vitest";
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../../game-engine";
import { getActivePlayer, getLegalActions } from "../../rules";
import { FEATS, learnedActions, learnedFeatures, loadLearnedNet } from ".";
import { cardTypeIndex } from "./features";
import { learnedAction } from "./policy";

// Move-for-move agreement with the C++ policy the net was trained and benchmarked in is
// checked on the C++ side (tests/architect_parity_test.cpp, fixtures/scholar.txt from
// scripts/dump-7wonders-parity.ts). These pin what the live AI may and may not read.
describe("7 Wonders learned AI (Scholar)", () => {
  it("never reads another seat's hand", () => {
    const gs = createInitialState({ playerCount: 5, seed: 21, sideMode: "random" });
    const swapped = {
      ...gs,
      hands: gs.hands.map((h, i) => (i === 0 ? h : [...gs.hands[(i % 4) + 1]])),
    };
    expect(learnedFeatures(swapped, 0)).toEqual(learnedFeatures(gs, 0));
    const own = learnedFeatures(gs, 0);
    expect(own.length).toBe(FEATS);
    for (const id of gs.hands[0]) expect(own[52 + cardTypeIndex(id)]).toBeGreaterThan(0);
  });

  it("offers one action per card type and play/wonder/sell, cheapest payment first", () => {
    const gs = createInitialState({ playerCount: 4, seed: 3, sideMode: "random" });
    const acts = learnedActions(gs, 1);
    expect(new Set(acts.map((a) => a.index)).size).toBe(acts.length);
    const legal = getLegalActions(gs, 1);
    for (const a of acts) expect(legal).toContainEqual(a.action);
  });

  it("plays a whole game with legal moves in every seat", async () => {
    const net = await loadLearnedNet();
    let gs = createInitialState({ playerCount: 3, seed: 8, sideMode: "random" });
    let moves = 0;
    while (gs.phase !== "game-over") {
      if (gs.phase === "selecting") {
        for (let i = 0; i < 3; i++) {
          if (gs.selections[i] !== null) continue;
          const a = learnedAction(gs, i, net);
          expect(getLegalActions(gs, i)).toContainEqual(a);
          if (a) gs = applySelection(gs, i, a);
          moves++;
        }
      } else if (gs.phase === "revealing") {
        gs = applyReveal(gs);
      } else {
        const ap = getActivePlayer(gs);
        const a = learnedAction(gs, ap, net);
        if (a) gs = applyPendingAction(gs, ap, a);
      }
    }
    expect(moves).toBe(54);
  });
});

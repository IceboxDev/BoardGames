import { describe, expect, it } from "vitest";
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../../game-engine";
import { getActivePlayer, getLegalActions } from "../../rules";
import type { GameState } from "../../types";
import { decodeXPolicyNet } from "./net";
import { XFEATS, xLearnedFeatures } from "./x-features";
import { xLearnedAction, xLearnedActions } from "./x-policy";
import { testNetBytes } from "./x-test-net";

// Move-for-move agreement with the C++ policy (features, actions, choices) is checked on
// the C++ side (tests/xpolicy_test.cpp, fixtures/scholar-x.txt from
// scripts/dump-7wonders-scholar-x.ts). These pin what Scholar-X may read and that it plays.
const all = (seed: number, n: number): GameState =>
  createInitialState({
    playerCount: n,
    seed,
    sideMode: "random",
    edifice: true,
    leaders: true,
    cities: true,
    armada: true,
  });

describe("7 Wonders Scholar-X (Leaders / Cities / Armada)", () => {
  it("never reads another seat's hidden cards", () => {
    const gs = all(31, 5);
    const rot = <T>(xs: readonly T[] | undefined, i: number): T | undefined =>
      xs?.[i === 0 ? 0 : (i % 4) + 1];
    const swapped: GameState = {
      ...gs,
      hands: gs.hands.map((h, i) => (i === 0 ? h : [...(rot(gs.hands, i) ?? [])])),
      leaderDraft: gs.leaderDraft?.map((h, i) =>
        i === 0 ? h : [...(rot(gs.leaderDraft, i) ?? [])],
      ),
      players: gs.players.map((p, i) =>
        i === 0 ? p : { ...p, leaderHand: [...(rot(gs.players, i)?.leaderHand ?? [])] },
      ),
    };
    const own = xLearnedFeatures(gs, 0);
    expect(own.length).toBe(XFEATS);
    expect(xLearnedFeatures(swapped, 0)).toEqual(own);
  });

  it("indexes every legal move and plays whole games in every seat", () => {
    const net = decodeXPolicyNet(testNetBytes());
    for (const [seed, n] of [
      [3, 3],
      [4, 7],
    ] as const) {
      let gs = all(seed, n);
      for (let guard = 0; gs.phase !== "game-over" && guard < 5000; guard++) {
        if (gs.phase === "selecting") {
          for (let i = 0; i < n; i++) {
            if (gs.selections[i] !== null) continue;
            const legal = getLegalActions(gs, i);
            expect(xLearnedActions(gs, i, legal).length).toBeGreaterThan(0);
            const a = xLearnedAction(gs, i, net);
            expect(legal).toContainEqual(a);
            if (a) gs = applySelection(gs, i, a);
          }
          if (gs.phase === "revealing") gs = applyReveal(gs);
        } else if (gs.phase === "revealing") {
          gs = applyReveal(gs);
        } else {
          const ap = getActivePlayer(gs);
          const a = xLearnedAction(gs, ap, net);
          expect(getLegalActions(gs, ap)).toContainEqual(a);
          if (a) gs = applyPendingAction(gs, ap, a);
        }
      }
      expect(gs.phase).toBe("game-over");
    }
  });
});

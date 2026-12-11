import { describe, expect, it } from "vitest";
import { createInitialState } from "../../game-engine";
import { getLegalActions } from "../../rules";
import type { GameState, WonderId } from "../../types";
import { makeCardId } from "../../types";
import { heuristicAction } from "./choose";
import { botFor, playGame } from "./self-play";

describe("heuristicAction (Architect)", () => {
  it("finishes whole games at every table size, base and Edifice, with legal moves only", () => {
    // `applySelection` / `applyPendingAction` reject any illegal move.
    for (let n = 3; n <= 7; n++) {
      for (const edifice of [false, true]) {
        const bots = Array.from({ length: n }, (_, i) => botFor(i % 2 ? "random" : "heuristic", n));
        const totals = playGame(100 + n, bots, edifice);
        expect(totals).toHaveLength(n);
      }
    }
  });

  it("gives the same position the same move", () => {
    const state = createInitialState({ playerCount: 5, seed: 9, sideMode: "random" });
    for (let seat = 0; seat < 5; seat++) {
      const first = heuristicAction(state, seat);
      expect(first).not.toBeNull();
      expect(getLegalActions(state, seat)).toContainEqual(first);
      expect(heuristicAction(state, seat)).toEqual(first);
    }
  });

  it("takes a free chained card over a similar one it must pay for", () => {
    const base = createInitialState({ playerCount: 3, seed: 4, sideMode: "A" });
    const wonders: WonderId[] = ["giza", "rhodes", "ephesos"];
    const aqueduct = makeCardId("Aqueduct", 2, 0);
    const state: GameState = {
      ...base,
      age: 2,
      turn: 1,
      players: base.players.map((p, i) => ({
        ...p,
        wonderId: wonders[i],
        side: "A",
        // An ordinary Age I city: Baths plus a spread of goods.
        tableau:
          i === 0
            ? ["Baths", "Lumber Yard", "Clay Pool", "Ore Vein", "Loom", "Glassworks"].map((name) =>
                makeCardId(name, 1, 0),
              )
            : [],
      })),
      hands: base.hands.map((h, i) =>
        i === 0 ? [aqueduct, makeCardId("Temple", 2, 0), makeCardId("Loom", 2, 0)] : h.slice(0, 3),
      ),
    };
    expect(heuristicAction(state, 0)).toEqual({
      type: "play-card",
      cardId: aqueduct,
      payment: { kind: "chain" },
    });
  });

  it("answers null when the seat has nothing to do", () => {
    const state = createInitialState({ playerCount: 3, seed: 2, sideMode: "random" });
    const decided: GameState = {
      ...state,
      selections: state.selections.map((s, i) =>
        i === 0 ? { type: "discard", cardId: state.hands[0][0] } : s,
      ),
    };
    expect(heuristicAction(decided, 0)).toBeNull();
  });
});

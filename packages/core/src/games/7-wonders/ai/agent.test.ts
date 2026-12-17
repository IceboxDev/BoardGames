import { describe, expect, it } from "vitest";
import { createInitialState } from "../game-engine";
import { getLegalActions } from "../rules";
import { chooseAiAction } from "./agent";
import { heuristicAction, tunedWeights } from "./heuristic";
import { learnedAction, loadLearnedNet } from "./learned";

describe("7 Wonders AI seats", () => {
  it("plays a legal action for every strategy without an agent", async () => {
    const gs = createInitialState({ playerCount: 5, seed: 1, sideMode: "random" });
    for (const strategy of ["tuned", "learned", "search", "random", "heuristic"] as const) {
      expect(getLegalActions(gs, 0)).toContainEqual(await chooseAiAction(gs, 0, strategy, null));
    }
  });

  it("plays Mason by the tuned weights of its table size", async () => {
    const gs = createInitialState({ playerCount: 6, seed: 5, sideMode: "random" });
    expect(await chooseAiAction(gs, 2, "tuned", null)).toEqual(
      heuristicAction(gs, 2, tunedWeights(6)),
    );
  });

  it("plays Scholar by the learned net", async () => {
    const gs = createInitialState({ playerCount: 4, seed: 6, sideMode: "random" });
    const net = await loadLearnedNet();
    expect(await chooseAiAction(gs, 3, "learned", null)).toEqual(learnedAction(gs, 3, net));
  });

  it("plays a search seat as Scholar without an agent", async () => {
    const gs = createInitialState({ playerCount: 3, seed: 4, sideMode: "random" });
    const net = await loadLearnedNet();
    expect(await chooseAiAction(gs, 1, "search", null)).toEqual(learnedAction(gs, 1, net));
  });

  it("plays as Scholar when the agent declines", async () => {
    const gs = createInitialState({ playerCount: 5, seed: 2, sideMode: "random" });
    let called = 0;
    const declining = async () => {
      called++;
      return null;
    };
    const net = await loadLearnedNet();
    expect(await chooseAiAction(gs, 0, "search", declining)).toEqual(learnedAction(gs, 0, net));
    expect(called).toBe(1);
  });

  it("uses the agent's action for a search seat, and never for any other", async () => {
    const gs = createInitialState({ playerCount: 5, seed: 3, sideMode: "random" });
    const chosen = getLegalActions(gs, 0)[0];
    let called = 0;
    const agent = async () => {
      called++;
      return chosen;
    };
    expect(await chooseAiAction(gs, 0, "search", agent)).toEqual(chosen);
    await chooseAiAction(gs, 0, "random", agent);
    await chooseAiAction(gs, 0, "heuristic", agent);
    await chooseAiAction(gs, 0, "tuned", agent);
    await chooseAiAction(gs, 0, "learned", agent);
    expect(called).toBe(1);
  });

  it("asks the agent in an expansion game too, and falls back to a legal move when it declines", async () => {
    const gs = createInitialState({
      playerCount: 4,
      seed: 5,
      sideMode: "random",
      leaders: true,
      cities: true,
      armada: true,
    });
    const legal = getLegalActions(gs, 2);
    const chosen = legal[legal.length - 1];
    let called = 0;
    const agent = async () => {
      called++;
      return chosen;
    };
    expect(await chooseAiAction(gs, 2, "search", agent)).toEqual(chosen);
    expect(await chooseAiAction(gs, 2, "learned", agent)).not.toBeNull();
    expect(called).toBe(1);
    const fallback = await chooseAiAction(gs, 2, "search", async () => null);
    const key = (a: unknown) => JSON.stringify(a);
    expect(legal.map(key)).toContain(key(fallback));
  });
});

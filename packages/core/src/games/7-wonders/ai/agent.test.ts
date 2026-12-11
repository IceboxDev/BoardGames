import { describe, expect, it } from "vitest";
import { createInitialState } from "../game-engine";
import { getLegalActions } from "../rules";
import { chooseAiAction } from "./agent";
import { heuristicAction } from "./heuristic";

describe("7 Wonders AI seats", () => {
  it("plays a legal action for every strategy without an agent", async () => {
    const gs = createInitialState({ playerCount: 5, seed: 1, sideMode: "random" });
    for (const strategy of ["random", "heuristic", "search"] as const) {
      expect(getLegalActions(gs, 0)).toContainEqual(await chooseAiAction(gs, 0, strategy, null));
    }
  });

  it("plays a search seat as Architect without an agent", async () => {
    const gs = createInitialState({ playerCount: 3, seed: 4, sideMode: "random" });
    expect(await chooseAiAction(gs, 1, "search", null)).toEqual(heuristicAction(gs, 1));
  });

  it("plays as Architect when the agent declines", async () => {
    const gs = createInitialState({ playerCount: 5, seed: 2, sideMode: "random" });
    let called = 0;
    const declining = async () => {
      called++;
      return null;
    };
    expect(await chooseAiAction(gs, 0, "search", declining)).toEqual(heuristicAction(gs, 0));
    expect(called).toBe(1);
  });

  it("uses the agent's action for a search seat, and never for a random or Architect one", async () => {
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
    expect(called).toBe(1);
  });
});

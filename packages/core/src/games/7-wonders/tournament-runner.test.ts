import { describe, expect, it } from "vitest";
import { sevenWondersSimulator } from "./tournament-runner";

describe("7 Wonders tournament simulator", () => {
  it("plays a whole game through the machine", async () => {
    const outcome = await sevenWondersSimulator.simulate({
      strategies: ["random", "random", "random", "random", "random"],
      seed: 7,
    });
    expect(outcome.kind).toBe("ranked");
    expect(outcome.kind === "ranked" && outcome.placements).toHaveLength(5);
  });

  it("plays Architect at a 3-player table with no search binary", async () => {
    const outcome = await sevenWondersSimulator.simulate({
      strategies: ["heuristic", "random", "heuristic"],
      seed: 3,
    });
    expect(outcome.kind === "ranked" && outcome.placements).toHaveLength(3);
  });
});

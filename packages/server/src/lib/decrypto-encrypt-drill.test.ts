import { describe, expect, it } from "vitest";
import { DrillClueProblem, drillInputs, drillRevealed } from "./decrypto-encrypt-drill.ts";

const drill = {
  keywords: ["chalk", "eclipse", "handcuffs", "comet"] as [string, string, string, string],
  tape: [[{ round: 1, clue: "Dover" }], [], [{ round: 1, clue: "wrists" }], []],
  round: 2,
  code: [3, 2, 4] as [3, 2, 4],
  clues: ["arrest", "corona", "tail"] as [string, string, string],
};

describe("encrypt drill reads", () => {
  it("reads the tape as revealed clues with their digits", () => {
    expect(drillRevealed(drill.tape)).toEqual([
      { round: 1, clue: "Dover", digit: 1 },
      { round: 1, clue: "wrists", digit: 3 },
    ]);
  });

  it("gives the decoder the keywords and never the interceptor", () => {
    const { decode, intercept } = drillInputs(drill);
    expect(decode.purpose).toBe("decode");
    expect(decode.keywords).toEqual(drill.keywords);
    expect(intercept.purpose).toBe("intercept");
    expect(intercept.keywords).toBeNull();
    expect(intercept.currentClues).toEqual(drill.clues);
    expect(JSON.stringify(intercept)).not.toContain("handcuffs");
  });

  it("refuses clues a game would refuse: the keyword itself, or a clue already on the tape", () => {
    expect(() => drillInputs({ ...drill, clues: ["handcuffs", "corona", "tail"] })).toThrow(
      DrillClueProblem,
    );
    expect(() => drillInputs({ ...drill, clues: ["WRISTS", "corona", "tail"] })).toThrow(
      DrillClueProblem,
    );
  });
});

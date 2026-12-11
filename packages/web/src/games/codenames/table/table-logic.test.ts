import { describe, expect, it } from "vitest";
import { clueAction, turnKeyOf, wordsAt } from "./table-logic";

describe("turnKeyOf", () => {
  it("counts finished turns only, so a live turn record doesn't move it", () => {
    const done = { end: "stopped" };
    const live = { end: null };
    expect(turnKeyOf([done, live], "guessing")).toBe("1:guessing");
    expect(turnKeyOf([done], "guessing")).toBe("1:guessing");
    expect(turnKeyOf([done, done], "clue")).toBe("2:clue");
  });
});

describe("wordsAt", () => {
  const cards = [{ word: "whale" }, { word: "Straße" }];
  it("prints the cards' words in capitals, a missing card as empty", () => {
    expect(wordsAt(cards, [1, 0, 7])).toEqual(["STRASSE", "WHALE", ""]);
  });
  it("takes no cards as none", () => {
    expect(wordsAt(cards, null)).toEqual([]);
    expect(wordsAt(cards, new Set([0]))).toEqual(["WHALE"]);
  });
});

describe("clueAction", () => {
  it("names targets only when some were chosen", () => {
    expect(clueAction("give-clue", "sea", 2, [])).toEqual({
      kind: "give-clue",
      clue: { word: "sea", count: 2 },
    });
    expect(clueAction("ask-clue", "sea", 2, [3, 4])).toEqual({
      kind: "ask-clue",
      clue: { word: "sea", count: 2 },
      targets: [3, 4],
    });
  });
});

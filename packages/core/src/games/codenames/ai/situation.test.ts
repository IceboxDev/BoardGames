import { describe, expect, it } from "vitest";
import type { ClueInput, GuessInput, PublicTurn } from "./agent";
import {
  closesTheBoard,
  clueSituation,
  clueUrgency,
  duetPace,
  effectiveOpponentNeed,
  guessSituation,
  opponentOwed,
  pendingTargets,
  readScore,
  urgencyOf,
} from "./situation";
import { stopStateOf } from "./stop-rule";

function clueInput(over: Partial<ClueInput> = {}): ClueInput {
  return {
    model: "codenames-expert",
    mode: "classic",
    language: "en",
    cards: [
      { index: 0, word: "car", kind: "own", revealed: true },
      { index: 1, word: "bus", kind: "own", revealed: false },
      { index: 2, word: "train", kind: "own", revealed: false },
      { index: 3, word: "piano", kind: "opponent", revealed: false },
      { index: 4, word: "ghost", kind: "assassin", revealed: false },
    ],
    history: [
      {
        by: "us",
        clue: { word: "vehicle", count: 2 },
        guesses: [{ word: "car", result: "own" }],
        intended: ["car", "bus"],
      },
    ],
    agentsLeft: 2,
    opponentAgentsLeft: 5,
    ...over,
  };
}

function guessInput(over: Partial<GuessInput> = {}): GuessInput {
  return {
    model: "codenames-expert",
    mode: "classic",
    language: "en",
    words: [{ index: 1, word: "bus" }],
    clue: { word: "rail", count: 1 },
    guessesLeft: 2,
    agentsLeft: 4,
    opponentAgentsLeft: 4,
    history: [],
    ...over,
  };
}

describe("codenames AI situation", () => {
  it("finds the spymaster's own leftovers", () => {
    expect(pendingTargets(clueInput())).toEqual([{ clue: "VEHICLE 2", words: ["bus"] }]);
  });

  it("one leftover: don't re-clue it, the +1 covers it", () => {
    const text = clueSituation(clueInput()).join("\n");
    expect(text).toMatch(/Exactly one leftover/);
    expect(text).toMatch(/VEHICLE 2 → BUS/);
  });

  it("goes for everything when the other team is one away", () => {
    expect(urgencyOf(4, 1)).toBe("desperate");
    expect(clueSituation(clueInput({ opponentAgentsLeft: 1 })).join("\n")).toMatch(/URGENT/);
    expect(guessSituation(guessInput({ opponentAgentsLeft: 1 })).urgency).toBe("desperate");
  });

  describe("the other team's owed words (game 83)", () => {
    // Game 83's endgame: the AI needs 2 (FLUT, RENNEN); the people need 3 and
    // their SCI-FI 3 just missed on its first touch — all three still owed.
    const game83: PublicTurn[] = [
      {
        by: "us",
        clue: { word: "Nacht", count: 3 },
        guesses: [
          { word: "Tau", result: "own" },
          { word: "Museum", result: "own" },
          { word: "Bar", result: "own" },
        ],
      },
      {
        by: "them",
        clue: { word: "tier", count: 3 },
        guesses: [
          { word: "Esel", result: "opponent" },
          { word: "Bulle", result: "opponent" },
          { word: "Schnecke", result: "opponent" },
        ],
      },
      {
        by: "us",
        clue: { word: "Kalorien", count: 2 },
        guesses: [
          { word: "Speck", result: "own" },
          { word: "Muffin", result: "own" },
        ],
      },
      {
        by: "them",
        clue: { word: "nazis", count: 2 },
        guesses: [
          { word: "Japan", result: "opponent" },
          { word: "Schädel", result: "opponent" },
        ],
      },
      {
        by: "us",
        clue: { word: "teuer", count: 2 },
        guesses: [
          { word: "Preis", result: "own" },
          { word: "Villa", result: "own" },
        ],
      },
      {
        by: "them",
        clue: { word: "sci-fi", count: 3 },
        guesses: [{ word: "Zauberer", result: "bystander" }],
      },
    ];
    const before = (over: Partial<ClueInput> = {}) =>
      clueInput({ history: game83, agentsLeft: 2, opponentAgentsLeft: 3, ...over });

    it("counts a clue in hand for all their agents as one turn from winning", () => {
      expect(opponentOwed(before())).toBe(3);
      expect(effectiveOpponentNeed(before())).toBe(1);
      expect(clueUrgency(before())).toBe("desperate");
      const text = clueSituation(before()).join("\n");
      expect(text).toMatch(/still owe 3 words/);
      expect(text).toMatch(/URGENT/);
    });

    it("tells the operatives and moves their stop rule too", () => {
      const g = guessInput({ history: game83, agentsLeft: 2, opponentAgentsLeft: 3 });
      expect(guessSituation(g).urgency).toBe("desperate");
      expect(stopStateOf(g)?.state.opponentNeed).toBe(1);
    });

    it("without the owed clue, 2 v 3 is an even race", () => {
      const settled = game83.slice(0, 5);
      expect(effectiveOpponentNeed(before({ history: settled }))).toBe(3);
      expect(clueUrgency(before({ history: settled }))).toBe("even");
      expect(clueSituation(before({ history: settled })).join("\n")).not.toMatch(/still owe/);
    });

    it("a +1 spent on an old word, or a 0 / ∞ clue, pays the debt down", () => {
      const cashed: PublicTurn[] = [
        ...game83,
        {
          by: "them",
          clue: { word: "zeit", count: 1 },
          guesses: [
            { word: "Zukunft", result: "opponent" },
            { word: "Riese", result: "opponent" },
          ],
        },
      ];
      expect(opponentOwed({ history: cashed, opponentAgentsLeft: 1 })).toBe(1);
      expect(opponentOwed({ history: cashed, opponentAgentsLeft: 5 })).toBe(2);
      const unlimited: PublicTurn[] = [
        ...game83,
        {
          by: "them",
          clue: { word: "mond", count: "unlimited" },
          guesses: [{ word: "Riese", result: "opponent" }],
        },
      ];
      expect(opponentOwed({ history: unlimited, opponentAgentsLeft: 5 })).toBe(2);
    });

    it("a partly owed clue: 4 left with 2 owed is two from winning", () => {
      const partly: PublicTurn[] = [
        {
          by: "them",
          clue: { word: "tier", count: 3 },
          guesses: [{ word: "Esel", result: "opponent" }],
        },
      ];
      expect(effectiveOpponentNeed({ history: partly, opponentAgentsLeft: 4 })).toBe(2);
      expect(clueUrgency(before({ history: partly, agentsLeft: 3, opponentAgentsLeft: 4 }))).toBe(
        "behind",
      );
    });
  });

  it("reads the other team's unfinished clue as a warning", () => {
    const text = guessSituation(
      guessInput({
        history: [
          {
            by: "them",
            clue: { word: "animal", count: 3 },
            guesses: [{ word: "owl", result: "opponent" }],
          },
        ],
      }),
    ).lines.join("\n");
    expect(text).toMatch(/ANIMAL 3 found only 1/);
  });

  it("explains 0 and ∞ clues", () => {
    expect(guessSituation(guessInput({ clue: { word: "x", count: 0 } })).lines.join()).toMatch(
      /NONE of your agents/,
    );
    expect(
      guessSituation(guessInput({ clue: { word: "x", count: "unlimited" } })).lines.join(),
    ).toMatch(/doesn't say how many/);
  });

  it("∞ tells the guessers how many are left and how many the clue itself holds", () => {
    const text = guessSituation(
      guessInput({
        clue: { word: "rail", count: "unlimited" },
        agentsLeft: 3,
        history: [
          {
            by: "us",
            clue: { word: "vehicle", count: 2 },
            guesses: [{ word: "car", result: "own" }],
          },
        ],
      }),
    ).lines.join("\n");
    expect(text).toMatch(/VEHICLE: 1\) are ALL 3/);
    expect(text).toMatch(/RAIL itself points to 2 \(3 left − 1 owed\)/);
  });

  it("an ∞ with nothing owed is not the agreement", () => {
    const text = guessSituation(
      guessInput({ clue: { word: "rail", count: "unlimited" } }),
    ).lines.join("\n");
    expect(text).toMatch(/not your team's ∞ agreement/);
  });

  it("the ∞ agreement: k owed (public count) + the clue's own X = every agent left, k ≥ 1", () => {
    // VEHICLE 2 found 1 → k = 1 owed (BUS); TRAIN is the only other agent: X = 1.
    expect(closesTheBoard(clueInput(), [2])).toBe(true);
    // A clue for both counts the owed word in X: 2 + 1 ≠ 2, so it carries its number.
    expect(closesTheBoard(clueInput(), [1, 2])).toBe(false);
    expect(closesTheBoard(clueInput(), [])).toBe(false);
    // Nothing owed: never ∞, even for every agent left (it would read as X = 0).
    expect(closesTheBoard(clueInput({ history: [] }), [2])).toBe(false);
    expect(closesTheBoard(clueInput({ history: [] }), [1, 2])).toBe(false);
    // Duet keeps the same agreement.
    expect(closesTheBoard(clueInput({ mode: "duet" }), [2])).toBe(true);
  });

  it("game 68: FANFARE for the last agent, with GLASS 4's miss counted owed, is FANFARE 1", () => {
    // GLASS 4 found 3 (its 4th was found later), so the table counts 1 owed; 1 + 1 ≠ 1 left.
    const input = clueInput({
      cards: [
        { index: 0, word: "factory", kind: "own", revealed: true },
        { index: 1, word: "trumpet", kind: "own", revealed: false },
      ],
      history: [
        {
          by: "us",
          clue: { word: "glass", count: 4 },
          guesses: ["crystal", "pipe", "round"].map((word) => ({ word, result: "own" as const })),
          intended: ["crystal", "pipe", "factory", "round"],
        },
      ],
      agentsLeft: 1,
    });
    expect(closesTheBoard(input, [1])).toBe(false);
    expect(closesTheBoard({ ...input, history: [] }, [1])).toBe(false);
  });

  it("the owed words must really be the rest, or the sum would mislead", () => {
    // VEHICLE 2 found 1 (k = 1) but its intended BUS is already up: TRAIN + a phantom.
    const input = clueInput({
      cards: [
        { index: 1, word: "bus", kind: "own", revealed: true },
        { index: 2, word: "train", kind: "own", revealed: false },
        { index: 5, word: "plane", kind: "own", revealed: false },
      ],
      agentsLeft: 2,
    });
    expect(closesTheBoard(input, [2])).toBe(false);
  });

  it("each earlier clue's miss must be its own word still face down", () => {
    const glass = {
      by: "us" as const,
      clue: { word: "glass", count: 4 },
      guesses: ["crystal", "pipe", "round"].map((word) => ({ word, result: "own" as const })),
      intended: ["crystal", "pipe", "factory", "round"],
    };
    const board = (factoryUp: boolean) =>
      clueInput({
        cards: [
          { index: 0, word: "factory", kind: "own", revealed: factoryUp },
          { index: 1, word: "trumpet", kind: "own", revealed: false },
          { index: 2, word: "nerve", kind: "own", revealed: !factoryUp },
        ],
        history: [glass],
        agentsLeft: 2,
      });
    // FACTORY (GLASS's 4th) still hidden: FANFARE for TRUMPET + the owed FACTORY = ∞.
    expect(closesTheBoard(board(false), [1])).toBe(true);
    // FACTORY went in another round: GLASS owes nothing real, NERVE is undescribed —
    // ∞ would send them looking for a 4th GLASS word. FANFARE 1.
    expect(closesTheBoard(board(true), [1])).toBe(false);
  });

  it("tells the spymaster which clue becomes ∞", () => {
    expect(clueSituation(clueInput()).join("\n")).toMatch(
      /exactly the other 1 agent .* is given as ∞/,
    );
    expect(clueSituation(clueInput({ history: [] })).join("\n")).not.toMatch(/∞/);
  });

  it("scores a reader's ranking: hits in order, then the price of the miss", () => {
    const kinds = ["own", "own", "bystander", "assassin"] as const;
    const kindOf = (c: number) => kinds[c];
    const sure = (...cards: number[]) => cards.map((card) => ({ card, confidence: 0.9 }));
    expect(readScore(sure(0, 1), kindOf, 2, [0, 1])).toBe(2);
    expect(readScore(sure(0, 3), kindOf, 2, [0, 1])).toBe(-5);
    expect(readScore(sure(2, 0), kindOf, 2, [0])).toBeCloseTo(-0.65); // first-touch miss, target unread
    expect(readScore(sure(2), kindOf, 1, [])).toBeCloseTo(-0.4);
  });

  it("stops where an operative would stop: a long shot earns nothing", () => {
    // CYCLONE 3 (traced): HURRICANE and TORNADO sure, then ICE at 25 % — ours by luck.
    const kinds = ["own", "own", "own", "own"] as const;
    const kindOf = (c: number) => kinds[c];
    const read = [
      { card: 0, confidence: 0.93 },
      { card: 1, confidence: 0.9 },
      { card: 2, confidence: 0.25 },
    ];
    expect(readScore(read, kindOf, 3, [0, 1])).toBe(2);
    // The first touch is always taken, however unsure.
    expect(readScore([{ card: 3, confidence: 0.2 }], kindOf, 1, [3])).toBe(1);
  });

  it("a stretch that lands one loses to the clean clue; a big clue that reads cleanly wins", () => {
    const kinds = ["own", "own", "own", "own", "bystander", "opponent"] as const;
    const kindOf = (c: number) => kinds[c];
    // ODOR 4 (traced): SOCK sure, then BONE at 35 % — three targets never read.
    const stretch = readScore(
      [
        { card: 0, confidence: 0.82 },
        { card: 1, confidence: 0.35 },
        { card: 2, confidence: 0.33 },
      ],
      kindOf,
      4,
      [0, 1, 2, 3],
    );
    const single = readScore([{ card: 0, confidence: 0.95 }], kindOf, 1, [0]);
    expect(stretch).toBeLessThan(single);
    const clean = readScore(
      [0, 1, 2].map((card) => ({ card, confidence: 0.8 })),
      kindOf,
      3,
      [0, 1, 2],
    );
    expect(clean).toBeGreaterThan(single);
    // Handing the other team a point is never worth it.
    const handsOver = readScore(
      [0, 5, 1].map((card) => ({ card, confidence: 0.8 })),
      kindOf,
      3,
      [0, 1],
    );
    expect(handsOver).toBeLessThan(single);
  });
});

describe("the race shifts a clue's risks", () => {
  const kinds = ["own", "own", "own", "bystander", "opponent", "assassin"] as const;
  const kindOf = (c: number) => kinds[c];
  // A 3 that reads 2-for-3 against a clean 2.
  const bigRead = [
    { card: 0, confidence: 0.9 },
    { card: 1, confidence: 0.8 },
    { card: 3, confidence: 0.4 },
  ];
  const big = (u: Parameters<typeof readScore>[4]) => readScore(bigRead, kindOf, 3, [0, 1, 2], u);
  const two = (u: Parameters<typeof readScore>[4]) =>
    readScore(
      [0, 1].map((card) => ({ card, confidence: 0.9 })),
      kindOf,
      2,
      [0, 1],
      u,
    );

  it("behind, a 3 that lands 2 costs next to nothing over a clean 2; ahead, it costs more", () => {
    expect(big("behind")).toBeGreaterThan(two("behind") - 0.15);
    expect(big("desperate")).toBeGreaterThan(two("desperate") - 0.06);
    expect(two("ahead") - big("ahead")).toBeGreaterThan(two("even") - big("even"));
    expect(two("even") - big("even")).toBeGreaterThan(two("behind") - big("behind"));
  });

  it("a miss costs more ahead than behind; the assassin is fatal whatever the score", () => {
    const miss = (u: Parameters<typeof readScore>[4]) =>
      readScore([{ card: 4, confidence: 0.9 }], kindOf, 1, [], u);
    expect(miss("ahead")).toBeLessThan(miss("even"));
    expect(miss("behind")).toBeGreaterThan(miss("even"));
    for (const u of ["desperate", "behind", "even", "ahead"] as const) {
      expect(readScore([{ card: 5, confidence: 0.9 }], kindOf, 1, [], u)).toBe(-6);
    }
  });

  it("reads a Duet race off the timer", () => {
    const duet = (agentsLeft: number, turnsLeft: number) =>
      clueUrgency({
        model: "codenames-expert",
        mode: "duet",
        language: "en",
        cards: [],
        history: [],
        agentsLeft,
        turnsLeft,
      });
    expect(duet(5, 1)).toBe("desperate");
    expect(duet(9, 4)).toBe("behind");
    expect(duet(3, 5)).toBe("ahead");
    expect(duet(6, 4)).toBe("even");
  });

  it("reads a Duet timer as shared once it knows both sides' agents", () => {
    const duet = (agentsLeft: number, turnsLeft: number, totalAgentsLeft: number): ClueInput => ({
      model: "codenames-expert",
      mode: "duet",
      language: "en",
      cards: [],
      history: [],
      agentsLeft,
      turnsLeft,
      totalAgentsLeft,
    });
    // 6 of ours, 6 tokens: the old read says "ahead"; we give only 3 of those clues.
    expect(clueUrgency({ ...duet(6, 6, 9), totalAgentsLeft: undefined })).toBe("ahead");
    expect(duetPace(duet(6, 6, 9))).toEqual({ ownClues: 3, pace: 2 });
    // Behind from a pace above 1.4 ("bold", the default since 2026-12-07).
    expect(clueUrgency(duet(6, 6, 9))).toBe("behind");
    expect(duetPace(duet(4, 6, 7))?.pace).toBeCloseTo(4 / 3);
    expect(clueUrgency(duet(4, 6, 7))).toBe("even");
    expect(clueUrgency(duet(7, 6, 10))).toBe("behind");
    expect(clueUrgency(duet(2, 6, 4))).toBe("ahead");
    expect(clueUrgency(duet(3, 1, 3))).toBe("desperate");
    const lines = clueSituation(duet(7, 6, 10)).join(" ");
    expect(lines).toContain("you give about 3 more");
    expect(lines).toContain("be bold");
  });
});

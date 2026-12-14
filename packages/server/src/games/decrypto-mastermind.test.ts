import type { EncryptInput } from "@boardgames/core/games/decrypto/ai/agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  adjudicateOrRetry,
  armModelsOf,
  asArm,
  type Candidate,
  codeChance,
  columnLines,
  coverLine,
  guessNote,
  leakingPositions,
  legalCandidate,
  likeliestCode,
  meanRow,
  nameability,
  normalizeRow,
  poolCandidates,
  REFINE_AT,
  rankTriples,
  readersFor,
  refineLensText,
  searchNote,
  shouldRefine,
  tokenCosts,
  tripleValue,
  unknownFlags,
  variantOf,
} from "./decrypto-mastermind";

const INPUT: EncryptInput = {
  model: "decrypto-expert",
  keywords: ["OCEAN", "TRAIN", "CANDLE", "TIGER"],
  code: [3, 1, 4],
  round: 2,
  ownRevealedClues: [],
  oppRevealedClues: [],
  forbiddenClues: ["salt"],
  ownDecodeMistakes: [],
  tokens: {
    own: { interceptions: 0, miscommunications: 0 },
    opp: { interceptions: 0, miscommunications: 0 },
  },
  variant: "standard",
  decoder: "decrypto-hard",
  interceptor: null,
};

const sure = (digit: number) => normalizeRow([1, 2, 3, 4].map((d) => (d === digit ? 97 : 1)));
const flat = normalizeRow([25, 25, 25, 25]);

describe("probability tables", () => {
  it("normalizes and floors a row", () => {
    const row = normalizeRow([100, 0, 0, 0]);
    expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(Math.min(...row)).toBeGreaterThan(0);
    expect(normalizeRow([0, 0, 0, 0])).toEqual(flat);
    expect(meanRow([sure(1), sure(2)])[0]).toBeCloseTo(meanRow([sure(1), sure(2)])[1]);
  });

  it("gives the code chances over the 24 legal codes", () => {
    expect(codeChance([flat, flat, flat], [1, 2, 3])).toBeCloseTo(1 / 24);
    expect(codeChance([sure(3), sure(1), sure(4)], [3, 1, 4])).toBeGreaterThan(0.85);
    expect(likeliestCode([sure(3), sure(1), sure(4)])).toEqual([3, 1, 4]);
    // Elimination: two sure rows decide the third among the remaining digits.
    expect(likeliestCode([sure(2), sure(4), normalizeRow([30, 25, 25, 20])])).toEqual([2, 4, 1]);
  });
});

describe("token costs", () => {
  it("prices a game-losing token higher and ignores interception in round 1", () => {
    expect(tokenCosts(INPUT)).toMatchObject({ miscommunication: 1, interception: 1 });
    expect(tokenCosts({ ...INPUT, round: 1 }).interception).toBe(0);
    const late = {
      ...INPUT,
      tokens: {
        own: { interceptions: 0, miscommunications: 1 },
        opp: { interceptions: 1, miscommunications: 0 },
      },
    };
    expect(tokenCosts(late)).toMatchObject({ miscommunication: 4, interception: 4 });
    // Variant: a miscommunication also feeds the interceptor's pool.
    expect(tokenCosts({ ...INPUT, variant: "interceptor" }).miscommunication).toBe(2);
  });

  it("values a sure decode that leaks less than a sure decode that doesn't", () => {
    const costs = { miscommunication: 1, interception: 1, exposure: 1.2 };
    expect(tripleValue(1, 0, costs)).toBeGreaterThan(tripleValue(1, 0.5, costs));
    expect(tripleValue(0.9, 0, costs)).toBeGreaterThan(tripleValue(0.6, 0, costs));
  });
});

describe("choosing the triple", () => {
  it("prefers clues the decoder reads and the interceptor doesn't", () => {
    const c = (clue: string, decode: Candidate["decode"], intercept: Candidate["intercept"]) => ({
      clue,
      decode,
      intercept,
      exposure: 0,
    });
    const pools: [Candidate[], Candidate[], Candidate[]] = [
      [c("wax", sure(3), sure(3)), c("vigil", sure(3), flat)],
      [c("ocean", sure(1), flat), c("vague", flat, flat)],
      [c("stripes", sure(4), flat)],
    ];
    const ranked = rankTriples(pools, [3, 1, 4], {
      miscommunication: 1,
      interception: 1,
      exposure: 0.6,
    });
    expect(ranked[0]?.clues).toEqual(["vigil", "ocean", "stripes"]);
    expect(ranked).toHaveLength(4);
  });

  it("charges a clue that gives its keyword away", () => {
    const costs = { miscommunication: 1, interception: 1, exposure: 1.2 };
    expect(tripleValue(1, 0, costs, 0)).toBeGreaterThan(tripleValue(1, 0, costs, 1));
    expect(nameability(["cage", "prison", "bird"], "cage")).toBe(1);
    expect(nameability(["prison", "Cages", "bird"], "cage")).toBe(0.6);
    expect(nameability(["prison", "zoo", "bird"], "cage")).toBe(0);
  });

  it("keeps only legal, distinct candidates per position", () => {
    expect(legalCandidate("Tigers", INPUT)).toBe(false);
    expect(legalCandidate("salt", INPUT)).toBe(false);
    expect(legalCandidate("  ", INPUT)).toBe(false);
    expect(legalCandidate("x".repeat(41), INPUT)).toBe(false);
    expect(legalCandidate("stripes", INPUT)).toBe(true);
    const pools = poolCandidates(INPUT, [
      [["wax", "Wax"], ["rails"], ["stripes", "tiger"]],
      [["wick"], ["Rails", "salt"], ["jungle"]],
    ]);
    expect(pools).toEqual([["wax", "wick"], ["rails"], ["stripes", "jungle"]]);
  });

  it("stands in three people for a human decoder and none for a round-1 interceptor", () => {
    const tierModel = (tier: string) => `model:${tier}`;
    expect(readersFor(INPUT, tierModel).decode).toEqual(["model:decrypto-hard"]);
    expect(readersFor(INPUT, tierModel).intercept).toHaveLength(2);
    expect(readersFor({ ...INPUT, decoder: null }, tierModel).decode).toHaveLength(3);
    expect(readersFor({ ...INPUT, round: 1 }, tierModel).intercept).toEqual([]);
  });
});

describe("debrief notes", () => {
  it("explains the pick: links, cover from the rival's read, play-outs, runner-ups", () => {
    const row = (a: number, b: number, c: number, d: number) => normalizeRow([a, b, c, d]);
    const pools: Candidate[][] = [
      [{ clue: "salt", decode: row(1, 0, 0, 0), intercept: row(10, 60, 20, 10), exposure: 0.1 }],
      [{ clue: "rails", decode: row(0, 1, 0, 0), intercept: row(5, 80, 10, 5), exposure: 0 }],
      [{ clue: "wick", decode: row(0, 0, 1, 0), intercept: row(30, 10, 50, 10), exposure: 0 }],
    ];
    const input = { ...INPUT, code: [1, 2, 3] as EncryptInput["code"], round: 3 };
    const ranked = [
      {
        clues: ["salt", "rails", "wick"] as [string, string, string],
        decode: 0.9,
        intercept: 0.1,
        exposure: 0.1,
        value: -1,
      },
      {
        clues: ["tide", "rails", "wick"] as [string, string, string],
        decode: 0.8,
        intercept: 0.2,
        exposure: 0,
        value: -2,
      },
    ];
    const note = searchNote(
      input,
      ranked[0] as (typeof ranked)[number],
      pools,
      ranked,
      [
        {
          ...(ranked[0] as (typeof ranked)[number]),
          estimate: { decode: 0.7, intercept: 0.3 },
          decodeHits: "2/2",
          interceptHits: "0/2",
        },
      ],
      new Map([["salt", "ocean → sea salt"]]),
    );
    expect(note.clues[0]?.link).toBe("ocean → sea salt");
    expect(note.clues[0]?.cover).toContain("column 2");
    expect(note.clues[1]?.cover).toContain("true column (");
    expect(note.search?.playOut).toEqual({ decode: "2/2", intercept: "0/2" });
    expect(note.search?.alternatives.map((a) => a.clues[0])).toEqual(["tide"]);
    expect(note.search?.pooled).toEqual([1, 1, 1]);
  });

  it("a round-1 cover says the rival has nothing to read against", () => {
    expect(coverLine(normalizeRow([1, 1, 1, 1]), 2, 1)).toContain("Round 1");
  });

  it("reads a table's column lines in either shape", () => {
    expect(columnLines("1: sea things\n2: trains\n3: light\n4: big cats")).toEqual([
      "sea things",
      "trains",
      "light",
      "big cats",
    ]);
    expect(columnLines("1 = water; 3 = fire")).toEqual(["water", null, "fire", null]);
    expect(columnLines("no idea")).toBeNull();
  });

  it("keeps distinct legal candidates and the averaged chances", () => {
    const note = guessNote(
      {
        model: "decrypto-expert",
        purpose: "intercept",
        keywords: null,
        currentClues: ["a", "b", "c"],
        targetRevealedClues: [],
        pastDecodeMistakes: [],
        round: 2,
      },
      [2, 1, 4],
      {
        why: ["salt is sea", "rails", "stripes"],
        rows: [normalizeRow([1, 3, 0, 0]), normalizeRow([1, 0, 0, 0]), normalizeRow([0, 0, 0, 1])],
        candidates: [
          { code: [2, 1, 4], from: "table" },
          { code: [2, 1, 4], from: "one-call" },
          { code: [1, 1, 4], from: "table" },
          { code: [3, 1, 4], from: "average" },
        ],
        verdict: "  column 2   fits salt  ",
      },
    );
    expect(note.candidates).toEqual([
      { code: [2, 1, 4], from: "table" },
      { code: [3, 1, 4], from: "average" },
    ]);
    expect(note.picks[0]?.chances?.[1]).toBeCloseTo(0.75, 1);
    expect(note.verdict).toBe("column 2 fits salt");
  });
});

describe("bench arms", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads no flags at all outside benches", () => {
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "");
    expect(armModelsOf("decrypto-expert:fable")).toEqual({});
    expect(variantOf("decrypto-expert:cal+refine").calibrate).toBe(false);
    expect(unknownFlags("decrypto-expert:nonsense")).toEqual([]);
  });

  it("pins models per arm and parses the new switches", () => {
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "1");
    expect(armModelsOf("decrypto-hard:fable")).toEqual({ smart: "anthropic:claude-fable-5-2" });
    expect(armModelsOf("decrypto-expert:smart-opus+balanced-fable")).toEqual({
      smart: "anthropic:claude-opus-5-5",
      balanced: "anthropic:claude-fable-5-2",
    });
    const v = variantOf("decrypto-expert:fable+cal+readmed+refine+prism+ana1");
    expect(v).toMatchObject({ calibrate: true, readEffort: "medium", refine: true });
    // Model and guess flags are not lenses.
    expect(v.lenses).toEqual(["prism"]);
  });

  it("names the flags it does not know (benches refuse them)", () => {
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "1");
    expect(unknownFlags("decrypto-expert:fable+cal+joint+verify+gpt9")).toEqual(["verify", "gpt9"]);
    expect(unknownFlags("decrypto-expert:smart-fable+tables+deep")).toEqual([]);
  });

  it("carries an arm's models through async work", async () => {
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "1");
    const seen = await asArm("decrypto-expert:fable", async () => {
      await Promise.resolve();
      return asArm("decrypto-hard", () => armModelsOf("decrypto-hard"));
    });
    expect(seen).toEqual({});
  });
});

describe("refine", () => {
  const costs = tokenCosts(INPUT);
  const cand = (clue: string, digit: number): Candidate => ({
    clue,
    decode: sure(digit),
    intercept: sure(digit),
    exposure: 0,
  });

  it("runs only with interception at stake, a likely interception and time left", () => {
    expect(shouldRefine(REFINE_AT, costs, 60_000)).toBe(true);
    expect(shouldRefine(REFINE_AT - 0.01, costs, 60_000)).toBe(false);
    expect(shouldRefine(0.9, costs, 10_000)).toBe(false);
    expect(shouldRefine(0.9, tokenCosts({ ...INPUT, round: 1 }), 60_000)).toBe(false);
  });

  it("finds the clues the rival's reader files under their true column, worst first", () => {
    // code 3-1-4: "wax" is read as column 3 (true), "rails" as 2 (false), "stripes" as 4 (true).
    const pools = [[cand("wax", 3)], [cand("rails", 2)], [cand("stripes", 4)]];
    const top = {
      clues: ["wax", "rails", "stripes"] as [string, string, string],
      decode: 0.9,
      intercept: 0.7,
      exposure: 0,
      value: 0,
    };
    const leaks = leakingPositions(INPUT, pools, top);
    expect(leaks.map((l) => l.pos).sort()).toEqual([0, 2]);
    expect(leaks[0]?.truth).toBeGreaterThan(0.9);
  });

  it("always names at least the worst position, and words the lens with the reading", () => {
    const pools = [[cand("a", 1)], [cand("b", 3)], [cand("c", 2)]];
    const top = {
      clues: ["a", "b", "c"] as [string, string, string],
      decode: 0.9,
      intercept: 0.4,
      exposure: 0,
      value: 0,
    };
    const leaks = leakingPositions(INPUT, pools, top);
    expect(leaks).toHaveLength(1);
    const text = refineLensText(INPUT, ["1: sea\n2: rail"], leaks);
    expect(text).toContain("1: sea");
    expect(text).toContain(`position ${(leaks[0]?.pos ?? 0) + 1}`);
  });
});

describe("adjudicateOrRetry", () => {
  const verdict = { code: [1, 2, 3], review: "ok", reasons: [] };

  it("answers at high effort when that works", async () => {
    const efforts: string[] = [];
    const v = await adjudicateOrRetry(
      async (e) => {
        efforts.push(e);
        return verdict;
      },
      100_000,
      () => 0,
    );
    expect(v).toBe(verdict);
    expect(efforts).toEqual(["high"]);
  });

  it("retries an unreadable answer once at medium effort while time allows", async () => {
    const efforts: string[] = [];
    const v = await adjudicateOrRetry(
      async (e) => {
        efforts.push(e);
        if (e === "high") throw new Error("No object generated");
        return verdict;
      },
      100_000,
      () => 0,
    );
    expect(v).toBe(verdict);
    expect(efforts).toEqual(["high", "medium"]);
  });

  it("gives up without a retry when the deadline is near", async () => {
    await expect(
      adjudicateOrRetry(
        async () => {
          throw new Error("No object generated");
        },
        5_000,
        () => 0,
      ),
    ).rejects.toThrow(/No object/);
  });
});

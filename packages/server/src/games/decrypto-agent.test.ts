import { afterEach, describe, expect, it, vi } from "vitest";
import { modelForTier, pluralityNames, pooledCandidates, tierOf } from "./decrypto-agent";
import { guessFlagsOf, keywordFlagsOf, unknownFlags, variantOf } from "./decrypto-mastermind";

describe("tiers", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads the tier before a bench arm's flags", () => {
    expect(tierOf("decrypto-hard:fable")).toBe("decrypto-hard");
    expect(tierOf("decrypto-medium:x+y")).toBe("decrypto-medium");
    expect(tierOf("gpt-5.1")).toBe("decrypto-hard");
    expect(tierOf("anything-else")).toBe("decrypto-expert");
  });

  it("pins a tier's model only inside benches", () => {
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "1");
    expect(modelForTier("decrypto-hard:fable")).toBe("anthropic:claude-fable-5-2");
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "");
    expect(modelForTier("decrypto-hard:fable")).toBe(modelForTier("decrypto-hard"));
  });
});

describe("keyword tiebreak switches", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("are known flags, read only inside benches, and never touch the search or the guess", () => {
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "1");
    const tier = "decrypto-expert:kwjudge+kwnodeck+kwexact";
    expect(unknownFlags(tier)).toEqual([]);
    expect(keywordFlagsOf(tier)).toEqual(["kwexact", "kwjudge", "kwnodeck"]);
    expect(guessFlagsOf(tier)).toEqual([]);
    expect(variantOf(tier)).toEqual(variantOf("decrypto-expert:base"));
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "");
    expect(keywordFlagsOf(tier)).toEqual([]);
  });

  it("knows the arbiter guess switch", () => {
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "1");
    expect(unknownFlags("decrypto-expert:arb")).toEqual([]);
    expect(guessFlagsOf("decrypto-expert:arb")).toEqual(["arb"]);
  });
});

describe("pluralityNames", () => {
  it("takes, per column, the word most namings share (plural and case folded)", () => {
    expect(
      pluralityNames([
        ["Ocean", "tiger", "candle", "moss"],
        ["oceans", "lion", "candle", "ivy"],
        ["sea", "lion", "wax", "fern"],
      ]),
    ).toEqual(["Ocean", "lion", "candle", "moss"]);
  });

  it("keeps the earliest naming on a tie and skips blanks", () => {
    expect(
      pluralityNames([
        ["a1", "", "x", "y"],
        ["b1", "", "x", "z"],
      ]),
    ).toEqual(["a1", "", "x", "y"]);
  });
});

describe("pooledCandidates", () => {
  it("pools brainstorms per column: final names vote, candidates add chance", () => {
    const pooled = pooledCandidates([
      {
        keywords: ["ship", "b", "c", "d"],
        candidates: [
          [
            { word: "boat", chance: 0.6 },
            { word: "ship", chance: 0.3 },
          ],
          [],
          [],
          [],
        ],
      },
      { keywords: ["Ships", "b", "c", "d"], candidates: null },
    ]);
    expect(pooled[0]?.[0]).toMatchObject({ word: "ship", votes: 2 });
    expect(pooled[0]?.[1]).toMatchObject({ word: "boat", votes: 0, chance: 0.6 });
  });
});

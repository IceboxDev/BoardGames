import type { GuessNote } from "@boardgames/core/games/decrypto/notes";
import type { DecryptoContext } from "@boardgames/core/games/decrypto/types";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type BenchGame,
  eligibleItems,
  isVoidGame,
  parseArms,
  playedAs,
  SURVIVED_ALL,
  scoreGame,
  softLeak,
  trueCodeChance,
} from "./decrypto-bench-lib";

const tx = (round: number, team: 0 | 1, clues: string[] | null, code = "123") => ({
  round,
  team,
  tier: "decrypto-expert",
  code,
  clues,
  decode: code,
  intercept: null,
});

const game = (label: string, clues2: string[]): BenchGame => ({
  label,
  seed: 1,
  transcript: [tx(1, 0, ["a", "b", "c"]), tx(1, 1, ["d", "e", "f"]), tx(2, 0, clues2, "214")],
});

describe("void games", () => {
  it("are games any stand-in played, or marked void", () => {
    expect(isVoidGame(game("ok", ["x", "y", "z"]))).toBe(false);
    expect(isVoidGame(game("outage", ["signal 2.1", "signal 2.2", "signal 2.3"]))).toBe(true);
    expect(isVoidGame({ ...game("ok", ["x", "y", "z"]), void: true })).toBe(true);
  });
});

describe("eligible interception items", () => {
  it("takes round 2+ transmissions of non-void games, with the table before them", () => {
    const items = eligibleItems([
      game("ok", ["x", "y", "z"]),
      game("outage", ["signal 2.1", "signal 2.2", "signal 2.3"]),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "ok-1-0-2-x|y|z",
      round: 2,
      code: "214",
      searched: false,
    });
    expect(items[0]?.table.map((t) => t.clue)).toEqual(["a", "b", "c"]);
  });

  it("splits by a hash of the id, so a set is the same on every machine", () => {
    const a = eligibleItems([game("ok", ["x", "y", "z"])])[0]?.split;
    const b = eligibleItems([game("ok", ["x", "y", "z"])])[0]?.split;
    expect(a).toBe(b);
    expect(eligibleItems([game("ok", ["x", "y", "z"])], 1)[0]?.split).toBe("holdout");
    expect(eligibleItems([game("ok", ["x", "y", "z"])], 0)[0]?.split).toBe("tune");
  });
});

describe("arms", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("strips a replica mark and refuses flags outside benches", () => {
    expect(playedAs("decrypto-expert:fable#2")).toBe("decrypto-expert:fable");
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "");
    expect(() => parseArms(["decrypto-expert:fable"])).toThrow(/DECRYPTO_BENCH_VARIANTS/);
  });

  it("refuses unknown flags and a name listed twice; allows replicas", () => {
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "1");
    expect(() => parseArms(["decrypto-expert:fabel"])).toThrow(/unknown flags fabel/);
    expect(() => parseArms(["decrypto-expert", "decrypto-expert"])).toThrow(/twice/);
    const arms = parseArms(["decrypto-expert", "decrypto-expert#2", "decrypto-expert:fable"]);
    expect(arms[0]?.hash).toBe(arms[1]?.hash);
    expect(arms[2]?.hash).not.toBe(arms[0]?.hash);
  });

  it("refuses two different names for one config", () => {
    vi.stubEnv("DECRYPTO_BENCH_VARIANTS", "1");
    // "base" is a no-op flag: the same search as no flags at all.
    expect(() => parseArms(["decrypto-expert", "decrypto-expert:base"])).toThrow(/one config/);
  });
});

describe("leak-bench judges", () => {
  const note = (chances: (number[] | null)[]) =>
    ({
      picks: chances.map((c, i) => ({ digit: i + 1, why: null, chances: c })),
    }) as unknown as GuessNote;

  it("reads the true code's chance from a judge's per-clue chances", () => {
    const sure = note([
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
    ]);
    expect(trueCodeChance(sure, [1, 2, 3])).toBeGreaterThan(0.9);
    expect(trueCodeChance(sure, [3, 2, 1])).toBeLessThan(0.05);
  });

  it("gives null for a judge that kept no chances", () => {
    expect(trueCodeChance(note([null, [1, 0, 0, 0], [0, 1, 0, 0]]), [1, 2, 3])).toBeNull();
    expect(trueCodeChance(null, [1, 2, 3])).toBeNull();
  });

  it("averages chances, falling back to hits", () => {
    expect(
      softLeak([
        { tier: "a", guess: "123", hit: true, p: 0.5 },
        { tier: "b", guess: "123", hit: true, p: null },
      ]),
    ).toBeCloseTo(0.75);
    expect(softLeak([])).toBeNull();
  });
});

describe("trajectory scoring", () => {
  const ctx = (rounds: [boolean, boolean][], winner: 0 | 1, lastRound: number) =>
    ({
      history: rounds.map((r, i) => ({
        round: i + 1,
        transmissions: [{ team: 0, resolved: { intercepted: r[0], miscommunicated: r[1] } }],
      })),
      result: {
        winner,
        reason: winner === 1 ? "interceptor-tokens" : "survived",
        rounds: lastRound,
      },
    }) as unknown as DecryptoContext;

  it("scores a loss by the round of the interceptor's second token", () => {
    const s = scoreGame(
      ctx(
        [
          [false, false],
          [true, false],
          [false, false],
          [true, false],
        ],
        1,
        4,
      ),
    );
    expect(s).toMatchObject({ survived: 4, firstInterception: 2 });
    expect(s.byRound).toHaveLength(4);
  });

  it("scores a game never beaten one past the last round", () => {
    const s = scoreGame(
      ctx(
        [
          [false, false],
          [false, false],
          [true, false],
          [false, false],
          [false, false],
        ],
        0,
        5,
      ),
    );
    expect(s).toMatchObject({ survived: SURVIVED_ALL, firstInterception: 3 });
  });
});

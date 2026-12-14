import { describe, expect, it } from "vitest";
import { pairedT, signTest, sprt } from "./bench-stats";

describe("signTest", () => {
  it("is 1 with no discordant pairs and symmetric in its arguments", () => {
    expect(signTest(0, 0)).toBe(1);
    expect(signTest(21, 7)).toBeCloseTo(signTest(7, 21), 12);
  });

  it("matches the exact binomial tail (the adjudicated v plain interception result)", () => {
    // 2 · P(X ≤ 7 | n 28, ½) = 0.01254…
    expect(signTest(21, 7)).toBeCloseTo(0.0125, 4);
    expect(signTest(15, 7)).toBeCloseTo(0.1338, 4);
    expect(signTest(5, 5)).toBe(1);
  });

  it("stays finite for large counts", () => {
    const p = signTest(600, 400);
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1e-9);
  });
});

describe("pairedT", () => {
  it("gives the mean, standard error and t of the differences", () => {
    const r = pairedT([1, 0, 1, 0]);
    expect(r.mean).toBe(0.5);
    expect(r.se).toBeCloseTo(Math.sqrt(1 / 3 / 4), 12);
    expect(r.t).toBeCloseTo(0.5 / Math.sqrt(1 / 12), 12);
  });

  it("is zero-safe for constant or tiny samples", () => {
    expect(pairedT([0.2, 0.2]).t).toBe(0);
    expect(pairedT([0.3]).n).toBe(1);
  });
});

describe("sprt", () => {
  it("decides better / not better / continue on the discordant pairs", () => {
    expect(sprt(18, 2).decision).toBe("better");
    expect(sprt(2, 18).decision).toBe("not better");
    expect(sprt(5, 4).decision).toBe("continue");
  });
});

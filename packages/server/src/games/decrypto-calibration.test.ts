import { describe, expect, it } from "vitest";
import {
  brier,
  calibratedDecode,
  calibratedIntercept,
  interpolate,
  isotonic,
  knotsOf,
  logLoss,
  mergeSmall,
  type Observation,
} from "./decrypto-calibration";

describe("interpolate", () => {
  const knots = [
    [0.1, 0.2],
    [0.5, 0.6],
    [0.9, 0.9],
  ] as const;

  it("is linear between knots and flat beyond the ends", () => {
    expect(interpolate(knots, 0.3)).toBeCloseTo(0.4, 12);
    expect(interpolate(knots, 0)).toBe(0.2);
    expect(interpolate(knots, 1)).toBe(0.9);
    expect(interpolate(knots, 0.5)).toBe(0.6);
  });

  it("reads a non-number as the lowest knot, and no knots as identity", () => {
    expect(interpolate(knots, Number.NaN)).toBe(0.2);
    expect(interpolate([], 0.37)).toBe(0.37);
  });
});

describe("isotonic", () => {
  it("pools adjacent violators into a non-decreasing fit", () => {
    const obs: Observation[] = [
      { x: 0.1, y: 1 },
      { x: 0.2, y: 0 },
      { x: 0.3, y: 0 },
      { x: 0.4, y: 1 },
      { x: 0.5, y: 1 },
    ];
    const blocks = isotonic(obs);
    for (let i = 1; i < blocks.length; i++) {
      expect(blocks[i]?.mean).toBeGreaterThanOrEqual(blocks[i - 1]?.mean ?? 0);
    }
    expect(blocks.reduce((s, b) => s + b.n, 0)).toBe(obs.length);
    expect(blocks[0]).toMatchObject({ lo: 0.1, hi: 0.3, n: 3 });
    expect(blocks[0]?.mean).toBeCloseTo(1 / 3, 12);
  });
});

describe("mergeSmall", () => {
  it("merges every block under the minimum into its smaller neighbour, keeping the order", () => {
    const merged = mergeSmall(
      [
        { lo: 0, hi: 0.1, mean: 0.1, n: 2 },
        { lo: 0.1, hi: 0.3, mean: 0.3, n: 40 },
        { lo: 0.3, hi: 0.5, mean: 0.5, n: 5 },
        { lo: 0.5, hi: 0.9, mean: 0.9, n: 30 },
      ],
      10,
    );
    expect(merged.every((b) => b.n >= 10)).toBe(true);
    expect(merged.reduce((s, b) => s + b.n, 0)).toBe(77);
    for (let i = 1; i < merged.length; i++) {
      expect(merged[i]?.lo).toBeGreaterThanOrEqual(merged[i - 1]?.hi ?? 0);
      expect(merged[i]?.mean).toBeGreaterThanOrEqual(merged[i - 1]?.mean ?? 0);
    }
  });
});

describe("knotsOf", () => {
  it("clamps away from 0 and 1 and keeps only the ends of a flat run", () => {
    const knots = knotsOf([
      { lo: 0, hi: 0.1, mean: 0 },
      { lo: 0.2, hi: 0.4, mean: 0.5 },
      { lo: 0.5, hi: 0.6, mean: 1 },
      { lo: 0.7, hi: 0.8, mean: 1 },
      { lo: 0.9, hi: 1, mean: 1 },
    ]);
    expect(knots).toEqual([
      [0.05, 0.02],
      [0.30000000000000004, 0.5],
      [0.55, 0.98],
      [0.95, 0.98],
    ]);
  });
});

describe("scores", () => {
  it("brier and log loss prefer the calibrated forecast", () => {
    const obs: Observation[] = [
      { x: 0.1, y: 1 },
      { x: 0.1, y: 0 },
    ];
    expect(brier(obs, () => 0.5)).toBeLessThan(brier(obs, (x) => x));
    expect(logLoss(obs, () => 0.5)).toBeLessThan(logLoss(obs, (x) => x));
  });
});

describe("the fitted maps", () => {
  it("are non-decreasing and stay inside (0, 1)", () => {
    for (const f of [calibratedIntercept, calibratedDecode]) {
      let prev = -1;
      for (let x = 0; x <= 1.0001; x += 0.01) {
        const y = f(x);
        expect(y).toBeGreaterThanOrEqual(prev - 1e-12);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(1);
        prev = y;
      }
    }
  });

  it("raise the search's 5 % interception estimate well above it (it leaked ~43 %)", () => {
    expect(calibratedIntercept(0.05)).toBeGreaterThan(0.3);
  });
});

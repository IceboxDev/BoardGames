import { describe, expect, it } from "vitest";
import { arrowGeometry, brushFor, ringGeometry, shortTargets, units } from "./arrows";
import { SQUARE } from "./palette";

const pts = (head: string) => head.split(" ").map((p) => p.split(",").map(Number));

describe("arrowGeometry", () => {
  it("starts on the piece's centre and stops 10 units short of the target", () => {
    const g = arrowGeometry({ x: 50, y: 350 }, { x: 350, y: 350 }, units(10), false);
    expect(g.x1).toBe(50);
    expect(g.y1).toBe(350);
    expect(g.x2).toBeCloseTo(350 - units(10));
    expect(g.y2).toBeCloseTo(350);
  });

  it("draws the head 4 widths wide, base 2.05 widths back, tip 0.95 widths past the end", () => {
    const w = units(10);
    const g = arrowGeometry({ x: 50, y: 350 }, { x: 350, y: 350 }, w, false);
    const [a, tip, b] = pts(g.head);
    expect(tip?.[0]).toBeCloseTo(g.x2 + 0.95 * w, 1);
    expect(tip?.[1]).toBeCloseTo(350, 1);
    expect(a?.[0]).toBeCloseTo(g.x2 - 2.05 * w, 1);
    expect(b?.[0]).toBeCloseTo(g.x2 - 2.05 * w, 1);
    expect(Math.abs((a?.[1] ?? 0) - (b?.[1] ?? 0))).toBeCloseTo(4 * w, 1);
  });

  it("follows a diagonal and takes the longer margin when short", () => {
    const g = arrowGeometry({ x: 50, y: 750 }, { x: 350, y: 450 }, units(10), true);
    const back = Math.hypot(350 - g.x2, 450 - g.y2);
    expect(back).toBeCloseTo(units(20));
    expect(g.x2 - 50).toBeCloseTo(750 - g.y2);
  });
});

describe("shortTargets", () => {
  const sq = (x: number, y: number) => ({ x: x * SQUARE + 50, y: y * SQUARE + 50 });
  const arrow = (to: string, from: [number, number], at: [number, number]) => ({
    to,
    fromPt: sq(...from),
    toPt: sq(...at),
  });

  it("shortens arrows that come into one square within 67.5° of each other", () => {
    const short = shortTargets([arrow("e4", [4, 7], [4, 4]), arrow("e4", [1, 7], [4, 4])]);
    expect(short.has("e4")).toBe(true);
  });

  it("leaves arrows 90° apart, or into different squares, alone", () => {
    expect(shortTargets([arrow("e4", [4, 7], [4, 4]), arrow("e4", [0, 4], [4, 4])]).size).toBe(0);
    expect(shortTargets([arrow("e4", [4, 7], [4, 4]), arrow("d4", [3, 7], [3, 4])]).size).toBe(0);
  });
});

describe("ringGeometry", () => {
  it("sits just inside the square, thinner while being drawn", () => {
    expect(ringGeometry(false)).toEqual({ r: SQUARE / 2 - units(4) / 2, strokeWidth: units(4) });
    expect(ringGeometry(true).strokeWidth).toBeCloseTo(units(3));
  });
});

describe("brushFor", () => {
  const keys = { shiftKey: false, ctrlKey: false, altKey: false, metaKey: false };
  it("picks lichess's colours from the modifier keys", () => {
    expect(brushFor(keys)).toBe("green");
    expect(brushFor({ ...keys, shiftKey: true })).toBe("red");
    expect(brushFor({ ...keys, ctrlKey: true })).toBe("red");
    expect(brushFor({ ...keys, altKey: true })).toBe("blue");
    expect(brushFor({ ...keys, metaKey: true })).toBe("blue");
    expect(brushFor({ ...keys, shiftKey: true, altKey: true })).toBe("yellow");
  });
});

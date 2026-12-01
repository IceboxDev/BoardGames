import { describe, expect, it } from "vitest";
import { createRng } from "../../../lib/rng";
import { averageOf, critExpr, formatDice, maxOf, parseDice, roll, rollD20 } from "./dice";

describe("dice", () => {
  it("parses and formats expressions", () => {
    expect(formatDice(parseDice("2d6 + 3"))).toBe("2d6+3");
    expect(formatDice(parseDice("d8"))).toBe("1d8");
    expect(formatDice(parseDice("1d6+1d4-2"))).toBe("1d6+1d4-2");
    expect(formatDice(parseDice("4d6kh3"))).toBe("4d6kh3");
    expect(formatDice(parseDice("7"))).toBe("7");
    expect(() => parseDice("2d")).toThrow();
    expect(() => parseDice("abc")).toThrow();
    expect(() => parseDice("")).toThrow();
  });

  it("averages like a stat block", () => {
    expect(averageOf(parseDice("1d6+2"))).toBe(5);
    expect(averageOf(parseDice("17d6"))).toBe(59);
    expect(averageOf(parseDice("2d8+2"))).toBe(11);
    expect(maxOf(parseDice("2d6+3"))).toBe(15);
  });

  it("doubles dice, not modifiers, on a crit", () => {
    expect(formatDice(critExpr(parseDice("1d8+3")))).toBe("2d8+3");
  });

  it("is deterministic in the seed and records every face", () => {
    const a = roll("4d6kh3", createRng(7));
    const b = roll("4d6kh3", createRng(7));
    expect(a).toEqual(b);
    expect(a.dice).toHaveLength(4);
    expect(a.dice.filter((d) => d.kept)).toHaveLength(3);
    const kept = a.dice.filter((d) => d.kept).reduce((s, d) => s + d.value, 0);
    expect(a.total).toBe(kept);
  });

  it("stays in range over many rolls", () => {
    const rng = createRng(1);
    for (let i = 0; i < 2000; i++) {
      const r = roll("2d6+1", rng);
      expect(r.total).toBeGreaterThanOrEqual(3);
      expect(r.total).toBeLessThanOrEqual(13);
    }
  });

  it("keeps the better d20 with advantage", () => {
    const rng = createRng(3);
    for (let i = 0; i < 200; i++) {
      const r = rollD20(2, "advantage", rng);
      const faces = r.dice.map((d) => d.value);
      expect(r.natural).toBe(Math.max(...faces));
      expect(r.total).toBe(r.natural + 2);
      const d = rollD20(0, "disadvantage", rng);
      expect(d.natural).toBe(Math.min(...d.dice.map((x) => x.value)));
    }
  });
});

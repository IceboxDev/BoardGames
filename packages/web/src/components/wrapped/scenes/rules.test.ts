import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { STAT_SCENES, statScene, trackMax } from "./rules.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const CORE = join(HERE, "..", "..", "..", "..", "..", "core", "src", "wrapped");
const source = ["facts.ts", "compose.ts"]
  .map((f) => readFileSync(join(CORE, f), "utf8"))
  .join("\n");
const emitted = new Set([...source.matchAll(/\bid: "([a-z0-9-]+)"/g)].map((m) => m[1]));

const stat = (id: string, value: number, unit?: string) => ({
  kind: "stat" as const,
  id,
  chapter: "nights" as const,
  eyebrow: "",
  headline: "",
  value,
  decimals: 0,
  unit,
});

describe("Wrapped scene rules", () => {
  it("names only facts the compute emits", () => {
    const stale = Object.keys(STAT_SCENES).filter((id) => !emitted.has(id));
    expect(stale).toEqual([]);
  });

  it("falls back when a number doesn't fit its scene", () => {
    expect(statScene(stat("votes-variety", 46))).toBe("dice");
    expect(statScene(stat("votes-variety", 1234))).toBe("track");
    expect(statScene(stat("nights-reliable", 89, "%"))).toBe("bag");
    expect(statScene(stat("votes-hit-rate", 72, "times"))).toBe("plate");
    expect(statScene(stat("online-trainer", 1729, "answers"))).toBe("track");
    expect(statScene(stat("some-new-fact", 3))).toBe("plate");
  });
});

describe("trackMax for counts", () => {
  it("gives every space a whole number", () => {
    for (const value of [1, 2, 3, 7, 9, 12, 19, 34, 88, 140]) {
      const max = trackMax(value, "wins", true);
      expect(max % 10).toBe(0);
      expect(max).toBeGreaterThanOrEqual(value);
    }
  });
});

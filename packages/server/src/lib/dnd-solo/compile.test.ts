import { makeMap } from "@boardgames/core/games/dungeons-and-dragons/engine/grid";
import type { PackProblem } from "@boardgames/core/games/dungeons-and-dragons/pack/problems";
import { describe, expect, it } from "vitest";
import { PASS_SCHEMAS, snapSpawns, strictSchema } from "./compile";

// Anthropic refuses a strict schema whose "compiled grammar is too large". The one pass that
// hit it (clues + treasure + quests + endings in one schema) had ~11 nullable unions; the
// largest pass that has always passed (encounters) has 10. Split a pass rather than raise this.
const MAX_ANY_OF = 10;
const MAX_CHARS = 3200;

describe("compile pass schemas", () => {
  for (const [name, schema] of Object.entries(PASS_SCHEMAS)) {
    it(`${name} stays under the strict-grammar budget`, () => {
      const json = JSON.stringify(strictSchema(schema));
      expect((json.match(/"anyOf"/g) ?? []).length).toBeLessThanOrEqual(MAX_ANY_OF);
      expect(json.length).toBeLessThanOrEqual(MAX_CHARS);
      // Strict mode: every object closed and fully required.
      expect(json).not.toMatch(/"minimum"|"maximum"|"pattern"/);
    });
  }
});

describe("fitToSchema", () => {
  it("clamps values the strict passes let out of range, and says so", async () => {
    const { TEST_PACK } = await import(
      "@boardgames/core/games/dungeons-and-dragons/pack/test-pack"
    );
    const { fitToSchema } = await import("./compile");
    const raw = structuredClone(TEST_PACK) as unknown as {
      encounters: { creatures: { count: number }[] }[];
    };
    const first = raw.encounters[0]?.creatures[0];
    if (!first) throw new Error("fixture");
    first.count = 40;
    const r = fitToSchema(raw);
    expect(r.pack.encounters[0]?.creatures[0]?.count).toBe(30);
    expect(r.repairs).toEqual([
      expect.objectContaining({ severity: "warning", pass: "encounters" }),
    ]);
  });
});

describe("snapSpawns", () => {
  it("moves start squares off walls to the nearest free floor, once each", () => {
    const map = makeMap(["#####", "#...#", "#####"]);
    const repairs: PackProblem[] = [];
    const r = snapSpawns(
      map,
      [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      [{ x: 4, y: 1 }],
      "hall",
      repairs,
    );
    expect(r.party).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ]);
    expect(r.enemies).toEqual([{ x: 3, y: 1 }]);
    // The wall square, the square its move took, and the enemy's wall square.
    expect(repairs.map((p) => p.pass)).toEqual(["maps", "maps", "maps"]);
  });
});

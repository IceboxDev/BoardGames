import { describe, expect, it } from "vitest";
import { encounterDifficulty, packProblems, publishable } from "./problems";
import { AdventurePackSchema } from "./schema";
import { TEST_PACK } from "./test-pack";

describe("adventure pack", () => {
  it("the test pack is valid and publishable", () => {
    expect(() => AdventurePackSchema.parse(TEST_PACK)).not.toThrow();
    const problems = packProblems(TEST_PACK);
    expect(problems.filter((p) => p.severity === "error")).toEqual([]);
    expect(publishable(problems)).toBe(true);
  });

  it("finds dangling references and unknown stat blocks", () => {
    const broken = structuredClone(TEST_PACK);
    broken.locations[0]?.exits.push({
      to: "nowhere",
      label: "x",
      hidden: null,
      requires: ["no-such-flag"],
      minutes: 1,
    });
    broken.encounters[0]?.creatures.push({ ref: "not-a-monster", count: 1 });
    const msgs = packProblems(broken).map((p) => p.message);
    expect(msgs).toContain('exit to unknown location "nowhere"');
    expect(msgs).toContain('flag "no-such-flag" is not declared');
    expect(msgs).toContain('creature "not-a-monster" has no stat block');
    expect(publishable(packProblems(broken))).toBe(false);
  });

  it("rates encounter difficulty by the 2024 budget", () => {
    expect(encounterDifficulty(TEST_PACK, "wolves", 2, 3).difficulty).toBe("low");
    expect(encounterDifficulty(TEST_PACK, "wolves", 1, 1).difficulty).toBe("high");
  });

  it("flags a spawn on a wall", () => {
    const broken = structuredClone(TEST_PACK);
    const den = broken.locations[1];
    if (den) den.spawn.party = [{ x: 2, y: 1 }];
    expect(packProblems(broken).some((p) => p.message.includes("not walkable"))).toBe(true);
  });
});

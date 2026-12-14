import { describe, expect, it } from "vitest";
import { blamedPass, encounterDifficulty, packProblems, publishable } from "./problems";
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

  it("names the compile pass each problem comes from", () => {
    const broken = structuredClone(TEST_PACK);
    broken.encounters[0]?.creatures.push({ ref: "not-a-monster", count: 1 });
    broken.endings[0]?.when.push("never-declared");
    const den = broken.locations[1];
    if (den) den.spawn.party = [{ x: 2, y: 1 }];
    const byMessage = Object.fromEntries(packProblems(broken).map((p) => [p.message, p.pass]));
    expect(byMessage['creature "not-a-monster" has no stat block']).toBe("encounters");
    expect(byMessage['flag "never-declared" is not declared']).toBe("rewards");
    expect(byMessage["spawn square 2,1 is not walkable"]).toBe("maps");
    expect(blamedPass({ where: "premade x", message: "y" })).toBe("premades");
  });

  it("builds every premade and flags one that can't be played", () => {
    expect(packProblems(TEST_PACK).filter((p) => p.where.startsWith("premade"))).toEqual([]);
    const broken = structuredClone(TEST_PACK);
    const p = broken.premades[0];
    if (p) p.builder.equipment = [];
    expect(
      packProblems(broken).some(
        (x) => x.where === "premade brannoc" && /no weapon attack/.test(x.message),
      ),
    ).toBe(true);
  });
});

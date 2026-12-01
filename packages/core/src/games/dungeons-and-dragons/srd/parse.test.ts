import { describe, expect, it } from "vitest";
import {
  parseArea,
  parseAttack,
  parseDamages,
  parseMultiattack,
  parseRangeFeet,
  parseSaveAction,
  parseSpellHeal,
  parseSpellSave,
} from "./parse";

describe("SRD prose parser", () => {
  it("reads damage clauses", () => {
    expect(parseDamages("Hit: 13 (1d10 + 8) Slashing damage plus 5 (2d4) Fire damage.")).toEqual([
      { kind: "damage", dice: "1d10+8", type: "slashing" },
      { kind: "damage", dice: "2d4", type: "fire" },
    ]);
    expect(parseDamages("Hit: 1 Piercing damage.")).toEqual([
      { kind: "damage", dice: "1", type: "piercing" },
    ]);
    expect(parseDamages("taking 8d6 Fire damage")).toEqual([
      { kind: "damage", dice: "8d6", type: "fire" },
    ]);
  });

  it("reads ranged attacks with long range", () => {
    expect(
      parseAttack("Ranged Attack Roll: +4, range 80/320 ft. Hit: 5 (1d6 + 2) Piercing damage."),
    ).toMatchObject({
      attackType: "ranged",
      bonus: 4,
      range: { normal: 80, long: 320 },
    });
  });

  it("keeps unparsed riders as a note", () => {
    const a = parseAttack(
      "Melee Attack Roll: +5, reach 5 ft. Hit: 7 (1d8 + 3) Piercing damage, and the target has the Grappled condition (escape DC 13).",
    );
    expect(a?.onHit.some((e) => e.kind === "condition" && e.condition === "grappled")).toBe(true);
  });

  it("reads save actions", () => {
    const s = parseSaveAction(
      "Constitution Saving Throw: DC 11, one creature within 5 feet. Failure: 7 (2d6) Poison damage, and the target has the Poisoned condition until the end of its next turn. Success: Half damage.",
    );
    expect(s).toMatchObject({
      ability: "con",
      dc: 11,
      area: null,
      range: 5,
      targets: 1,
      onSuccess: "half",
    });
    expect(s?.onFail).toHaveLength(2);
  });

  it("reads areas", () => {
    expect(parseArea("each creature in a 60-foot Cone")).toEqual({ shape: "cone", size: 60 });
    expect(parseArea("a 20-foot-radius Sphere centered")).toEqual({ shape: "sphere", size: 20 });
    expect(parseArea("a 100-foot-long, 5-foot-wide Line")).toEqual({
      shape: "line",
      size: 100,
      width: 5,
    });
  });

  it("reads spell saves and heals", () => {
    const hold = parseSpellSave(
      "Choose a Humanoid that you can see within range. The target must succeed on a Wisdom saving throw or have the Paralyzed condition for the duration.",
      null,
    );
    expect(hold?.onFail[0]).toMatchObject({ kind: "condition", condition: "paralyzed" });
    expect(
      parseSpellHeal(
        "A creature you touch regains a number of Hit Points equal to 2d8 plus your spellcasting ability modifier.",
      ),
    ).toEqual({ dice: "2d8", addsMod: true });
  });

  it("reads multiattack prose", () => {
    const ids: Record<string, string> = {
      shortsword: "shortsword",
      "light crossbow": "light-crossbow",
      claws: "claws",
      tail: "tail",
      "hurl flame": "hurl-flame",
    };
    const idOf = (n: string) => ids[n.toLowerCase()] ?? null;
    expect(
      parseMultiattack(
        "The assassin makes three attacks, using Shortsword or Light Crossbow in any combination.",
        idOf,
      ),
    ).toEqual({
      kind: "multiattack",
      routines: [],
      pool: { count: 3, from: ["shortsword", "light-crossbow"] },
    });
    expect(
      parseMultiattack(
        "The devil makes one Claws attack and one Tail attack, or it makes two Hurl Flame attacks.",
        idOf,
      )?.routines,
    ).toEqual([
      [
        { actionId: "claws", count: 1 },
        { actionId: "tail", count: 1 },
      ],
      [{ actionId: "hurl-flame", count: 2 }],
    ]);
  });

  it("reads ranges", () => {
    expect(parseRangeFeet("150 feet")).toBe(150);
    expect(parseRangeFeet("Self (15-foot Cube)")).toBe(0);
    expect(parseRangeFeet("Touch")).toBe(5);
    expect(parseRangeFeet("Sight")).toBeNull();
  });
});

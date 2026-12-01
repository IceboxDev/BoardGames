import { describe, expect, it } from "vitest";
import type { CharacterSheet } from "../../../protocol/http/dnd";
import { buildCharacter, compileSheet, parseAttackLine, parseClassLine } from "./character";

describe("hero builder", () => {
  it("builds a level-3 rogue from SRD parts", () => {
    const def = buildCharacter({
      id: "hero",
      name: "Wren",
      speciesId: "halfling",
      classId: "rogue",
      level: 3,
      backgroundId: "criminal",
      abilities: { str: 8, dex: 17, con: 14, int: 12, wis: 13, cha: 10 },
      skills: ["acrobatics", "perception", "investigation", "deception"],
      expertise: ["stealth", "perception"],
      equipment: ["rapier", "shortbow", "leather-armor"],
    });
    expect(def.maxHp).toBe(8 + 2 + (5 + 2) * 2);
    expect(def.ac).toBe(11 + 3);
    expect(def.proficiency).toBe(2);
    expect(def.features).toContain("rogue-sneak-attack");
    expect(def.features).toContain("rogue-cunning-action");
    expect(def.skills.stealth).toBe(3 + 4);
    const rapier = def.actions.find((a) => a.id === "rapier");
    expect(rapier?.effects[0]).toMatchObject({
      kind: "attack",
      bonus: 5,
      onHit: [{ dice: "1d8+3", type: "piercing" }],
    });
    expect(rapier?.tags).toContain("finesse");
    expect(def.size).toBe("small");
  });

  it("gives casters slots and a DC", () => {
    const def = buildCharacter({
      id: "w",
      name: "Ilse",
      speciesId: "elf",
      classId: "wizard",
      level: 5,
      backgroundId: "sage",
      abilities: { str: 8, dex: 14, con: 14, int: 17, wis: 12, cha: 10 },
      skills: ["arcana", "history"],
      equipment: ["dagger"],
      cantrips: ["fire-bolt"],
      spells: ["magic-missile", "shield", "fireball"],
    });
    expect(def.spellcasting?.dc).toBe(8 + 3 + 3);
    expect(def.spellcasting?.slots.slice(0, 3)).toEqual([4, 3, 2]);
    expect(def.senses.darkvision).toBe(60);
  });
});

describe("sheet compile", () => {
  const sheet: CharacterSheet = {
    name: "Uglug",
    playerName: "Habibi",
    race: "Half-Orc",
    class: "Barbarian 3",
    level: 3,
    alignment: null,
    abilities: { str: 17, dex: 14, con: 16, int: 8, wis: 12, cha: 10 },
    maxHp: 35,
    armorClass: 15,
    speed: "30 ft",
    skills: [{ name: "Athletics", modifier: 5, proficiency: "proficient" }],
    armorProficiencies: [],
    weaponProficiencies: [],
    toolProficiencies: [],
    savingThrows: ["Strength", "Constitution"],
    languages: ["Common", "Orc"],
    attacks: [
      "Greataxe +5 to hit, 1d12+3 slashing. Cleave: if you hit, make another attack against a second creature within 5 ft.",
    ],
    proficiencies: [],
    equipment: ["Greataxe", "Handaxe (2)", "Explorer's Pack"],
    spells: [],
    personality: "Loud.",
    backstory: null,
  };

  it("uses printed numbers and keeps riders", () => {
    const { def, unmapped } = compileSheet(sheet, "c1", "Uglug");
    expect(def.maxHp).toBe(35);
    expect(def.ac).toBe(15);
    expect(def.saves.str).toBe(3 + 2);
    expect(def.skills.athletics).toBe(5);
    expect(def.features).toContain("barbarian-rage");
    const axe = def.actions.find((a) => a.name === "Greataxe");
    expect(axe?.effects[0]).toMatchObject({
      kind: "attack",
      bonus: 5,
      onHit: [{ dice: "1d12+3", type: "slashing" }],
    });
    expect(JSON.stringify(axe)).toContain("Cleave");
    expect(def.actions.some((a) => a.id === "handaxe")).toBe(true);
    expect(def.resources.rage?.max).toBe(3);
    expect(unmapped).toEqual([]);
  });

  it("reads class lines and attack lines", () => {
    expect(parseClassLine("Fighter 2 / Wizard 1", 3)).toEqual({ fighter: 2, wizard: 1 });
    expect(parseClassLine("Monk", 3)).toEqual({ monk: 3 });
    expect(
      parseAttackLine("Shortbow +5, range 80/320 ft, 1d6+3 piercing", 0)?.effects[0],
    ).toMatchObject({
      attackType: "ranged",
      bonus: 5,
      range: { normal: 80, long: 320 },
    });
  });
});

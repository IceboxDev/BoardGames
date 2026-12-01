import { describe, expect, it } from "vitest";
import { parseDice } from "../engine/dice";
import type { ActionEffect } from "../engine/effects";
import {
  monsterById,
  monsterByName,
  spellById,
  srdBackgrounds,
  srdClasses,
  srdConditions,
  srdFeats,
  srdFeatures,
  srdItems,
  srdMonsters,
  srdSpecies,
  srdSpells,
} from "./index";
import { SrdBundleSchema } from "./schema";

function dice(effects: readonly ActionEffect[]): string[] {
  const out: string[] = [];
  for (const e of effects) {
    if (e.kind === "damage" || e.kind === "heal" || e.kind === "temp-hp") out.push(e.dice);
    if (e.kind === "attack") out.push(...dice(e.onHit));
    if (e.kind === "save") {
      out.push(...dice(e.onFail));
      if (Array.isArray(e.onSuccess)) out.push(...dice(e.onSuccess));
    }
  }
  return out;
}

describe("SRD bundle", () => {
  it("validates against the schema", () => {
    expect(() =>
      SrdBundleSchema.parse({
        source: { repo: "x", commit: "y" },
        monsters: srdMonsters(),
        spells: srdSpells(),
        items: srdItems(),
        classes: srdClasses(),
        features: srdFeatures(),
        species: srdSpecies(),
        backgrounds: srdBackgrounds(),
        feats: srdFeats(),
        conditions: srdConditions(),
      }),
    ).not.toThrow();
  });

  it("has the whole SRD", () => {
    expect(srdMonsters().length).toBeGreaterThan(300);
    expect(srdSpells().length).toBeGreaterThan(300);
    expect(srdClasses()).toHaveLength(12);
    expect(srdConditions()).toHaveLength(15);
    for (const c of srdClasses())
      expect(c.levels.map((l) => l.level)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("every dice expression in every effect parses", () => {
    for (const m of srdMonsters()) {
      for (const a of [...m.actions, ...m.legendaryActions, ...m.bonusActions, ...m.reactions]) {
        for (const d of dice(a.effects))
          expect(() => parseDice(d), `${m.id}/${a.id}: ${d}`).not.toThrow();
      }
    }
    for (const s of srdSpells())
      for (const d of dice(s.effects)) expect(() => parseDice(d), s.id).not.toThrow();
  });

  it("every multiattack names actions the monster has", () => {
    for (const m of srdMonsters()) {
      const ids = new Set([...m.actions, ...m.legendaryActions].map((a) => a.id));
      for (const a of m.actions) {
        for (const e of a.effects) {
          if (e.kind !== "multiattack") continue;
          const named = [...e.routines.flat().map((r) => r.actionId), ...(e.pool?.from ?? [])];
          for (const n of named) expect(ids.has(n), `${m.id}: ${n}`).toBe(true);
        }
      }
    }
  });

  it("every action is executable or carries its text for the DM", () => {
    for (const m of srdMonsters()) {
      for (const a of m.actions) {
        expect(a.effects.length, `${m.id}/${a.id}`).toBeGreaterThan(0);
      }
    }
    for (const s of srdSpells()) {
      expect(s.narrative === (s.effects.length === 0), s.id).toBe(true);
    }
  });

  it("encodes the wolf exactly", () => {
    const wolf = monsterById("wolf");
    expect(wolf?.ac).toBe(12);
    expect(wolf?.hp).toBe(11);
    expect(wolf?.skills.perception).toBe(5);
    expect(wolf?.traits[0]?.hooks).toContain("pack-tactics");
    const bite = wolf?.actions[0]?.effects[0];
    expect(bite).toMatchObject({
      kind: "attack",
      bonus: 4,
      reach: 5,
      onHit: [
        { kind: "damage", dice: "1d6+2", type: "piercing" },
        { kind: "condition", condition: "prone", maxSize: "medium" },
      ],
    });
  });

  it("encodes a dragon's breath, recharge and legendary actions", () => {
    const dragon = monsterById("adult-red-dragon");
    const breath = dragon?.actions.find((a) => a.id === "fire-breath");
    expect(breath?.usage?.recharge).toBe(5);
    expect(breath?.effects[0]).toMatchObject({
      kind: "save",
      ability: "dex",
      dc: 21,
      area: { shape: "cone", size: 60 },
      onSuccess: "half",
    });
    expect(dragon?.legendaryPerRound).toBe(3);
    expect(dragon?.spellcasting?.spells.some((s) => s.spellId === "fireball")).toBe(true);
    const multi = dragon?.actions.find((a) => a.id === "multiattack")?.effects[0];
    expect(multi?.kind).toBe("multiattack");
  });

  it("encodes Fireball and Cure Wounds", () => {
    expect(spellById("fireball")?.effects[0]).toMatchObject({
      kind: "save",
      ability: "dex",
      area: { shape: "sphere", size: 20 },
      onSuccess: "half",
    });
    expect(spellById("fireball")?.scaling).toEqual({ kind: "slot", dicePerSlot: "1d6" });
    expect(spellById("cure-wounds")?.addsMod).toBe(true);
  });

  it("finds monsters by loose name", () => {
    expect(monsterByName("Giant Spiders")?.id).toBe("giant-spider");
    expect(monsterByName("wolves")?.id).toBe("wolf");
  });
});

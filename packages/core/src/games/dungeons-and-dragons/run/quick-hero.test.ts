import { describe, expect, it } from "vitest";
import { TEST_PACK } from "../pack/test-pack";
import { srdBackgrounds, srdSpecies } from "../srd";
import { QUICK_CLASSES, quickHero } from "./quick-hero";
import { createRun } from "./state";

describe("quick hero", () => {
  it("builds every class with every species into a playable run", () => {
    for (const classId of QUICK_CLASSES) {
      for (const sp of srdSpecies()) {
        const bg = srdBackgrounds()[0]?.id ?? "soldier";
        const member = quickHero({
          id: "pc1",
          name: "Test",
          speciesId: sp.id,
          classId,
          backgroundId: bg,
          control: "player",
        });
        const run = createRun(TEST_PACK, {
          packId: TEST_PACK.meta.id,
          packVersion: 1,
          seed: 1,
          party: [member],
          options: { difficulty: "standard", language: "en", narration: "standard" },
        });
        const hero = run.world.units.pc1;
        expect(hero?.def.maxHp, `${classId}/${sp.id}`).toBeGreaterThan(0);
        expect(
          hero?.def.actions.some((a) => a.attackAction),
          `${classId} has an attack`,
        ).toBe(true);
        if (["wizard", "sorcerer", "cleric", "bard", "warlock", "druid"].includes(classId)) {
          expect(hero?.def.spellcasting, `${classId} casts`).not.toBeNull();
        }
      }
    }
  });
});

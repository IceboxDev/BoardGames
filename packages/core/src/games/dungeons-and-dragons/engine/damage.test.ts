import { describe, expect, it } from "vitest";
import { TEST_PACK } from "../pack/test-pack";
import { createRun } from "../run/state";
import { applyOutcomes, dealDamage } from "./combat";
import { makeCtx } from "./world";

function world() {
  const p = TEST_PACK.premades.find((x) => x.id === "brannoc");
  if (!p) throw new Error("brannoc");
  return createRun(TEST_PACK, {
    controllers: {},
    packId: TEST_PACK.meta.id,
    packVersion: 1,
    seed: 7,
    party: [
      {
        kind: "builder",
        id: "brannoc",
        control: "player",
        input: { ...p.builder, persona: p.persona, portrait: null },
      },
    ],
    options: { difficulty: "standard", language: "en", narration: "standard" },
  }).world;
}

describe("damage at 0 HP", () => {
  it("a hit's rider after the hit dropped the hero is the same hit: no death-save failure", () => {
    const ctx = makeCtx(structuredClone(world()));
    const hero = ctx.w.units.brannoc;
    if (!hero) throw new Error("hero");
    hero.st.hp = 5;
    applyOutcomes(
      ctx,
      null,
      "brannoc",
      [
        { kind: "damage", dice: "10", type: "slashing" },
        { kind: "damage", dice: "4", type: "acid" },
      ],
      { crit: true, label: "Bite", dc: null },
    );
    expect(hero.st.hp).toBe(0);
    expect(hero.st.dead).toBe(false);
    expect(hero.st.deathSaves.failures).toBe(0);
  });

  it("a new hit on a dying hero is a failure (two on a crit)", () => {
    const ctx = makeCtx(structuredClone(world()));
    const hero = ctx.w.units.brannoc;
    if (!hero) throw new Error("hero");
    hero.st.hp = 0;
    dealDamage(ctx, "brannoc", 3, "slashing", null, { crit: true });
    expect(hero.st.deathSaves.failures).toBe(2);
  });
});

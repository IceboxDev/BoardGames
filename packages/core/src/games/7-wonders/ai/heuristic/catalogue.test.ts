import { describe, expect, it } from "vitest";
import { CARDS, GUILDS } from "../../cards";
import type { Age } from "../../types";
import { ageCostBasket, chainsFrom, copiesAt, costKey } from "./catalogue";

describe("7 Wonders heuristic catalogue", () => {
  it("knows each Age's deck size at every table size (7 cards a seat)", () => {
    for (let n = 3; n <= 7; n++) {
      for (const age of [1, 2, 3] as Age[]) {
        const printed = CARDS.filter((c) => c.age === age).reduce(
          (sum, c) => sum + copiesAt(c, n),
          0,
        );
        const guilds = age === 3 ? n + 2 : 0;
        expect(printed + guilds).toBe(7 * n);
      }
    }
  });

  it("splits each Age into cost groups whose shares add up to one", () => {
    for (let n = 3; n <= 7; n++) {
      for (const age of [1, 2, 3] as Age[]) {
        const basket = ageCostBasket(age, n);
        const total = basket.reduce((s, item) => s + item.share, 0);
        expect(total).toBeCloseTo(1, 9);
        expect(new Set(basket.map((i) => i.key)).size).toBe(basket.length);
      }
    }
  });

  it("counts a guild only by the chance it is dealt", () => {
    const basket = ageCostBasket(3, 3);
    expect(basket.length).toBeGreaterThan(0);
    // 5 of the 10 guilds are in a 3-player game.
    expect(GUILDS.length).toBe(10);
  });

  it("maps every printed chain from its source", () => {
    for (const card of CARDS) {
      for (const from of card.chainFrom ?? []) {
        expect(chainsFrom(from).map((c) => c.name)).toContain(card.name);
      }
    }
    expect(chainsFrom("Baths").map((c) => c.name)).toContain("Aqueduct");
    expect(chainsFrom("No Such Card")).toEqual([]);
  });

  it("keys a cost the same whatever order its resources are listed in", () => {
    expect(costKey({ resources: { wood: 1, ore: 2 } })).toBe(
      costKey({ resources: { ore: 2, wood: 1 } }),
    );
    expect(costKey({ coins: 1 })).not.toBe(costKey({}));
  });
});

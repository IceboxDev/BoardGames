import { describe, expect, it } from "vitest";
import { CARDS, GUILDS } from "../cards";
import { ARMADA_CARDS, ISLANDS, SHIPYARDS, TRACK_SPACES } from "./armada";
import { CITIES_CARDS } from "./cities";
import { LEADERS } from "./leaders";
import { FLEETS } from "./types";
import { EXPANSION_WONDERS } from "./wonders";

/** Component counts from the rulebooks' contents lists (LEADERS.md / CITIES.md / ARMADA.md). */
describe("expansion data", () => {
  it("has the 55 Leaders in their three decks", () => {
    expect(LEADERS).toHaveLength(55);
    const by = (d: string) => LEADERS.filter((l) => l.deck === d).length;
    expect([by("standard"), by("expert"), by("cities")]).toEqual([34, 15, 6]);
  });

  it("has 42 Black Cities cards, 14 per Age", () => {
    expect(CITIES_CARDS).toHaveLength(42);
    for (const age of [1, 2, 3]) expect(CITIES_CARDS.filter((c) => c.age === age)).toHaveLength(14);
    expect(CITIES_CARDS.every((c) => c.color === "black")).toBe(true);
  });

  it("has 24 Armada cards, 8 per Age, five of them 4+", () => {
    expect(ARMADA_CARDS).toHaveLength(24);
    for (const age of [1, 2, 3]) {
      const deck = ARMADA_CARDS.filter((c) => c.age === age);
      expect(deck).toHaveLength(8);
      // At 3 players each Age still deals 3 cards from the 3+ ones.
      expect(deck.filter((c) => (c.minPlayers ?? 3) <= 3).length).toBeGreaterThanOrEqual(3);
    }
    expect(ARMADA_CARDS.filter((c) => c.minPlayers === 4)).toHaveLength(5);
    expect(ARMADA_CARDS.every((c) => c.color !== "black" && c.color !== "purple")).toBe(true);
  });

  it("has 27 Islands, 9 per level", () => {
    expect(ISLANDS).toHaveLength(27);
    for (const level of [1, 2, 3]) expect(ISLANDS.filter((i) => i.level === level)).toHaveLength(9);
  });

  it("has 7 Shipyards with 6 priced steps per track", () => {
    expect(SHIPYARDS).toHaveLength(7);
    for (const s of SHIPYARDS) for (const f of FLEETS) expect(s.tracks[f]).toHaveLength(6);
    for (const f of FLEETS) expect(TRACK_SPACES[f]).toHaveLength(7);
    // Green steps 2/4/6 cost only Coins and explore an Island of level 1/2/3.
    for (const s of SHIPYARDS) {
      expect([1, 3, 5].map((i) => s.tracks.green[i]?.cost)).toEqual([
        { coins: 2 },
        { coins: 3 },
        { coins: 4 },
      ]);
    }
    expect(TRACK_SPACES.green.map((s) => s.island ?? 0)).toEqual([0, 0, 1, 0, 2, 0, 3]);
  });

  it("has the five expansion Wonders with both sides", () => {
    expect(EXPANSION_WONDERS.map((w) => w.id).sort()).toEqual(
      ["abu-simbel", "byzantium", "petra", "roma", "siracusa"].sort(),
    );
    for (const w of EXPANSION_WONDERS) {
      expect(w.sides.A.stages.length).toBeGreaterThanOrEqual(2);
      expect(w.sides.B.stages.length).toBeGreaterThanOrEqual(2);
    }
    const roma = EXPANSION_WONDERS.find((w) => w.id === "roma");
    expect(roma?.sides.A.initialResource).toBeNull();
    expect(roma?.sides.B.initialResource).toBeNull();
  });

  it("never reuses a base card name", () => {
    const base = new Set([...CARDS, ...GUILDS].map((c) => c.name));
    const names = [...CITIES_CARDS, ...ARMADA_CARDS, ...LEADERS, ...ISLANDS].map((c) => c.name);
    expect(names.filter((n) => base.has(n))).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });
});

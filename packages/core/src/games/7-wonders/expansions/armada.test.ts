import { describe, expect, it } from "vitest";
import { getLegalActions } from "../rules";
import { scoreFinal } from "../scoring";
import type { GameState } from "../types";
import { cardIdName } from "../types";
import { navalTokens, resolveNaval } from "./armada-engine";
import { resolveMilitaryX } from "./cities-engine";
import { getAnyCardDef } from "./defs";
import { card, cardTurn, editSeat, isLegal, newGame, play, resolvePending } from "./test-kit";
import { finishWork, startWork } from "./work";

/**
 * An Armada game on known base boards, every seat on Shipyard 1 (Wonder track
 * Green; first steps: Red ore, Yellow stone, Blue clay, Green wood).
 */
function armada(n = 3, o: { cities?: boolean } = {}): GameState {
  let s = newGame({ n, armada: true, ...o });
  const boards = [
    "giza",
    "babylon",
    "olympia",
    "rhodes",
    "ephesos",
    "alexandria",
    "halikarnassos",
  ] as const;
  s.players.forEach((_, i) => {
    s = editSeat(s, i, { wonderId: boards[i], side: "A", shipyard: 1 });
  });
  return s;
}

const FREE = { kind: "resources", left: 0, right: 0 } as const;

describe("Armada: setup", () => {
  it("deals 8 cards a hand, n Armada cards an Age, none marked 4+ at 3 players", () => {
    const s = armada(3);
    expect(s.hands.every((h) => h.length === 8)).toBe(true);
    const all = [...s.hands.flat(), ...s.ageDecks[2], ...s.ageDecks[3]].map((id) =>
      getAnyCardDef(cardIdName(id)),
    );
    const ships = all.filter((d) => "minPlayers" in d && d.minPlayers !== undefined);
    expect(ships).toHaveLength(9);
    expect(ships.every((d) => (d as { minPlayers?: number }).minPlayers === 3)).toBe(true);
    expect(s.players.every((p) => p.fleets && Object.values(p.fleets).every((v) => v === 0))).toBe(
      true,
    );
    expect(s.islandDecks?.[1]).toHaveLength(9);
  });

  it("adds Siracusa to the Wonders only with Armada", () => {
    const seen = new Set(
      Array.from({ length: 30 }, (_, seed) =>
        newGame({ n: 7, seed, armada: true }).players.map((p) => p.wonderId),
      ).flat(),
    );
    expect(seen.has("siracusa")).toBe(true);
    expect(
      newGame({ n: 7, seed: 3, cities: true }).players.some((p) => p.wonderId === "siracusa"),
    ).toBe(false);
  });
});

describe("Armada: Naval Construction", () => {
  it("advances the card's colour Fleet, its step paid with the card", () => {
    let s = cardTurn(armada(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    const withBlue = {
      type: "play-card",
      cardId: card("Altar"),
      payment: FREE,
      fleet: "blue",
    } as const;
    expect(isLegal(s, 0, withBlue)).toBe(false); // no clay
    s = editSeat(s, 0, { tableau: [card("Clay Pool")] });
    expect(isLegal(s, 0, withBlue)).toBe(true);
    s = play(s, [withBlue, null, null]);
    expect(s.players[0].fleets?.blue).toBe(1);
    expect(scoreFinal(s)[0].fleet).toBe(1);
    expect(s.lastRevealed[0].fleet).toBe("blue");
  });

  it("lets a card built by its chain still pay for the step", () => {
    let s = cardTurn(armada(), [[card("Aqueduct", 2)], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 0, { tableau: [card("Baths"), card("Clay Pool")] });
    expect(
      isLegal(s, 0, {
        type: "play-card",
        cardId: card("Aqueduct", 2),
        payment: FREE,
        fleet: "blue",
        via: "chain",
      }),
    ).toBe(true);
  });

  it("advances the Wonder's Fleet with a stage", () => {
    let s = cardTurn(armada(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    // Giza's first stage (2 wood) and Green's first step (1 wood).
    s = editSeat(s, 0, { tableau: [card("Lumber Yard"), card("Timber Yard"), card("Tree Farm")] });
    const stage = {
      type: "build-wonder",
      cardId: card("Altar"),
      payment: FREE,
      fleet: "green",
    } as const;
    expect(isLegal(s, 0, stage)).toBe(true);
    s = play(s, [stage, null, null]);
    expect(s.players[0].stagesBuilt).toBe(1);
    expect(s.players[0].fleets?.green).toBe(1);
  });

  it("sells a card for a free Yellow step instead of 3 Coins", () => {
    let s = cardTurn(armada(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    s = play(s, [{ type: "discard", cardId: card("Altar"), sellFor: "yellow" }, null, null]);
    expect(s.players[0].fleets?.yellow).toBe(1);
    expect(s.players[0].coins).toBe(3);
  });

  it("does nothing on the last space, and offers no step from it", () => {
    let s = cardTurn(armada(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 0, { fleets: { red: 0, yellow: 6, blue: 6, green: 0 } });
    expect(getLegalActions(s, 0).some((a) => a.type === "discard" && a.sellFor)).toBe(false);
    expect(getLegalActions(s, 0).some((a) => a.type === "play-card" && a.fleet)).toBe(false);
  });

  it("takes a resource off each step with Ancient Oasis", () => {
    let s = cardTurn(armada(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 0, { islands: ["Ancient Oasis"] });
    expect(
      isLegal(s, 0, { type: "play-card", cardId: card("Altar"), payment: FREE, fleet: "blue" }),
    ).toBe(true);
  });
});

describe("Armada: the Yellow track, Taxes and Pirates", () => {
  it("raises a Tax at the end of the turn: everyone else loses it minus their level", () => {
    let s = cardTurn(armada(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 0, { fleets: { red: 0, yellow: 1, blue: 0, green: 0 } });
    s = editSeat(s, 1, { fleets: { red: 0, yellow: 1, blue: 0, green: 0 } });
    // Seat 0 reaches space 2: +2 Coins, Tax 1. Seat 1 (level 1) loses 0, seat 2 loses 1.
    s = play(s, [
      { type: "discard", cardId: card("Altar"), sellFor: "yellow" },
      { type: "discard", cardId: card("Well") },
      { type: "discard", cardId: card("Theater") },
    ]);
    expect(s.players.map((p) => p.coins)).toEqual([5, 6, 5]);
  });

  it("applies only the highest Tax raised in a turn", () => {
    let s = cardTurn(armada(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 0, { fleets: { red: 0, yellow: 3, blue: 0, green: 0 } });
    s = editSeat(s, 1, { fleets: { red: 0, yellow: 1, blue: 0, green: 0 } });
    // Seat 0 to space 4 (Tax 2, +4), seat 1 to space 2 (Tax 1, level 1, +2).
    s = play(s, [
      { type: "discard", cardId: card("Altar"), sellFor: "yellow" },
      { type: "discard", cardId: card("Well"), sellFor: "yellow" },
      { type: "discard", cardId: card("Theater") },
    ]);
    expect(s.players.map((p) => p.coins)).toEqual([3 + 4, 3 + 2 - 1, 3 + 3 - 2]);
  });

  it("makes every other seat lose its commercial level to Pirates (Foggy Island: nothing)", () => {
    let s = cardTurn(armada(), [[card("Pirate Hideout")], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 1, { fleets: { red: 0, yellow: 3, blue: 0, green: 0 } });
    s = editSeat(s, 2, {
      fleets: { red: 0, yellow: 5, blue: 0, green: 0 },
      islands: ["Foggy Island"],
    });
    s = play(s, [
      { type: "play-card", cardId: card("Pirate Hideout"), payment: FREE },
      { type: "discard", cardId: card("Well") },
      { type: "discard", cardId: card("Theater") },
    ]);
    expect(s.players.map((p) => p.coins)).toEqual([6, 6 - 2, 6]);
  });

  it("turns an unpaid loss into Debt with Cities", () => {
    let s = cardTurn(armada(3, { cities: true }), [
      [card("Pirate Hideout")],
      [card("Well")],
      [card("Theater")],
    ]);
    s = editSeat(s, 1, { fleets: { red: 0, yellow: 3, blue: 0, green: 0 } });
    s = play(s, [{ type: "play-card", cardId: card("Pirate Hideout"), payment: FREE }, null, null]);
    expect(s.step).toBe("coin-loss");
    expect(s.coinLoss).toEqual([0, 2, 0]);
  });
});

describe("Armada: Islands", () => {
  it("draws 4 for a lone explorer, keeps one, shuffles the rest back", () => {
    let s = cardTurn(armada(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 0, {
      fleets: { red: 0, yellow: 0, blue: 0, green: 1 },
      tableau: [card("Lumber Yard"), card("Timber Yard")],
    });
    // Green step 2 costs 2 Coins on Shipyard 1; a stage pays it (Wonder track Green).
    const stage = getLegalActions(s, 0).find(
      (a) => a.type === "build-wonder" && a.fleet === "green",
    );
    expect(stage).toBeDefined();
    s = play(s, [stage ?? null, null, null]);
    expect(s.pendingQueue[0]).toEqual({ kind: "island", playerIndex: 0, level: 1 });
    const offer = s.islandOffers?.[0] ?? [];
    expect(offer).toHaveLength(4);
    expect(s.islandDecks?.[1]).toHaveLength(5);
    s = resolvePending(s, { type: "pick-island", island: offer[0] });
    expect(s.players[0].islands).toEqual([offer[0]]);
    expect(s.islandDecks?.[1]).toHaveLength(8);
    expect(s.islandOffers?.[0]).toBeNull();
  });

  it("shares the whole level among several explorers, extras undealt", () => {
    let s = cardTurn(armada(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    const atOne = { red: 0, yellow: 0, blue: 0, green: 1 };
    s = editSeat(s, 0, { fleets: atOne, tableau: [card("Lumber Yard"), card("Timber Yard")] });
    s = editSeat(s, 1, { fleets: atOne, tableau: [card("Clay Pool"), card("Clay Pit")] });
    const stage = (seat: number) =>
      getLegalActions(s, seat).find((a) => a.type === "build-wonder" && a.fleet === "green") ??
      null;
    s = play(s, [stage(0), stage(1), null]);
    expect(s.islandOffers?.[0]).toHaveLength(4);
    expect(s.islandOffers?.[1]).toHaveLength(4);
    expect(s.islandDecks?.[1]).toHaveLength(1);
  });
});

describe("Armada: Naval Conflicts and Boarding", () => {
  it("hands out the Age's tokens: last, first, then a lone second", () => {
    expect(navalTokens([5, 3, 1], [true, true, true], 1)).toEqual([3, 1, -1]);
    // Tied first take the second-place token; nobody takes second.
    expect(navalTokens([5, 5, 1, 2], [true, true, true, true], 2)).toEqual([3, 3, -2, undefined]);
    // Tied last all lose; tied second take nothing.
    expect(navalTokens([7, 2, 2, 0, 0], [true, true, true, true, true], 3)).toEqual([
      7,
      undefined,
      undefined,
      -3,
      -3,
    ]);
    expect(navalTokens([2, 2, 2], [true, true, true], 1)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("lets Forgotten Oasis sit out a Naval Conflict it would lose", () => {
    let s = armada();
    s = editSeat(s, 0, { islands: ["Forgotten Oasis"] });
    s = editSeat(s, 1, { islands: ["Windy Oasis"] });
    s = editSeat(s, 2, { islands: ["Whistling Island"] });
    const w = startWork(s);
    resolveNaval(w);
    const out = finishWork(w);
    expect(out.players.map((p) => p.navalTokens)).toEqual([[], [3], [-1]]);
  });

  it("fights a Boarding as an extra war, Diplomacy or not", () => {
    let s = armada(4, { cities: true });
    // Seat 0's Pontoon boards seat 2 (right of its right neighbour).
    s = editSeat(s, 0, { tableau: [card("Pontoon")] });
    s = editSeat(s, 2, { diplomacy: 1 });
    s = { ...s, boardings: [{ from: 0, to: 2 }] };
    const w = startWork(s);
    resolveMilitaryX(w);
    const out = finishWork(w);
    // Seat 2 sits out the neighbours' wars but not the Boarding.
    expect(out.players[2].militaryTokens).toEqual([-1]);
    expect(out.players[0].militaryTokens).toEqual([1, 1, 1]);
    expect(out.boardings).toEqual([]);
  });

  it("gives Pontoon's Boarding to the player two seats right", () => {
    let s = cardTurn(armada(4), [
      [card("Pontoon")],
      [card("Altar")],
      [card("Well")],
      [card("Theater")],
    ]);
    s = editSeat(s, 0, { tableau: [card("Press")] });
    s = play(s, [{ type: "play-card", cardId: card("Pontoon"), payment: FREE }, null, null, null]);
    expect(s.boardings).toEqual([{ from: 0, to: 2 }]);
  });
});

describe("Armada: Islands' and boards' rules", () => {
  it("caps each Purple card at 10 VP", () => {
    let s = armada();
    s = editSeat(s, 0, { tableau: [card("Builders Guild")], stagesBuilt: 3 });
    s = editSeat(s, 1, { stagesBuilt: 3 });
    s = editSeat(s, 2, { stagesBuilt: 3 });
    expect(scoreFinal(s)[0].guilds).toBe(9);
    s = editSeat(s, 1, { wonderId: "giza", side: "B", stagesBuilt: 4 });
    s = editSeat(s, 2, { wonderId: "giza", side: "B", stagesBuilt: 4 });
    expect(scoreFinal(s)[0].guilds).toBe(10);
  });

  it("frees Lost Island's Wonder from its Fleet: each stage advances one of your choice", () => {
    let s = cardTurn(armada(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 0, {
      islands: ["Lost Island"],
      tableau: [card("Lumber Yard"), card("Timber Yard")],
    });
    expect(getLegalActions(s, 0).some((a) => a.type === "build-wonder" && a.fleet)).toBe(false);
    const stage = getLegalActions(s, 0).find((a) => a.type === "build-wonder");
    s = play(s, [stage ?? null, null, null]);
    expect(s.pendingQueue[0]).toEqual({ kind: "advance-fleet", playerIndex: 0 });
    s = resolvePending(s, { type: "choose-fleet", fleet: "red" });
    expect(s.players[0].fleets?.red).toBe(1);
  });

  it("builds Siracusa's stages in any order", () => {
    let s = cardTurn(armada(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 0, {
      wonderId: "siracusa",
      side: "A",
      tableau: [card("Lumber Yard"), card("Sawmill", 2), card("Press")],
    });
    const third = getLegalActions(s, 0).find((a) => a.type === "build-wonder" && a.stage === 2);
    expect(third).toBeDefined();
    s = play(s, [third ?? null, null, null]);
    expect(s.players[0].stageOrder).toEqual([2]);
    // Its effect: a Fleet of the seat's choice, and a shield.
    expect(s.pendingQueue[0]).toEqual({ kind: "advance-fleet", playerIndex: 0 });
  });
});

import { describe, expect, it } from "vitest";
import { getLegalActions } from "../rules";
import { scoreFinal } from "../scoring";
import type { GameState } from "../types";
import { cardIdName } from "../types";
import { resolveMilitaryX } from "./cities-engine";
import { getAnyCardDef } from "./defs";
import { card, cardTurn, editSeat, isLegal, newGame, play } from "./test-kit";
import { finishWork, startWork } from "./work";

/** A Cities game at an Age I card turn, on known base boards. */
function cities(n = 3, o: { leaders?: boolean; armada?: boolean } = {}): GameState {
  let s = newGame({ n, cities: true, ...o });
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
    s = editSeat(s, i, { wonderId: boards[i], side: "A" });
  });
  return s;
}

function war(s: GameState): GameState {
  const w = startWork(s);
  resolveMilitaryX(w);
  return finishWork(w);
}

describe("Cities: setup", () => {
  it("deals 8 cards a hand with n Black cards in each Age (9 with Armada)", () => {
    const s = cities(4);
    expect(s.hands.every((h) => h.length === 8)).toBe(true);
    const black = (ids: string[]) =>
      ids.filter((id) => getAnyCardDef(cardIdName(id)).color === "black");
    expect(black(s.hands.flat())).toHaveLength(4);
    expect(black(s.ageDecks[2])).toHaveLength(4);
    expect(black(s.ageDecks[3])).toHaveLength(4);
    expect(s.ageDecks[3]).toHaveLength(32);
    expect(cities(4, { armada: true }).hands.every((h) => h.length === 9)).toBe(true);
  });

  it("adds Petra and Byzantium to the Wonders only with Cities", () => {
    const seen = new Set(
      Array.from({ length: 30 }, (_, seed) =>
        newGame({ n: 7, seed, cities: true }).players.map((p) => p.wonderId),
      ).flat(),
    );
    expect(seen.has("petra")).toBe(true);
    expect(seen.has("byzantium")).toBe(true);
    expect(
      newGame({ n: 7, seed: 1, leaders: true }).players.some((p) => p.wonderId === "petra"),
    ).toBe(false);
  });
});

describe("Cities: losing Coins and Debt", () => {
  it("settles losses after every gain, each owing seat choosing Coins or Debt", () => {
    let s = cardTurn(cities(), [[card("Opium Stash")], [card("Tavern")], [card("Altar")]]);
    s = editSeat(s, 2, { coins: 0 });
    // Opium Stash: +3 for seat 0, everyone else loses 1. Seat 1 sells for 3 first.
    s = play(s, [
      {
        type: "play-card",
        cardId: card("Opium Stash"),
        payment: { kind: "resources", left: 0, right: 0 },
      },
      { type: "discard", cardId: card("Tavern") },
      null,
    ]);
    expect(s.step).toBe("coin-loss");
    expect(s.coinLoss).toEqual([0, 1, 1]);
    // Seat 2 sold too (3 Coins) — it chooses; seat 0 owes nothing.
    expect(s.selections[0]).toEqual({ type: "pay-loss", coins: 0 });
    expect(getLegalActions(s, 1)).toEqual([
      { type: "pay-loss", coins: 0 },
      { type: "pay-loss", coins: 1 },
    ]);
    s = play(s, [null, { type: "pay-loss", coins: 0 }, { type: "pay-loss", coins: 1 }]);
    // Debt may be taken with Coins in hand.
    expect(s.players[1].debt).toBe(1);
    expect(s.players[1].coins).toBe(6);
    expect(s.players[2].debt).toBe(0);
    expect(s.players[2].coins).toBe(2);
    expect(s.turn).toBe(2);
    expect(scoreFinal(s)[1].debt).toBe(-1);
    const log = s.actionLog.find((e) => e.type === "coin-loss");
    expect(log).toEqual({
      type: "coin-loss",
      age: 1,
      turn: 1,
      losses: [
        { playerIndex: 1, coins: 0, debt: 1 },
        { playerIndex: 2, coins: 1, debt: 0 },
      ],
    });
  });

  it("gives a Raider's neighbours Debt directly, not a Coin loss", () => {
    let s = cardTurn(cities(), [[card("Raider Camp")], [card("Altar")], [card("Well")]]);
    s = play(s, [
      {
        type: "play-card",
        cardId: card("Raider Camp"),
        payment: { kind: "resources", left: 0, right: 0 },
      },
      null,
      null,
    ]);
    expect(s.step).toBeUndefined();
    expect(s.players.map((p) => p.debt)).toEqual([0, 1, 1]);
    expect(s.players[0].militaryTokens).toEqual([1]);
  });
});

describe("Cities: Diplomacy", () => {
  it("sits a diplomat out: its neighbours fight each other, the token is spent", () => {
    let s = cities(4);
    s = editSeat(s, 0, { diplomacy: 2, tableau: [card("Barracks")] });
    s = editSeat(s, 1, { tableau: [card("Barracks")] });
    const out = war(s);
    expect(out.players[0].militaryTokens).toEqual([]);
    expect(out.players[0].diplomacy).toBe(1);
    // Seats 1, 2, 3 form the circle: 1 beats 2 and 3; 2 and 3 tie.
    expect(out.players[1].militaryTokens).toEqual([1, 1]);
    expect(out.players[2].militaryTokens).toEqual([-1]);
    expect(out.players[3].militaryTokens).toEqual([-1]);
    const log = out.actionLog.at(-1);
    expect(log?.type === "military" && log.diplomats).toEqual([0]);
  });

  it("has two fighters meet once, and nobody fight when one is left", () => {
    let s = cities(3);
    s = editSeat(s, 0, { diplomacy: 1 });
    s = editSeat(s, 1, { tableau: [card("Barracks")] });
    let out = war(s);
    expect(out.players[1].militaryTokens).toEqual([1]);
    expect(out.players[2].militaryTokens).toEqual([-1]);
    s = editSeat(s, 1, { diplomacy: 1 });
    out = war(s);
    expect(out.players.map((p) => p.militaryTokens)).toEqual([[], [], []]);
  });
});

describe("Cities: card effects", () => {
  it("copies a neighbour's Green science at its best", () => {
    let s = cities(3);
    s = editSeat(s, 0, { tableau: [card("Apothecary"), card("Workshop"), card("Pigeonhole")] });
    s = editSeat(s, 1, { tableau: [card("Scriptorium")] });
    // compass + gear + a copied tablet: a set.
    expect(scoreFinal(s)[0].science).toBe(3 + 7);
  });

  it("scores Prison 4 VP per 5-point Victory token (the printed card)", () => {
    let s = cities(3);
    s = editSeat(s, 0, { tableau: [card("Prison")], militaryTokens: [5, 5, 3] });
    expect(scoreFinal(s)[0].black).toBe(8);
  });

  it("makes one more of an own resource a turn with Secret Warehouse", () => {
    let s = cardTurn(cities(3), [[card("Aqueduct")], [card("Altar")], [card("Well")]]);
    // Giza (stone) + Stone Pit + the Warehouse's extra: 3 stone, no trade.
    s = editSeat(s, 0, { tableau: [card("Stone Pit"), card("Secret Warehouse")] });
    expect(
      isLegal(s, 0, {
        type: "play-card",
        cardId: card("Aqueduct"),
        payment: { kind: "resources", left: 0, right: 0 },
      }),
    ).toBe(true);
  });

  it("makes Wonder stages cost no resources with Architect Firm", () => {
    let s = cardTurn(cities(3), [[card("Altar")], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 0, { tableau: [card("Architect Firm")], coins: 0 });
    expect(
      isLegal(s, 0, {
        type: "build-wonder",
        cardId: card("Altar"),
        payment: { kind: "resources", left: 0, right: 0 },
      }),
    ).toBe(true);
  });

  it("knocks a Coin off a purchase from the right with East Clandestine Wharf", () => {
    let s = cardTurn(cities(3), [[card("Barracks")], [card("Altar")], [card("Well")]]);
    // Seat 0's right neighbour is seat 2; give it the ore.
    s = editSeat(s, 2, { tableau: [card("Ore Vein")] });
    s = editSeat(s, 0, { tableau: [card("East Clandestine Wharf")] });
    expect(
      isLegal(s, 0, {
        type: "play-card",
        cardId: card("Barracks"),
        payment: { kind: "resources", left: 0, right: 1 },
      }),
    ).toBe(true);
  });
});

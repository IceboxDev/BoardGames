import { describe, expect, it } from "vitest";
import { createInitialState } from "../../game-engine";
import type { Age, GameState, WonderId } from "../../types";
import { makeCardId } from "../../types";
import { heuristicAction } from "./choose";
import { evaluateSeat } from "./evaluate";
import { chainValue, economyValue, makePricer, militaryValue, scienceValue } from "./features";
import { WEIGHTS } from "./weights";

const card = (name: string, age: Age = 1, copy = 0) => makeCardId(name, age, copy);

/** A hand-built 3-player position: Giza (stone) at seat 0, Rhodes and Ephesos beside it. */
function position(opts: {
  age?: Age;
  turn?: number;
  tableaus?: Record<number, string[]>;
  coins?: number;
}): GameState {
  const base = createInitialState({ playerCount: 3, seed: 7, sideMode: "A" });
  const wonders: WonderId[] = ["giza", "rhodes", "ephesos"];
  return {
    ...base,
    age: opts.age ?? 1,
    turn: opts.turn ?? 1,
    players: base.players.map((p, i) => ({
      ...p,
      wonderId: wonders[i],
      side: "A",
      coins: opts.coins ?? 3,
      tableau: opts.tableaus?.[i] ?? [],
    })),
  };
}

const ev = (state: GameState, seat = 0) => evaluateSeat(state, seat, WEIGHTS, makePricer());
const withCard = (state: GameState, seat: number, id: string): GameState => ({
  ...state,
  players: state.players.map((p, i) => (i === seat ? { ...p, tableau: [...p.tableau, id] } : p)),
});

describe("evaluateSeat", () => {
  it("values the shield that breaks a tie more than one added to a safe lead", () => {
    const tied = position({ tableaus: { 0: [card("Stockade")], 1: [card("Barracks")] } });
    const breakTie =
      militaryValue(withCard(tied, 0, card("Guard Tower")), 0, WEIGHTS) -
      militaryValue(tied, 0, WEIGHTS);
    const ahead = position({
      tableaus: { 0: [card("Stockade"), card("Barracks"), card("Guard Tower")] },
    });
    const padLead =
      militaryValue(withCard(ahead, 0, card("Stockade", 1, 1)), 0, WEIGHTS) -
      militaryValue(ahead, 0, WEIGHTS);
    expect(breakTie).toBeGreaterThan(padLead);
    expect(padLead).toBeGreaterThanOrEqual(0);
  });

  it("values a resource early and hardly at all on the last pick", () => {
    const pricer = makePricer();
    const gain = (state: GameState) =>
      economyValue(withCard(state, 0, card("Loom")), 0, WEIGHTS, pricer) -
      economyValue(state, 0, WEIGHTS, pricer);
    const early = gain(position({ age: 1, turn: 1 }));
    const late = gain(position({ age: 3, turn: 6 }));
    expect(early).toBeGreaterThan(0.5);
    expect(late).toBeLessThan(early / 4);
    expect(late).toBeGreaterThanOrEqual(0);
  });

  it("values a second Loom less than the first", () => {
    const pricer = makePricer();
    const none = position({});
    const one = withCard(none, 0, card("Loom"));
    const two = withCard(one, 0, card("Loom", 2));
    const first = economyValue(one, 0, WEIGHTS, pricer) - economyValue(none, 0, WEIGHTS, pricer);
    const second = economyValue(two, 0, WEIGHTS, pricer) - economyValue(one, 0, WEIGHTS, pricer);
    expect(second).toBeLessThan(first);
  });

  it("values an open chain while its target can still come, not after", () => {
    const pricer = makePricer();
    const baths = { 0: [card("Baths")] };
    expect(chainValue(position({ age: 1, tableaus: baths }), 0, WEIGHTS, pricer)).toBeGreaterThan(
      0,
    );
    expect(chainValue(position({ age: 3, tableaus: baths }), 0, WEIGHTS, pricer)).toBe(0);
  });

  it("counts the greens still to come, so a collector values one more", () => {
    const none = position({});
    const some = position({ tableaus: { 0: [card("Apothecary"), card("Apothecary", 1, 1)] } });
    expect(scienceValue(none, 0, WEIGHTS)).toBeGreaterThan(0);
    // The same green is worth more to a city that already has two of its symbol.
    const gain = (s: GameState) => ev(withCard(s, 0, card("Apothecary", 1, 2))).total - ev(s).total;
    expect(gain(some)).toBeGreaterThan(gain(none));
  });

  it("scores the green that completes a set above the set's 7 points", () => {
    const two = position({ tableaus: { 0: [card("Apothecary"), card("Workshop")] } });
    const three = withCard(two, 0, card("Scriptorium"));
    expect(ev(three).total - ev(two).total).toBeGreaterThan(7);
  });

  it("never reads another hand, the Age decks or the discard pile", () => {
    let state = createInitialState({ playerCount: 4, seed: 21, sideMode: "random" });
    state = { ...state, discard: [card("Baths"), card("Altar")] };
    // Same public table, every hidden card moved around.
    const hidden = [
      ...state.hands[1],
      ...state.hands[2],
      ...state.hands[3],
      ...state.ageDecks[2],
      ...state.ageDecks[3],
      ...state.discard,
    ].reverse();
    let k = 0;
    const take = (n: number) => {
      const out = hidden.slice(k, k + n);
      k += n;
      return out;
    };
    const shuffled: GameState = {
      ...state,
      hands: state.hands.map((h, i) => (i === 0 ? h : take(h.length))),
      ageDecks: { 2: take(state.ageDecks[2].length), 3: take(state.ageDecks[3].length) },
      discard: take(state.discard.length),
    };
    expect(ev(shuffled).total).toBeCloseTo(ev(state).total, 9);
    expect(heuristicAction(shuffled, 0)).toEqual(heuristicAction(state, 0));
  });
});

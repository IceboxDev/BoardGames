import { createInitialState } from "@boardgames/core/games/durak/game-engine";
import { buildPlayerView } from "@boardgames/core/games/durak/player-view";
import { getLegalActions } from "@boardgames/core/games/durak/rules";
import type { Card, DurakPlayerView, GameState } from "@boardgames/core/games/durak/types";
import { describe, expect, it } from "vitest";
import { mapDurakLog } from "../log-mapper";
import { seatLabels } from "./names";
import { seatRole as roleFor } from "./roles";
import { attackFromSelection, defendTargets, handMode, playableIds, toggleCard } from "./selection";
import { boutLine, statusLine } from "./status";
import { trackCards } from "./track";

function deal(players = 2, seed = 3): { state: GameState; view: DurakPlayerView } {
  const state = createInitialState(players, Array(players).fill(null), seed);
  return { state, view: buildPlayerView(state, state.attackerIndex) };
}

describe("seat labels", () => {
  it("calls the viewer You and numbers identical names", () => {
    const { view } = deal(4);
    const labels = seatLabels({ ...view, me: 1 }, ["Shark", "Ana", "Shark", "Shark"]);
    expect(labels).toEqual(["Shark 1", "You", "Shark 2", "Shark 3"]);
  });
});

describe("selecting cards", () => {
  it("opens with cards of one rank, starting over on another rank", () => {
    const { state, view } = deal();
    const legal = getLegalActions(state);
    expect(handMode(view, legal)).toBe("lead");
    const [a, b] = view.hand;
    let sel = toggleCard(view, legal, [], a);
    expect(sel).toEqual([a.id]);
    sel = toggleCard(view, legal, sel, b);
    expect(sel).toEqual(a.rank === b.rank ? [a.id, b.id] : [b.id]);
    expect(attackFromSelection(view, legal, sel)).toMatchObject({ type: "attack" });
  });

  it("asks for a target when defending and lists what the card beats", () => {
    const { state } = deal();
    const lead = state.players[state.attackerIndex].hand[0];
    state.table = [{ attack: lead, defense: null, by: state.attackerIndex }];
    state.players[state.attackerIndex].hand = state.players[state.attackerIndex].hand.slice(1);
    state.phase = "defend";
    const view = buildPlayerView(state, state.defenderIndex);
    const legal = getLegalActions(state);
    expect(handMode(view, legal)).toBe("defend");
    const beater = legal.find((a) => a.type === "defend");
    if (beater?.type === "defend") {
      expect(defendTargets(legal, [beater.cardId])).toEqual([0]);
      expect(playableIds(legal).has(beater.cardId)).toBe(true);
    }
  });
});

describe("the felt's status line", () => {
  it("reads from the viewer's side", () => {
    const { view } = deal();
    const labels = seatLabels(view, ["A", "B"]);
    expect(statusLine(view, labels)).toMatch(/^Your lead against/);
    expect(boutLine(view)).toBe(`Bout 1 · 0 of ${view.boutLimit} cards`);
    expect(roleFor(view, view.attackerIndex)).toBe("attacks");
  });
});

describe("the card tracker", () => {
  it("marks the viewer's hand and the trump under the stock", () => {
    const { view } = deal();
    const tracked = trackCards(view);
    const mine = (c: Card) => tracked.get(`${c.suit}-${c.rank}`)?.where;
    expect(view.hand.every((c) => mine(c) === "mine")).toBe(true);
    expect(mine(view.trumpCard)).toBe("stock");
  });
});

describe("the history log", () => {
  it("names players from the viewer's side, one block per bout", () => {
    const blocks = mapDurakLog(
      [
        { turn: 0, playerIndex: 0, action: "attack", cards: [{ id: 0, suit: "hearts", rank: 6 }] },
        { turn: 0, playerIndex: 1, action: "take" },
        { turn: 1, playerIndex: 1, action: "bout-lost" },
      ],
      ["You", "Shark"],
    );
    expect(blocks).toHaveLength(1);
    expect(blocks[0].actions.map((a) => a.spans[0])).toMatchObject([
      { text: "You" },
      { text: "Shark" },
      { text: "Shark" },
    ]);
  });
});

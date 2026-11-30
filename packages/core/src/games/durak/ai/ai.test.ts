import { describe, expect, it } from "vitest";
import { createRng } from "../../../lib/rng";
import { applyAction, createInitialState, DEFAULT_CONFIG } from "../game-engine";
import { checkAction, getActors } from "../rules";
import type { DurakConfig } from "../types";
import { counterAction, rookieAction } from "./heuristics";
import { seatKnowledge } from "./knowledge";
import { candidateActions, sampleWorld, sharkAction } from "./search";

const PEREVODNOY: DurakConfig = { ...DEFAULT_CONFIG, variant: "perevodnoy" };
const RACE: DurakConfig = { ...PEREVODNOY, throwInOpens: "any-time", throwOrder: "fastest" };

describe("Durak AIs", () => {
  it.each([
    [2, PEREVODNOY],
    [3, PEREVODNOY],
    [5, PEREVODNOY],
    [4, RACE],
  ] as const)("only ever choose legal moves (%i players)", (players, config) => {
    for (let seed = 1; seed <= 6; seed++) {
      const state = createInitialState(players, Array(players).fill(null), seed, config);
      const rng = createRng(seed);
      for (let step = 0; state.phase !== "game-over" && step < 2000; step++) {
        // Whoever may move — in a race any of them can be first.
        const actors = getActors(state);
        const seat = actors[step % actors.length];
        for (const a of candidateActions(state, seat))
          expect(checkAction(state, seat, a)).toBeNull();
        const pick =
          step % 3 === 0
            ? sharkAction(state, seat, rng, { playouts: 8, maxSteps: 400 })
            : step % 3 === 1
              ? counterAction(state, seat)
              : rookieAction(state, seat);
        expect(checkAction(state, seat, pick)).toBeNull();
        applyAction(state, pick, seat);
      }
      expect(state.phase).toBe("game-over");
    }
  });

  it("imagines worlds that keep every card it has seen where it saw it", () => {
    const state = createInitialState(3, [null, null, null], 8);
    applyAction(state, {
      type: "attack",
      cardIds: [state.players[state.attackerIndex].hand[0].id],
    });
    applyAction(state, { type: "take" });
    while (state.phase === "pile-on") applyAction(state, { type: "pass" });
    const seat = state.attackerIndex;
    const k = seatKnowledge(state, seat);
    const world = sampleWorld(state, seat, createRng(1));
    // Own hand untouched, known cards stay with their holder, the deck is whole.
    expect(world.players[seat].hand).toEqual(state.players[seat].hand);
    world.players.forEach((p, i) => {
      expect(p.hand).toHaveLength(state.players[i].hand.length);
      for (const c of k.knownCards[i]) expect(p.hand).toContainEqual(c);
    });
    expect(world.drawPile).toHaveLength(state.drawPile.length);
    expect(world.drawPile[world.drawPile.length - 1]).toEqual(state.trumpCard);
    const all = [...world.drawPile, ...world.discardPile, ...world.players.flatMap((p) => p.hand)];
    expect(new Set(all.map((c) => c.id)).size).toBe(36);
  });

  it("is reproducible from its seed", () => {
    const state = createInitialState(2, [null, null], 4);
    const a = sharkAction(state, state.attackerIndex, createRng(9));
    const b = sharkAction(state, state.attackerIndex, createRng(9));
    expect(a).toEqual(b);
  });
});

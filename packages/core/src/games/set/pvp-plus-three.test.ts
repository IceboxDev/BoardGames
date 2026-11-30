import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import { applyMove, setPvpMachine, setPvpSpec, startContext } from "./pvp-machine";

// "+3": when nobody sees a SET, every player asks and three more cards are
// dealt beside the table — no penalty either way.

/** A started game with its twelve cards on the table. */
function dealt() {
  let ctx = startContext(7, 0);
  for (let i = 0; i < 12; i++) ctx = applyMove(ctx, { kind: "deal", at: i });
  return ctx;
}

describe("Set PvP +3", () => {
  it("one ask waits for the other player; both asks deal three new cards", () => {
    const start = dealt();
    const one = applyMove(start, { kind: "plus-three", seat: 0, at: 20 });
    expect(one.plusThreeVotes).toEqual([0]);
    expect(one.dealQueue).toEqual([]);
    expect(one.players[0].penalties).toBe(0);

    const both = applyMove(one, { kind: "plus-three", seat: 1, at: 21 });
    expect(both.plusThreeVotes).toEqual([]);
    expect(both.slots).toHaveLength(15);
    expect(both.dealQueue.map((d) => d.slotIndex)).toEqual([12, 13, 14]);
    expect(both.deck).toHaveLength(start.deck.length - 3);
    expect(both.players.every((p) => p.penalties === 0)).toBe(true);
  });

  it("asking again withdraws the ask", () => {
    const one = applyMove(dealt(), { kind: "plus-three", seat: 1, at: 20 });
    const back = applyMove(one, { kind: "plus-three", seat: 1, at: 21 });
    expect(back.plusThreeVotes).toEqual([]);
    expect(back.slots).toHaveLength(12);
  });

  describe("in the machine", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("is offered once the table is dealt, and both asks deal the cards", () => {
      const actor = createActor(setPvpMachine).start();
      actor.send({ type: "START", seed: 7 });
      vi.advanceTimersByTime(600 * 13);
      expect(actor.getSnapshot().matches("playing")).toBe(true);
      expect(setPvpSpec.getLegalActions(actor.getSnapshot(), 0)).toContainEqual({
        type: "PLUS_THREE",
      });

      actor.send({ type: "PLUS_THREE", playerIndex: 0 });
      expect(setPvpSpec.getPlayerView(actor.getSnapshot(), 1).plusThreeVotes).toEqual([0]);
      actor.send({ type: "PLUS_THREE", playerIndex: 1 });
      vi.advanceTimersByTime(600 * 4);

      const ctx = actor.getSnapshot().context;
      expect(ctx.slots).toHaveLength(15);
      expect(ctx.slots.every((s) => s !== null)).toBe(true);
      expect(actor.getSnapshot().matches("playing")).toBe(true);
      expect(ctx.moves.filter((m) => m.kind === "plus-three")).toHaveLength(2);
      actor.stop();
    });

    it("is not offered while someone is picking cards", () => {
      const actor = createActor(setPvpMachine).start();
      actor.send({ type: "START", seed: 7 });
      vi.advanceTimersByTime(600 * 13);
      actor.send({ type: "CALL_SET", playerIndex: 0 });
      expect(setPvpSpec.getLegalActions(actor.getSnapshot(), 1)).not.toContainEqual({
        type: "PLUS_THREE",
      });
      actor.stop();
    });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import { createRng } from "../../lib/rng";
import { findAllSets } from "./deck";
import { setPvpMachine, setPvpSpec } from "./pvp-machine";
import { replayViews } from "./replay-views";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A whole race on the machine: two players calling, mostly finding sets, sometimes missing. */
async function playGame(seed: number) {
  const actor = createActor(setPvpMachine).start();
  actor.send(setPvpSpec.buildStart({ seats: [], config: {}, seed }));
  const rng = createRng(seed + 99);
  for (let i = 0; i < 3000 && !setPvpSpec.isGameOver(actor.getSnapshot()); i++) {
    await vi.advanceTimersByTimeAsync(300 + Math.floor(rng() * 600));
    const snap = actor.getSnapshot();
    const seat = rng() < 0.5 ? 0 : 1;
    const send = (action: unknown, by: number) => {
      const v = setPvpSpec.validateAction(actor.getSnapshot(), by, {
        type: "PLAYER_ACTION",
        action,
      });
      if (v.ok) actor.send(v.event);
    };
    const table = setPvpSpec.getPlayerView(snap, seat).slots.filter((c) => c !== null);
    const set = findAllSets(table)[0];
    if (set && setPvpSpec.getLegalActions(snap, seat).some((a) => a.type === "CALL_SET")) {
      send({ type: "CALL_SET" }, seat);
      if (rng() < 0.05) continue; // let the clock run out
      const miss = rng() < 0.15;
      const picks = miss ? [set[0], set[1], table.find((c) => !set.includes(c)) ?? set[2]] : set;
      for (const card of picks) {
        await vi.advanceTimersByTimeAsync(100);
        send({ type: "SELECT_CARD", cardId: card.id }, seat);
      }
    }
  }
  return actor;
}

describe("Set PvP replay views", () => {
  it("rebuilds the whole race, ending on the final board", async () => {
    const actor = await playGame(3);
    const snap = actor.getSnapshot();
    expect(setPvpSpec.isGameOver(snap)).toBe(true);
    const log = JSON.parse(JSON.stringify(setPvpSpec.getReplayLog(snap)));
    const views = replayViews(log, 1, 2);
    expect(views?.length ?? 0).toBeGreaterThan(1);
    expect(views?.at(-1)).toEqual(JSON.parse(JSON.stringify(setPvpSpec.getPlayerView(snap, 1))));
    const result = setPvpSpec.getResult(snap);
    expect(result?.players[0].penalties ?? 0).toBeGreaterThan(0);
    actor.stop();
  });

  it("a v1 log (seed and result only) is null", () => {
    expect(replayViews({ formatVersion: 1, seed: 3, result: {} }, 0)).toBeNull();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import { parksMachine, parksSpec } from "./machine";
import { replayViews } from "./replay-views";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("parks replayViews", () => {
  it("rebuilds every position of a finished game, ending on the final view", async () => {
    const actor = createActor(parksMachine);
    actor.start();
    actor.send({ type: "START", strategies: ["greedy", "greedy"], seed: 11 });
    for (let i = 0; i < 2000 && !actor.getSnapshot().matches("gameOver"); i++) {
      await vi.advanceTimersByTimeAsync(400);
    }
    const snapshot = actor.getSnapshot();
    expect(snapshot.matches("gameOver")).toBe(true);

    const log = JSON.parse(JSON.stringify(parksSpec.getReplayLog(snapshot)));
    const views = replayViews(log, 1);
    expect(views).not.toBeNull();
    expect(views?.length ?? 0).toBeGreaterThan(1);
    expect(views?.at(-1)).toEqual(parksSpec.getPlayerView(snapshot, 1));
    actor.stop();
  });

  it("returns null for a v1 log (no moves recorded)", () => {
    expect(replayViews({ formatVersion: 1, seed: 3, actionLog: [] }, 0)).toBeNull();
  });
});

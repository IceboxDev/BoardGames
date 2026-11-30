import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import { sushiGoMachine, sushiGoSpec } from "./machine";
import { replayViews } from "./replay-views";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sushi-go replayViews", () => {
  it("rebuilds every turn of a finished game, ending on the final view", async () => {
    const actor = createActor(sushiGoMachine);
    actor.start();
    actor.send({ type: "START", playerCount: 3, humanPlayers: [], strategyId: "random", seed: 5 });
    for (let i = 0; i < 500 && !actor.getSnapshot().matches("gameOver"); i++) {
      await vi.advanceTimersByTimeAsync(1200);
    }
    const snapshot = actor.getSnapshot();
    expect(snapshot.matches("gameOver")).toBe(true);

    const log = JSON.parse(JSON.stringify(sushiGoSpec.getReplayLog(snapshot)));
    const views = replayViews(log, 2);
    expect(views).not.toBeNull();
    // The deal plus 3 rounds of 9 turns at three seats.
    expect(views).toHaveLength(1 + 27);
    // The replay knows nothing of the AI's id or its last Nash solve.
    const final = sushiGoSpec.getPlayerView(snapshot, 2);
    expect(views?.at(-1)).toEqual({ ...final, strategyId: undefined, nashAnalysis: null });
    actor.stop();
  });

  it("returns null when the log doesn't rebuild the saved scores", () => {
    expect(replayViews({ seed: 1, roundScores: [[1, 2]], actionLog: [] }, 0)).toBeNull();
    expect(replayViews({ nope: true }, 0)).toBeNull();
  });
});

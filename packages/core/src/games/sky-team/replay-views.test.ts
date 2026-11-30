import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import { skyTeamMachine, skyTeamSpec } from "./machine";
import { replayViews } from "./replay-views";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sky-team replayViews", () => {
  it("gives a view per step of a finished game, ending on the final view", async () => {
    const actor = createActor(skyTeamMachine);
    actor.start();
    actor.send({
      type: "START",
      scenarioId: "yul-montreal",
      seed: 7,
      humanPlayers: [],
      aiStrategy: "stub",
    });
    for (let i = 0; i < 200 && !actor.getSnapshot().matches("gameOver"); i++) {
      await vi.advanceTimersByTimeAsync(1500);
    }
    const snapshot = actor.getSnapshot();
    expect(snapshot.matches("gameOver")).toBe(true);

    const log = JSON.parse(JSON.stringify(skyTeamSpec.getReplayLog(snapshot)));
    for (const seat of [0, 1]) {
      const views = replayViews(log, seat);
      expect(views?.length ?? 0).toBeGreaterThan(1);
      expect(views?.at(-1)).toEqual(skyTeamSpec.getPlayerView(snapshot, seat));
    }
    actor.stop();
  });

  it("returns null for a malformed log", () => {
    expect(replayViews({ steps: [] }, 0)).toBeNull();
    expect(replayViews(null, 0)).toBeNull();
  });
});

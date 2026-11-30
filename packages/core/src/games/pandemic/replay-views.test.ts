import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import { rngFrom, rngStateFromSeed } from "../../lib/rng";
import { pandemicMachine, pandemicSpec } from "./machine";
import { replayViews } from "./replay-views";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Moves the engine lists fully formed (the rest need the UI to complete them). */
const CONCRETE = new Set([
  "drive_ferry",
  "direct_flight",
  "shuttle_flight",
  "build_station",
  "treat_disease",
  "share_give",
  "share_take",
  "dispatcher_move_to_pawn",
  "dispatcher_move_as",
  "contingency_take",
  "pass",
  "discard_card",
]);

describe("pandemic replayViews", () => {
  it("gives a view per step of a finished game, ending on the final view", async () => {
    const rng = rngFrom({ rngState: rngStateFromSeed(17) });
    const actor = createActor(pandemicMachine);
    actor.start();
    actor.send({ type: "START", config: { numPlayers: 2, difficulty: 4, seed: 17 } });
    for (let i = 0; i < 5000 && !actor.getSnapshot().matches("gameOver"); i++) {
      const snapshot = actor.getSnapshot();
      const legal = pandemicSpec.getLegalActions(snapshot, 0).filter((a) => CONCRETE.has(a.kind));
      const pick = legal[Math.floor(rng() * legal.length)];
      const validated = pick
        ? pandemicSpec.validateAction(snapshot, 0, { type: "PLAYER_ACTION", action: pick })
        : null;
      if (validated?.ok) {
        actor.send(validated.event);
        // Draw / epidemic / infect ignore moves: only a move that landed skips the clock.
        if (actor.getSnapshot() !== snapshot) continue;
      }
      await vi.advanceTimersByTimeAsync(300);
    }
    const snapshot = actor.getSnapshot();
    expect(snapshot.matches("gameOver")).toBe(true);

    const log = JSON.parse(JSON.stringify(pandemicSpec.getReplayLog(snapshot)));
    const views = replayViews(log, 1);
    expect(views?.length ?? 0).toBeGreaterThan(1);
    expect(views?.at(-1)).toEqual(pandemicSpec.getPlayerView(snapshot, 1));
    actor.stop();
  });

  it("returns null for a malformed log", () => {
    expect(replayViews({ steps: [{ state: {} }] }, 0)).toBeNull();
  });
});

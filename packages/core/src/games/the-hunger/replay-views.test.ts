import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import { heuristicPick } from "./ai-heuristic";
import { theHungerMachine, theHungerSpec } from "./machine";
import { replayViews } from "./replay-views";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** A game with a person at seat 0 (heuristic picks, an Undo now and then) and an AI at seat 1. */
async function playGame(seed: number) {
  const actor = createActor(theHungerMachine);
  actor.start();
  actor.send({
    type: "START",
    playerCount: 2,
    strategies: [null, "heuristic-v1"],
    seed,
    beats: { ai: 1 },
  });
  let undos = 0;
  let personal = 0;
  for (let i = 0; i < 20_000 && !actor.getSnapshot().matches("gameOver"); i++) {
    const snap = actor.getSnapshot();
    const legal = theHungerSpec.getLegalActions(snap, 0);
    if (legal.length === 0) {
      await vi.advanceTimersByTimeAsync(5);
      continue;
    }
    personal++;
    const canUndo = legal.some((a) => a.type === "undo");
    const action =
      canUndo && personal % 4 === 0
        ? { type: "undo" as const }
        : heuristicPick(
            snap.context.gameState,
            0,
            legal.filter((a) => a.type !== "undo"),
          );
    if (action.type === "undo") undos++;
    const v = theHungerSpec.validateAction(snap, 0, { type: "PLAYER_ACTION", action });
    if (!v.ok) throw new Error(v.reason);
    actor.send(v.event);
  }
  const snap = actor.getSnapshot();
  expect(snap.matches("gameOver")).toBe(true);
  actor.stop();
  return { snap, undos };
}

describe("replayViews", () => {
  it("rebuilds a format-2 game exactly, undos included", async () => {
    const { snap, undos } = await playGame(17);
    expect(undos).toBeGreaterThan(0);
    const log = theHungerSpec.getReplayLog?.(snap);
    for (const seat of [0, 1]) {
      const views = replayViews(log, seat, 2);
      expect(views?.length ?? 0).toBeGreaterThan(1);
      expect(views?.at(-1)).toEqual(theHungerSpec.getPlayerView(snap, seat));
      expect(views?.[0].phase).toBe("setup");
    }
  });

  it("rebuilds a format-1 game (no moves) by searching the engine's log", async () => {
    const { snap } = await playGame(5);
    const full = theHungerSpec.getReplayLog?.(snap) as Record<string, unknown>;
    const { moves: _moves, ...rest } = full;
    const old = { ...rest, formatVersion: 1 };
    const views = replayViews(old, 0, 2, Number.POSITIVE_INFINITY);
    const final = theHungerSpec.getPlayerView(snap, 0);
    expect(views?.length ?? 0).toBeGreaterThan(1);
    expect(views?.at(-1)?.log).toEqual(final.log);
    expect(views?.at(-1)?.result?.scores).toEqual(final.result?.scores);
  });

  it("returns null for a log it can't read", () => {
    expect(replayViews(null, 0)).toBeNull();
    expect(replayViews({ formatVersion: 2, seed: "x" }, 0)).toBeNull();
  });
});

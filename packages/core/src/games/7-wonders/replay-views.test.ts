import { describe, expect, it } from "vitest";
import { createActor, type SnapshotFrom, waitFor } from "xstate";
import { sevenWondersMachine, sevenWondersSpec } from "./machine";
import { replayViews } from "./replay-views";
import type { SideMode } from "./types";

const fastMachine = sevenWondersMachine.provide({ delays: { revealDelay: 0 } });
type Snap = SnapshotFrom<typeof sevenWondersMachine>;

/** Plays a game to the end: AI seats as Architect, `null` seats as a person choosing by a fixed rule. */
async function playGame(opts: {
  strategies: ("heuristic" | null)[];
  seed: number;
  sideMode: SideMode;
  edifice: boolean;
}): Promise<Snap> {
  const actor = createActor(fastMachine);
  actor.start();
  actor.send({ type: "START", ...opts });
  const people = opts.strategies.flatMap((s, i) => (s === null ? [i] : []));
  const toAct = (s: Snap) => people.find((p) => sevenWondersSpec.getLegalActions(s, p).length > 0);
  for (let n = 0; ; n++) {
    const snap = await waitFor(actor, (s) => s.matches("gameOver") || toAct(s) !== undefined);
    if (snap.matches("gameOver")) break;
    const seat = toAct(snap) ?? 0;
    const legal = sevenWondersSpec.getLegalActions(snap, seat);
    const v = sevenWondersSpec.validateAction(snap, seat, {
      type: "PLAYER_ACTION",
      action: legal[(n * 7) % legal.length],
    });
    if (!v.ok) throw new Error(v.reason);
    actor.send(v.event);
  }
  const end = actor.getSnapshot();
  actor.stop();
  return end;
}

describe("replayViews", () => {
  it("rebuilds a game with a person, chosen sides and Edifice exactly", async () => {
    const snap = await playGame({
      strategies: [null, "heuristic", "heuristic"],
      seed: 31,
      sideMode: "choose",
      edifice: true,
    });
    const log = sevenWondersSpec.getReplayLog?.(snap);
    for (const seat of [0, 2]) {
      const views = replayViews(log, seat, 3);
      expect(views?.length ?? 0).toBeGreaterThan(18);
      expect(views?.[0].phase).toBe("choosing-sides");
      expect(views?.at(-1)).toEqual(sevenWondersSpec.getPlayerView(snap, seat));
    }
  });

  it("rebuilds an all-AI 7-player game with pending actions", async () => {
    const snap = await playGame({
      // Architect is deterministic, so this deal surely reaches a pending
      // action (a Babylon seventh card or a Halikarnassos pick); random seats
      // play by Math.random and sometimes never did.
      strategies: Array.from({ length: 7 }, () => "heuristic" as const),
      seed: 123,
      sideMode: "random",
      edifice: false,
    });
    expect(snap.context.gameState.actionLog.some((e) => e.type === "pending")).toBe(true);
    const views = replayViews(sevenWondersSpec.getReplayLog?.(snap), 4, 7);
    expect(views?.length ?? 0).toBeGreaterThan(18);
    expect(views?.at(-1)).toEqual(sevenWondersSpec.getPlayerView(snap, 4));
  });

  it("returns null for a format-2 log", () => {
    expect(replayViews({ formatVersion: 2, seed: 1, strategies: [], actionLog: [] }, 0)).toBeNull();
    expect(replayViews(undefined, 0)).toBeNull();
  });
});

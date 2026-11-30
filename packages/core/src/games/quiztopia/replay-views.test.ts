import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createActor } from "xstate";
import { createRng } from "../../lib/rng.ts";
import { quiztopiaMachine, quiztopiaSpec } from "./machine.ts";
import { createFixtureQuestionSource, setQuestionSource } from "./question-source.ts";
import { replayViews } from "./replay-views.ts";

beforeAll(() => setQuestionSource(createFixtureQuestionSource()));
afterAll(() => setQuestionSource(null));

/** A whole table on the machine, every seat picking a seeded-random legal move. */
function playRandomGame(playerCount: number, seed: number, expert: boolean) {
  const actor = createActor(quiztopiaMachine).start();
  actor.send(
    quiztopiaSpec.buildStart({
      seats: Array.from({ length: playerCount }, () => ({ kind: "human" as const })),
      config: { difficulty: 1, expert, deck: "original" },
      seed,
    }),
  );
  const rng = createRng(seed * 7 + 1);
  for (let i = 0; i < 2000 && !quiztopiaSpec.isGameOver(actor.getSnapshot()); i++) {
    const snap = actor.getSnapshot();
    const moves = Array.from({ length: playerCount }, (_, seat) =>
      quiztopiaSpec.getLegalActions(snap, seat).map((action) => ({ seat, action })),
    ).flat();
    const pick = moves[Math.floor(rng() * moves.length)];
    if (!pick) throw new Error("no legal move");
    const v = quiztopiaSpec.validateAction(snap, pick.seat, {
      type: "PLAYER_ACTION",
      action: pick.action,
    });
    if (!v.ok) throw new Error(v.reason);
    actor.send(v.event);
  }
  return actor;
}

describe("Quiztopia replay views", () => {
  for (const [players, seed, expert] of [
    [1, 3, false],
    [3, 5, true],
    [4, 9, false],
  ] as const) {
    it(`rebuilds a ${players}-player game (seed ${seed}) to the seat's final view`, () => {
      const actor = playRandomGame(players, seed, expert);
      const snap = actor.getSnapshot();
      expect(quiztopiaSpec.isGameOver(snap)).toBe(true);
      // Through JSON, as the server stores it.
      const log = JSON.parse(JSON.stringify(quiztopiaSpec.getReplayLog(snap)));
      for (let seat = 0; seat < players; seat++) {
        const views = replayViews(log, seat, players);
        expect(views?.length ?? 0).toBeGreaterThan(1);
        expect(views?.at(-1)).toEqual(quiztopiaSpec.getPlayerView(snap, seat));
      }
      actor.stop();
    });
  }

  it("a v1 log (summaries only) is null", () => {
    expect(replayViews({ slug: "quiztopia", formatVersion: 1, questions: [] }, 0)).toBeNull();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import { botcMachine, botcSpec } from "./machine.ts";
import { BotcConfigSchema, STAND_IN_STRATEGY } from "./manifest.ts";
import { OnlineActionSchema } from "./online/actions.ts";
import { applyOnline, tickVote } from "./online/apply.ts";
import { createOnlineGame } from "./online/create.ts";
import { BotcReplayLogSchema } from "./online/state.ts";
import { replayViews } from "./replay-views.ts";

const bot = { kind: "ai", strategy: STAND_IN_STRATEGY } as const;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A whole stand-in game on the machine, every seat (the Storyteller too) a bot. */
async function playBotGame(players: number, seed: number) {
  const seats = Array.from({ length: players + 1 }, () => bot);
  const actor = createActor(botcMachine).start();
  actor.send(botcSpec.buildStart({ seats, config: BotcConfigSchema.parse({}), seed }));
  for (let i = 0; i < 2000 && !botcSpec.isGameOver(actor.getSnapshot()); i++) {
    await vi.advanceTimersByTimeAsync(60_000);
  }
  return actor;
}

describe("BotC replay views", () => {
  it("rebuilds every seat's view of a whole game, ending on what it saw at the end", async () => {
    const actor = await playBotGame(5, 3);
    const snap = actor.getSnapshot();
    expect(botcSpec.isGameOver(snap)).toBe(true);
    const log = botcSpec.getReplayLog(snap);
    expect(log).not.toBeNull();
    for (const seat of [0, 2]) {
      const views = replayViews(log, seat);
      expect(views).not.toBeNull();
      expect(views?.length ?? 0).toBeGreaterThan(1);
      expect(views?.at(-1)).toEqual(botcSpec.getPlayerView(snap, seat));
    }
    actor.stop();
  });

  it("the actions alone re-apply to the saved final state", async () => {
    const actor = await playBotGame(5, 4);
    const log = BotcReplayLogSchema.parse(botcSpec.getReplayLog(actor.getSnapshot()));
    let game = createOnlineGame({ names: log.names, config: log.config, seed: log.seed });
    for (const entry of log.actions) {
      game = tickVote(game, entry.at);
      const result = applyOnline(
        game,
        entry.seat,
        OnlineActionSchema.parse(entry.action),
        entry.at,
      );
      expect(result.ok).toBe(true);
      if (result.ok) game = result.game;
    }
    expect({ ...game, log: [] }).toEqual(log.final);
    actor.stop();
  });

  it("an unreadable log is null", () => {
    expect(replayViews({ formatVersion: 0 }, 0)).toBeNull();
    expect(replayViews(null, 0)).toBeNull();
  });
});

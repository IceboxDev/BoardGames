import { decryptoMachine, decryptoSpec } from "@boardgames/core/games/decrypto/machine";
import { DecryptoReplayLogSchema } from "@boardgames/core/games/decrypto/record";
import { describe, expect, it } from "vitest";
import { createActor, waitFor } from "xstate";
import { viewFromReplay } from "./replay";

describe("a saved Decrypto game as the debrief's view", () => {
  it("rebuilds tokens, tapes and the result from the log", async () => {
    const actor = createActor(decryptoMachine);
    actor.start();
    actor.send({
      type: "START",
      humanPlayers: [],
      seed: 11,
      beats: { roundStart: 1, aiBeat: 1, reveal: 1, roundEnd: 1, revealTimeout: 1 },
    });
    await waitFor(actor, (s) => decryptoSpec.isGameOver(s));
    const snapshot = actor.getSnapshot();
    const log = DecryptoReplayLogSchema.parse(
      JSON.parse(JSON.stringify(decryptoSpec.getReplayLog(snapshot))),
    );
    const view = viewFromReplay(log);
    const live = decryptoSpec.getPlayerView(snapshot, 0);
    expect(view.tokens).toEqual(live.tokens);
    expect(view.noteSheet).toEqual(live.noteSheet);
    expect(view.result?.reason).toBe(live.result?.reason);
    expect(view.myKeywords).toEqual(live.myKeywords);
    expect(view.roundSummaries.length).toBe(live.roundSummaries.length);
    actor.stop();
  });
});

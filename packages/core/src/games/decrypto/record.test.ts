import { describe, expect, it } from "vitest";
import { createActor, waitFor } from "xstate";
import { decryptoMachine, decryptoSpec } from "./machine";
import { DecryptoReplayLogSchema, playerRecord } from "./record";

describe("the decrypto record", () => {
  it("parses a finished game's log and tallies a seat's play", async () => {
    const actor = createActor(decryptoMachine);
    actor.start();
    actor.send({
      type: "START",
      humanPlayers: [],
      seed: 7,
      beats: { roundStart: 1, aiBeat: 1, reveal: 1, roundEnd: 1, revealTimeout: 1 },
    });
    await waitFor(actor, (s) => decryptoSpec.isGameOver(s));
    const log = DecryptoReplayLogSchema.parse(
      JSON.parse(JSON.stringify(decryptoSpec.getReplayLog(actor.getSnapshot()))),
    );
    expect(log.aiModels).toHaveLength(4);
    const record = playerRecord([{ log, seat: 0 }]);
    expect(record.games).toBe(1);
    expect(record.wins + record.losses + record.shared).toBe(1);
    // Seat 0 encrypts round 1; seat 1 encrypts round 2, which seat 0 decodes.
    expect(record.sent).toBe(1);
    expect(record.decodes).toBe(1);
    actor.stop();
  });
});

import {
  deriveParticipantResult,
  lastStandingPlacement,
} from "@boardgames/core/history/participant-results";
import type { MatchOutcomeLastStanding } from "@boardgames/core/history/types";
import { describe, expect, it } from "vitest";
import { describeDurakError, durakNote, durakOutOrder, withDurakOutOrder } from "./durak-record";

const players = ["ana", "ben", "cai", "dee"].map((id) => ({ userId: id, displayName: id }));
const outcome = (order: string[]): MatchOutcomeLastStanding => ({
  kind: "last-standing",
  players: withDurakOutOrder(players, order),
});

describe("Durak as a recorded match", () => {
  it("makes the first out the only winner and the last one holding cards the durak", () => {
    const o = outcome(["cai", "ana", "dee"]);
    expect(deriveParticipantResult(o, "cai")).toBe("win");
    expect(deriveParticipantResult(o, "ana")).toBe("loss");
    expect(deriveParticipantResult(o, "ben")).toBe("loss");
    expect(lastStandingPlacement(o, "cai")).toEqual({ place: 1, total: 4 });
    expect(lastStandingPlacement(o, "dee")).toEqual({ place: 3, total: 4 });
    expect(lastStandingPlacement(o, "ben")).toEqual({ place: 4, total: 4 });
    expect(o.players.map((p) => durakNote(p))).toEqual(["2nd out", "Durak", "1st out", "3rd out"]);
  });

  it("names no durak until everyone else is out, and keeps the order through an undo", () => {
    const partial = outcome(["cai", "ana"]);
    expect(partial.players.some((p) => p.eliminationOrder !== undefined)).toBe(false);
    expect(describeDurakError(partial)).toMatch(/only the durak/);
    expect(durakOutOrder(partial.players)).toEqual(["cai", "ana"]);
    expect(describeDurakError(outcome(["cai", "ana", "dee"]))).toBeNull();
  });

  it("settles a two-player game with one player out", () => {
    const o: MatchOutcomeLastStanding = {
      kind: "last-standing",
      players: withDurakOutOrder(players.slice(0, 2), ["ben"]),
    };
    expect(deriveParticipantResult(o, "ben")).toBe("win");
    expect(durakNote(o.players[0] ?? players[0])).toBe("Durak");
  });
});

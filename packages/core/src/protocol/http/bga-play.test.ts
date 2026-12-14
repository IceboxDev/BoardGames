import { describe, expect, it } from "vitest";
import {
  BgaAcceptRequestSchema,
  BgaAccountStatusSchema,
  BgaLoginRequestSchema,
  BgaMoveRequestSchema,
  BgaPlayStateSchema,
  BgaQueueRequestSchema,
  BgaRematchRequestSchema,
  BgaResignRequestSchema,
} from "./bga-play";

describe("Play on BGA schemas", () => {
  it("parses a login and refuses an empty password", () => {
    expect(BgaLoginRequestSchema.parse({ username: " ann ", password: "x" }).username).toBe("ann");
    const bad = BgaLoginRequestSchema.safeParse({ username: "ann", password: "" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0].path).toEqual(["password"]);
  });

  it("defaults a queue request and refuses a board BGA doesn't have", () => {
    expect(BgaQueueRequestSchema.parse({})).toEqual({
      board: "7x6",
      boardFlexible: true,
      opening: "none",
      openingFlexible: true,
    });
    const bad = BgaQueueRequestSchema.safeParse({ board: "6x5" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0].path).toEqual(["board"]);
  });

  it("takes a disc or a colour choice, nothing else", () => {
    expect(BgaMoveRequestSchema.safeParse({ tableId: "1", column: 3 }).success).toBe(true);
    expect(BgaMoveRequestSchema.safeParse({ tableId: "1", switch: true }).success).toBe(true);
    expect(BgaMoveRequestSchema.safeParse({ tableId: "1", column: 12 }).success).toBe(false);
    expect(BgaMoveRequestSchema.safeParse({ tableId: "1" }).success).toBe(false);
  });

  it("parses the account and play states", () => {
    expect(
      BgaAccountStatusSchema.parse({
        available: true,
        linked: false,
        bgaUserId: null,
        bgaUsername: null,
        expired: false,
      }),
    ).toBeTruthy();
    const bad = BgaPlayStateSchema.safeParse({ state: "lost" });
    expect(bad.success).toBe(false);
    const accepting = BgaPlayStateSchema.parse({
      state: "accepting",
      estimatedSeconds: null,
      queuedAt: 1,
      tableId: "9",
      sessionId: null,
      error: null,
      match: {
        tableId: "9",
        opponent: { name: "Bo", rank: 1339 },
        board: "67",
        opening: "none",
        accepted: false,
        opponentAccepted: true,
        foundAt: 2,
      },
    });
    expect(accepting.match?.opponentAccepted).toBe(true);
    expect(BgaAcceptRequestSchema.safeParse({ tableId: "9" }).success).toBe(false);
    const offered = BgaPlayStateSchema.parse({
      state: "finished",
      estimatedSeconds: null,
      queuedAt: null,
      tableId: "9",
      sessionId: "s",
      error: null,
      rematch: { tableId: "10", by: "opponent", opponent: "Bo", opponentJoined: true },
    });
    expect(offered.rematch?.by).toBe("opponent");
  });

  it("takes the rematch actions and a resignation", () => {
    expect(BgaRematchRequestSchema.parse({ action: "propose", tableId: "9" }).action).toBe(
      "propose",
    );
    const bad = BgaRematchRequestSchema.safeParse({ action: "steal", tableId: "9" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0].path).toEqual(["action"]);
    expect(BgaResignRequestSchema.safeParse({}).success).toBe(false);
  });
});

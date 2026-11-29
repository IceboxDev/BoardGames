import { describe, expect, it } from "vitest";
import { ServerMessageSchema } from "./server-messages.ts";

describe("ServerMessageSchema", () => {
  it("accepts session-created", () => {
    expect(() =>
      ServerMessageSchema.parse({
        type: "session-created",
        sessionId: "s-1",
        playerIndex: 0,
        playerView: { hand: [] },
        legalActions: [],
        activePlayer: 0,
        phase: "active",
      }),
    ).not.toThrow();
  });

  it("accepts state-update with optional playerIndex", () => {
    expect(() =>
      ServerMessageSchema.parse({
        type: "state-update",
        sessionId: "s-1",
        playerView: {},
        legalActions: [],
        activePlayer: 0,
        playerIndex: 1,
        phase: "active",
      }),
    ).not.toThrow();
    expect(() =>
      ServerMessageSchema.parse({
        type: "state-update",
        sessionId: "s-1",
        playerView: {},
        legalActions: [],
        activePlayer: 0,
        phase: "active",
      }),
    ).not.toThrow();
  });

  it("accepts activePlayer -1 (no active player: briefing / round transition)", () => {
    // Regression: the server sends activePlayer -1 during briefing and round
    // transitions; rejecting it silently dropped every transition update on the
    // client, freezing the game on "AI thinking".
    expect(() =>
      ServerMessageSchema.parse({
        type: "state-update",
        sessionId: "s-1",
        playerView: {},
        legalActions: [],
        activePlayer: -1,
        phase: "active",
      }),
    ).not.toThrow();
    expect(() =>
      ServerMessageSchema.parse({
        type: "game-started",
        roomCode: "ABC",
        sessionId: "s-1",
        playerIndex: 0,
        activePlayer: -1,
        playerView: {},
        legalActions: [],
        phase: "active",
      }),
    ).not.toThrow();
  });

  it("accepts every documented type", () => {
    const sample = (type: string, extra: object) => ServerMessageSchema.parse({ type, ...extra });
    expect(() => sample("ai-thinking", { sessionId: "s-1" })).not.toThrow();
    expect(() =>
      sample("game-over", {
        sessionId: "s-1",
        result: {},
        outcome: { kind: "coop", won: true },
        playerView: {},
      }),
    ).not.toThrow();
    expect(() =>
      sample("game-over", { sessionId: "s-1", result: {}, outcome: null, playerView: {} }),
    ).not.toThrow();
    expect(() =>
      sample("game-over", { sessionId: "s-1", result: {}, outcome: { kind: "?" }, playerView: {} }),
    ).toThrow();
    expect(() => sample("error", { message: "boom" })).not.toThrow();
    expect(() =>
      sample("room-created", {
        roomCode: "ABC",
        roomState: { gameSlug: "set", hostName: "x", slots: [] },
      }),
    ).not.toThrow();
    expect(() =>
      sample("room-updated", {
        roomCode: "ABC",
        roomState: { gameSlug: "sky-team", hostName: "x", slots: [], seatOrder: [1, 0] },
      }),
    ).not.toThrow();
    expect(() =>
      sample("room-joined", {
        roomCode: "ABC",
        roomState: { gameSlug: "set", hostName: "x", slots: [] },
        yourSlot: 0,
      }),
    ).not.toThrow();
    expect(() =>
      sample("game-started", {
        roomCode: "ABC",
        sessionId: "s-1",
        playerIndex: 0,
        activePlayer: 0,
        playerView: {},
        legalActions: [],
        phase: "active",
      }),
    ).not.toThrow();
  });

  it("accepts session-resumed, live and finished", () => {
    const live = {
      type: "session-resumed",
      sessionId: "s-1",
      gameSlug: "connect-4",
      playerIndex: 0,
      seats: [{ kind: "human" }, { kind: "ai", strategy: "perfect" }],
      config: { board: "7x6" },
      playerView: {},
      legalActions: [{ kind: "drop", column: 3 }],
      activePlayer: 1,
      phase: "aiTurn",
      aiThinking: true,
      gameOver: null,
    };
    expect(() => ServerMessageSchema.parse(live)).not.toThrow();
    expect(() =>
      ServerMessageSchema.parse({
        ...live,
        legalActions: [],
        aiThinking: false,
        gameOver: { result: { winner: 0 }, outcome: null, replayId: 7 },
      }),
    ).not.toThrow();
  });

  it("rejects a session-resumed without its seats or game-over slot", () => {
    const bad = ServerMessageSchema.safeParse({
      type: "session-resumed",
      sessionId: "s-1",
      gameSlug: "connect-4",
      playerIndex: 0,
      seats: [],
      config: {},
      playerView: {},
      legalActions: [],
      activePlayer: 0,
      phase: "playing",
      aiThinking: false,
    });
    expect(bad.success).toBe(false);
    const paths = bad.error?.issues.map((i) => i.path.join(".")) ?? [];
    expect(paths).toContain("seats");
    expect(paths).toContain("gameOver");
  });

  it("accepts no-resumable-session and rejects it without a slug", () => {
    expect(() =>
      ServerMessageSchema.parse({ type: "no-resumable-session", gameSlug: "decrypto" }),
    ).not.toThrow();
    expect(ServerMessageSchema.safeParse({ type: "no-resumable-session" }).success).toBe(false);
  });

  it("rejects unknown discriminator", () => {
    expect(() => ServerMessageSchema.parse({ type: "nope", sessionId: "s-1" })).toThrow();
  });

  it("accepts a liveness pong", () => {
    expect(() => ServerMessageSchema.parse({ type: "pong" })).not.toThrow();
  });

  it("rejects missing required fields", () => {
    expect(() =>
      ServerMessageSchema.parse({ type: "session-created", sessionId: "s-1" }),
    ).toThrow();
  });
});

/**
 * A solo game outlives its socket: a reload, a locked phone or a wifi blip
 * parks it, the same member's next socket resumes it, and it is thrown away
 * only when the grace runs out, a new game of that slug replaces it, or the
 * player leaves it.
 */

import type { WSContext } from "hono/ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  handleWsClose,
  handleWsMessage,
  SOLO_RECONNECT_GRACE_MS,
  shutdownAllSessions,
  soloSessionStateForTests as stateOf,
  wsAuth,
} from "./manager.ts";

interface FakeSocket {
  ws: WSContext;
  sent: { type: string; [key: string]: unknown }[];
}

function socket(userId: string): FakeSocket {
  const sent: FakeSocket["sent"] = [];
  const ws = {
    readyState: 1,
    send: (data: string) => sent.push(JSON.parse(data)),
  } as unknown as WSContext;
  wsAuth.set(ws, userId);
  return { ws, sent };
}

function last(s: FakeSocket, type: string) {
  return [...s.sent].reverse().find((m) => m.type === type);
}

const SEATS = [{ kind: "human" as const }, { kind: "ai" as const, strategy: "heuristic-v1" }];

/** A started solo Durak game against one Rookie AI. */
async function soloGame(userId = "solo-user"): Promise<{ player: FakeSocket; sessionId: string }> {
  const player = socket(userId);
  handleWsMessage(player.ws, {
    type: "create-session",
    gameSlug: "durak",
    seats: SEATS,
    config: {},
  });
  await vi.advanceTimersByTimeAsync(0);
  const created = last(player, "session-created");
  expect(created).toBeDefined();
  return { player, sessionId: created?.sessionId as string };
}

/** The socket goes away the way the server sees it: auth forgotten, then closed. */
function close(s: FakeSocket): void {
  wsAuth.delete(s.ws);
  (s.ws as unknown as { readyState: number }).readyState = 3;
  handleWsClose(s.ws);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  shutdownAllSessions("test over");
  vi.useRealTimers();
});

describe("solo session resume", () => {
  it("parks a solo game when its socket closes and resumes it on the member's next socket", async () => {
    const { player, sessionId } = await soloGame();
    close(player);
    expect(stateOf(sessionId)).toBe("parked");

    vi.advanceTimersByTime(SOLO_RECONNECT_GRACE_MS - 1_000);
    const back = socket("solo-user");
    handleWsMessage(back.ws, { type: "resume-session", gameSlug: "durak" });
    const resumed = last(back, "session-resumed");
    expect(resumed).toMatchObject({
      sessionId,
      gameSlug: "durak",
      playerIndex: 0,
      seats: SEATS,
      config: {},
    });
    expect(resumed?.playerView).toBeDefined();
    expect(stateOf(sessionId)).toBe("bound");

    // Resuming disarmed the timer.
    vi.advanceTimersByTime(SOLO_RECONNECT_GRACE_MS * 2);
    expect(stateOf(sessionId)).toBe("bound");

    // The new socket owns the game: its moves are judged, not refused.
    handleWsMessage(back.ws, {
      type: "action",
      sessionId,
      action: { type: "PLAYER_ACTION", action: { kind: "not-a-move" } },
    });
    expect(last(back, "error")?.message).not.toBe("Not your session");
    handleWsMessage(back.ws, { type: "leave-session", sessionId });
    expect(stateOf(sessionId)).toBe("gone");
  });

  it("sends nothing to a parked game's closed socket while the game goes on", async () => {
    const { player, sessionId } = await soloGame();
    const before = player.sent.length;
    close(player);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(player.sent.length).toBe(before);
    expect(stateOf(sessionId)).toBe("parked");
  });

  it("ends the game once the grace runs out with nobody back", async () => {
    const { player, sessionId } = await soloGame();
    close(player);
    vi.advanceTimersByTime(SOLO_RECONNECT_GRACE_MS + 1_000);
    expect(stateOf(sessionId)).toBe("gone");

    const late = socket("solo-user");
    handleWsMessage(late.ws, { type: "resume-session", gameSlug: "durak" });
    expect(last(late, "no-resumable-session")).toEqual({
      type: "no-resumable-session",
      gameSlug: "durak",
    });
  });

  it("a new game of the same slug replaces the parked one", async () => {
    const first = await soloGame();
    close(first.player);
    const second = await soloGame();
    expect(second.sessionId).not.toBe(first.sessionId);
    expect(stateOf(first.sessionId)).toBe("gone");
    expect(stateOf(second.sessionId)).toBe("bound");
  });

  it("never hands a game to another member, nor resumes another slug", async () => {
    const { player, sessionId } = await soloGame();
    close(player);
    const stranger = socket("someone-else");
    handleWsMessage(stranger.ws, { type: "resume-session", gameSlug: "durak" });
    expect(last(stranger, "no-resumable-session")).toBeDefined();
    const sameUserOtherGame = socket("solo-user");
    handleWsMessage(sameUserOtherGame.ws, { type: "resume-session", gameSlug: "parks" });
    expect(last(sameUserOtherGame, "no-resumable-session")).toBeDefined();
    expect(stateOf(sessionId)).toBe("parked");
  });

  it("takes the game over from a socket the server never saw close, and tells it", async () => {
    const { player, sessionId } = await soloGame();
    const phone = socket("solo-user");
    handleWsMessage(phone.ws, { type: "resume-session", gameSlug: "durak" });
    expect(last(phone, "session-resumed")?.sessionId).toBe(sessionId);
    expect(last(player, "error")?.message).toMatch(/another window/);

    // The stale socket closing later leaves the resumed game alone.
    close(player);
    expect(stateOf(sessionId)).toBe("bound");
  });
});

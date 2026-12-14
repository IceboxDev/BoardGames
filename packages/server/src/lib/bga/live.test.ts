// Play on BGA against a fake BGA: sign in, queue, get matched, play, and the
// refusals (not your turn, a full column, a signed-out session).

import { randomBytes } from "node:crypto";
import { foldConnect4Events } from "@boardgames/core/games/connect-4/bga/adapter";
import type { BgaEvent } from "@boardgames/core/protocol";
import { type Client, createClient } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bgaAccounts } from "../../migrations/0078-bga-accounts.ts";

const db = vi.hoisted(() => ({ current: null as Client | null }));
vi.mock("../../db.ts", () => ({
  getDb: () => db.current,
  getDbConnectionConfig: () => ({ url: ":memory:", authToken: undefined }),
}));

const { BgaClient } = await import("./client.ts");
const { loadBgaAccount, saveBgaAccount } = await import("./accounts.ts");
const { BgaLiveSession, __resetBgaLive } = await import("./live.ts");
const { subscribeToBgaSession } = await import("../bga-sessions.ts");

const PREFS = {
  board: "7x6",
  boardFlexible: true,
  opening: "none",
  openingFlexible: true,
} as const;
const ME = "10000001";
const THEM = "10000002";
const TABLE = "900000001";
const REMATCH = "900000002";

/** A BGA page: request token, who's signed in, the socket. */
const page = (signedIn: boolean) =>
  `<script>var x={requestToken: 'tok123456789abc', y:1}; globalUserInfos={"id":"${signedIn ? ME : "-5"}","name":"${signedIn ? "Ann" : "Visitor"}","centrifuge_cred":"${"c".repeat(32)}"}; {"endpoints":[{"transport":"websocket","endpoint":"wss:\\/\\/ws-x3.boardgamearena.com\\/connection\\/websocket"}]}</script>`;

interface Call {
  path: string;
  params: URLSearchParams;
  cookie: string | null;
}

/** A fake boardgamearena.com: records each call, answers like BGA did. */
function fakeBga(options: { signedOut?: boolean; opponent?: "accepts" | "refuses" } = {}) {
  const calls: Call[] = [];
  let signedIn = false;
  // The found table waits in "setup" until we accept (the opponent already did).
  let accepted = false;
  let refused = false;
  // The rematch table: who opened it, who sits there, started, accepted.
  const rematch = {
    admin: ME,
    opponentSeated: false,
    meSeated: true,
    started: false,
    accepted: false,
  };
  const json = (data: unknown, init: ResponseInit = {}) =>
    new Response(JSON.stringify(data), {
      ...init,
      headers: { "content-type": "application/json", ...init.headers },
    });
  const fetch = async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const headers = new Headers(init.headers);
    const params = new URLSearchParams(init.method === "POST" ? String(init.body ?? "") : u.search);
    calls.push({ path: u.pathname, params, cookie: headers.get("cookie") });
    const cookieOk = headers.get("cookie")?.includes("PHPSESSID=good") && !options.signedOut;
    if (u.pathname === "/") return new Response(page(signedIn || !!cookieOk));
    if (u.pathname === "/account/auth/loginUserWithPassword.html") {
      if (params.get("password") !== "right") return json({ status: 0, error: "Wrong password" });
      signedIn = true;
      return json(
        { status: 1, data: { success: true } },
        { headers: { "set-cookie": "PHPSESSID=good; path=/" } },
      );
    }
    if (!cookieOk) return json({ status: 0, error: "You must be logged in" });
    if (u.pathname.endsWith("updateGamePreferencesNew.html"))
      return json({ status: 1, data: { prefs: [] } });
    if (u.pathname.endsWith("requestMatchmaking.html"))
      return json({ status: 1, data: { estimated_time: 134.2, launched: true } });
    if (u.pathname.endsWith("getGamePreferencesNew.html")) {
      return json({
        status: 1,
        data: {
          prefs: [
            { id: 100, type: "strict", value: 89 },
            { id: 101, type: "flex", value: 2 },
            { id: 200, type: "flex", value: 1 },
          ],
          time: 89.49,
        },
      });
    }
    const table = params.get("table") ?? params.get("id");
    if (u.pathname.endsWith("createnew.html")) {
      rematch.admin = ME;
      return json({ status: 1, data: { table: REMATCH } });
    }
    if (u.pathname.endsWith("joingame.html")) {
      // Joining their rematch: they (the creator) start it as soon as we sit down.
      rematch.meSeated = true;
      rematch.started = true;
      return json({ status: 1, data: "ok" });
    }
    if (u.pathname.endsWith("startgame.html")) {
      if (!rematch.opponentSeated) return json({ status: 0, error: "Not enough players" });
      rematch.started = true;
      return json({ status: 1, data: "ok" });
    }
    if (u.pathname.endsWith("acceptGameStart.html") && table === REMATCH) {
      rematch.accepted = true;
      return json({ status: 1, data: "ok" });
    }
    if (u.pathname.endsWith("tableinfos.html") && table === REMATCH) {
      const playing = rematch.started && rematch.accepted;
      return json({
        status: 1,
        data: {
          id: REMATCH,
          admin_id: rematch.admin,
          status: playing ? "play" : rematch.started ? "setup" : "open",
          gameserver: playing ? "4" : "0",
          options: { "100": { value: "67" }, "101": { value: "1" } },
          players: {
            [ME]: {
              id: ME,
              fullname: "Ann",
              table_order: "1",
              table_status: rematch.meSeated ? "play" : "expected",
              decision: rematch.accepted ? "1" : "0",
            },
            [THEM]: {
              id: THEM,
              fullname: "Bo",
              table_order: "2",
              table_status: rematch.opponentSeated || rematch.admin === THEM ? "play" : "expected",
              decision: rematch.started ? "1" : "0",
            },
          },
        },
      });
    }
    for (const done of ["concede.html", "refuseInvitation.html", "quitgame.html"]) {
      if (u.pathname.endsWith(done)) return json({ status: 1, data: "ok" });
    }
    if (u.pathname.endsWith("acceptGameStart.html")) {
      accepted = true;
      return json({ status: 1, data: "ok" });
    }
    if (u.pathname.endsWith("refuseGameStart.html")) {
      refused = true;
      return json({ status: 1, data: "ok" });
    }
    if (u.pathname.endsWith("tableinfos.html")) {
      const theyRefused = options.opponent === "refuses";
      const started = accepted && !theyRefused;
      return json({
        status: 1,
        data: {
          id: TABLE,
          status: started ? "play" : "setup",
          gameserver: started ? "4" : "0",
          ...(refused || (theyRefused && accepted) ? { reload_reason: "cancelGameStart" } : {}),
          options: { "100": { value: "67" }, "101": { value: "1" } },
          players: {
            [ME]: { id: ME, fullname: "Ann", table_order: "1", decision: accepted ? "1" : "0" },
            [THEM]: { id: THEM, fullname: "Bo", table_order: "2", rank: 1339, decision: "1" },
          },
        },
      });
    }
    if (u.pathname.endsWith("notificationHistory.html")) {
      return json({ status: 1, data: { valid: 1, data: [{ packet_id: "1", data: [] }] } });
    }
    if (u.pathname.endsWith("playDisc.html"))
      return json({ status: 1, data: { valid: 1, data: null } });
    return new Response("not found", { status: 404 });
  };
  return { calls, fetch, rematch };
}

/** A fake socket the test pushes frames into. */
function fakeSocket() {
  const sent: string[] = [];
  const socket = {
    readyState: 1,
    send: (data: string) => sent.push(data),
    close: () => {},
    onopen: null as (() => void) | null,
    onmessage: null as ((e: { data: unknown }) => void) | null,
    onclose: null as (() => void) | null,
    onerror: null as (() => void) | null,
  };
  const push = (channel: string, notifs: { type: string; args: Record<string, unknown> }[]) =>
    socket.onmessage?.({
      data: JSON.stringify({
        push: {
          channel,
          pub: {
            data: {
              channel,
              data: notifs.map((n, i) => ({ uid: `${channel}-${Math.random()}-${i}`, ...n })),
            },
          },
        },
      }),
    });
  return { socket, sent, push };
}

const flushAsync = () => new Promise((r) => setTimeout(r, 0));

describe("Play on BGA (live session)", () => {
  beforeEach(async () => {
    process.env.BGA_COOKIE_KEY = randomBytes(32).toString("base64");
    db.current = createClient({ url: ":memory:" });
    await db.current.execute(
      bgaAccounts.statements[0].replace(/REFERENCES "user"\(id\) ON DELETE CASCADE/, ""),
    );
  });

  afterEach(() => {
    __resetBgaLive();
    db.current?.close();
    delete process.env.BGA_COOKIE_KEY;
  });

  it("signs in without keeping the password", async () => {
    const bga = fakeBga();
    const client = new BgaClient("", bga.fetch);
    await expect(new BgaClient("", bga.fetch).login("ann", "wrong")).rejects.toThrow(
      /Wrong password/,
    );
    const info = await client.login("ann", "right");
    expect(info).toMatchObject({ userId: ME, username: "Ann", requestToken: "tok123456789abc" });
    await saveBgaAccount("u1", {
      bgaUserId: info.userId,
      bgaUsername: info.username,
      cookies: client.cookieHeader(),
    });
    const stored = await db.current?.execute("SELECT * FROM bga_accounts");
    expect(JSON.stringify(stored?.rows)).not.toMatch(/right|PHPSESSID/);
    expect((await loadBgaAccount("u1"))?.cookies).toBe("PHPSESSID=good");
  });

  it("queues, follows the matched table and plays only on its turn", async () => {
    await saveBgaAccount("u1", { bgaUserId: ME, bgaUsername: "Ann", cookies: "PHPSESSID=good" });
    const bga = fakeBga();
    const ws = fakeSocket();
    const relayed: BgaEvent[] = [];
    const live = new BgaLiveSession("u1", {
      fetch: bga.fetch,
      openSocket: () => ws.socket,
      pollMs: 1,
      relay: (_u, events) => {
        relayed.push(...events);
        return "session-1";
      },
    });

    const queued = await live.queue({
      board: "7x6",
      boardFlexible: true,
      opening: "pie",
      openingFlexible: false,
    });
    expect(queued).toMatchObject({ state: "queued", estimatedSeconds: 134 });
    const prefs = bga.calls.find((c) => c.path.endsWith("updateGamePreferencesNew.html"));
    expect(JSON.parse(prefs?.params.get("prefs") ?? "[]")).toEqual([
      { id: 100, type: "flex", value: 67 },
      { id: 101, type: "strict", value: 2 },
    ]);
    ws.socket.onopen?.();
    expect(JSON.parse(ws.sent[0]).connect.data).toMatchObject({ user_id: ME, username: "Ann" });

    ws.push(`/player/p${ME}`, [
      { type: "matchmakingGameStart", args: { table_id: Number(TABLE), gameserver: "0" } },
    ]);
    // A found table waits for our accept, with who and what it is.
    await vi.waitFor(() => expect(live.state.match).not.toBeNull());
    expect(live.state).toMatchObject({
      state: "accepting",
      tableId: TABLE,
      match: {
        opponent: { name: "Bo", rank: 1339 },
        board: "67",
        accepted: false,
        opponentAccepted: true,
      },
    });
    await expect(live.answerMatch("1", true)).rejects.toThrow(/isn't waiting/);
    await live.answerMatch(TABLE, true);
    const accept = bga.calls.find((c) => c.path === "/table/table/acceptGameStart.html");
    expect(accept?.params.get("table")).toBe(TABLE);
    await vi.waitFor(() => expect(live.state.state).toBe("playing"));
    expect(ws.sent.some((f) => f.includes(`/table/t${TABLE}`))).toBe(true);

    // Bo's turn first: Ann may not move.
    ws.push(`/table/t${TABLE}`, [
      { type: "gameStateChange", args: { id: 10, type: "activeplayer", active_player: THEM } },
    ]);
    await expect(live.move(TABLE, 3)).rejects.toThrow(/isn't your turn/);
    ws.push(`/table/t${TABLE}`, [
      { type: "playDisc", args: { player_id: THEM, x: "4", y: 6 } },
      { type: "gameStateChange", args: { id: 10, type: "activeplayer", active_player: ME } },
    ]);
    await live.move(TABLE, 3);
    const disc = bga.calls.find((c) => c.path === "/4/connectfour/connectfour/playDisc.html");
    expect(disc?.params.get("x")).toBe("4");
    expect(disc?.params.get("table")).toBe(TABLE);
    expect(disc?.params.get("lock")).toMatch(/^[0-9a-f-]{36}$/);

    live.flush();
    const view = foldConnect4Events(relayed);
    expect(view).toMatchObject({
      tableId: TABLE,
      players: [{ name: "Bo" }, { name: "Ann" }],
      firstPlayer: 0,
    });
    expect(view?.moves).toHaveLength(1);
    expect(live.state.sessionId).toBe("session-1");
  });

  it("relays the table into the member's bridge stream", async () => {
    await saveBgaAccount("u2", { bgaUserId: ME, bgaUsername: "Ann", cookies: "PHPSESSID=good" });
    const ws = fakeSocket();
    const live = new BgaLiveSession("u2", {
      fetch: fakeBga().fetch,
      openSocket: () => ws.socket,
      pollMs: 1,
    });
    await live.queue(PREFS);
    ws.socket.onopen?.();
    ws.push(`/player/p${ME}`, [{ type: "matchmakingGameStart", args: { table_id: TABLE } }]);
    await vi.waitFor(() => expect(live.state.state).toBe("accepting"));
    await live.answerMatch(TABLE, true);
    await vi.waitFor(() => expect(live.state.state).toBe("playing"));
    // More pushes than the bridge's per-minute ingest limit: the server's relay isn't held to it.
    for (let i = 0; i < 70; i++) {
      ws.push(`/table/t${TABLE}`, [
        {
          type: "gameStateChange",
          args: { id: 10, type: "activeplayer", active_player: i % 2 ? THEM : ME },
        },
      ]);
      live.flush();
    }
    ws.push(`/table/t${TABLE}`, [{ type: "playDisc", args: { player_id: ME, x: "3", y: 6 } }]);
    live.flush();
    const sessionId = live.state.sessionId;
    if (!sessionId) throw new Error("no bridge session");
    const seen: BgaEvent[] = [];
    subscribeToBgaSession(sessionId, (e) => seen.push(e), -1);
    expect(foldConnect4Events(seen)?.moves).toEqual([
      expect.objectContaining({ column: 2, colour: 0, player: 0 }),
    ]);
  });

  it("a search ended by a found game goes to the accept step, in BGA's real order", async () => {
    await saveBgaAccount("u6", { bgaUserId: ME, bgaUsername: "Ann", cookies: "PHPSESSID=good" });
    const ws = fakeSocket();
    const live = new BgaLiveSession("u6", {
      fetch: fakeBga().fetch,
      openSocket: () => ws.socket,
      pollMs: 1,
    });
    await live.queue(PREFS);
    ws.socket.onopen?.();
    // As captured 2026-12-13: the cancel (reason "start") comes first, then the start, twice.
    ws.push(`/player/p${ME}`, [
      {
        type: "matchmakingCanceled",
        args: { player_id: ME, game_ids: ["1186"], table_id: Number(TABLE), reason: "start" },
      },
    ]);
    ws.push(`/player/p${ME}`, [
      { type: "matchmakingGameStart", args: { table_id: Number(TABLE) } },
    ]);
    ws.push(`/player/p${ME}`, [
      { type: "matchmakingGameStart", args: { table_id: Number(TABLE) } },
    ]);
    await vi.waitFor(() => expect(live.state.match).not.toBeNull());
    expect(live.state).toMatchObject({ state: "accepting", tableId: TABLE });
    await live.answerMatch(TABLE, true);
    await vi.waitFor(() => expect(live.state.state).toBe("playing"));
  });

  it("a search cancelled for another reason goes back to idle", async () => {
    await saveBgaAccount("u7", { bgaUserId: ME, bgaUsername: "Ann", cookies: "PHPSESSID=good" });
    const ws = fakeSocket();
    const live = new BgaLiveSession("u7", { fetch: fakeBga().fetch, openSocket: () => ws.socket });
    await live.queue(PREFS);
    ws.socket.onopen?.();
    ws.push(`/player/p${ME}`, [
      { type: "matchmakingCanceled", args: { player_id: ME, reason: "user" } },
    ]);
    expect(live.state.state).toBe("idle");
  });

  /** Queues, gets matched and accepts: a live session at TABLE, playing. */
  async function playing(userId: string, bga = fakeBga()) {
    await saveBgaAccount(userId, { bgaUserId: ME, bgaUsername: "Ann", cookies: "PHPSESSID=good" });
    const ws = fakeSocket();
    const live = new BgaLiveSession(userId, {
      fetch: bga.fetch,
      openSocket: () => ws.socket,
      pollMs: 1,
      relay: () => "session-1",
    });
    await live.queue(PREFS);
    ws.socket.onopen?.();
    ws.push(`/player/p${ME}`, [{ type: "matchmakingGameStart", args: { table_id: TABLE } }]);
    await vi.waitFor(() => expect(live.state.state).toBe("accepting"));
    await live.answerMatch(TABLE, true);
    await vi.waitFor(() => expect(live.state.state).toBe("playing"));
    ws.push(`/table/t${TABLE}`, [
      { type: "gameStateChange", args: { id: 10, type: "activeplayer", active_player: ME } },
    ]);
    return { live, ws, bga };
  }

  /** The game at TABLE ends (Ann wins). */
  function finish(ws: ReturnType<typeof fakeSocket>) {
    ws.push(`/table/t${TABLE}`, [
      { type: "won", args: { player_id: ME } },
      { type: "gameStateChange", args: { id: 99, name: "gameEnd" } },
    ]);
  }

  it("resigns the game in progress", async () => {
    const { live, bga, ws } = await playing("r1");
    await expect(live.resign("123")).rejects.toThrow(/Not at that table/);
    await live.resign(TABLE);
    const concede = bga.calls.find((c) => c.path === "/table/table/concede.html");
    expect(concede?.params.get("table")).toBe(TABLE);
    finish(ws);
    await expect(live.resign(TABLE)).rejects.toThrow(/over/);
  });

  it("proposes a rematch: waits for the opponent, starts it, accepts it, plays", async () => {
    const { live, bga, ws } = await playing("r2");
    await expect(live.proposeRematch(TABLE)).rejects.toThrow(/no finished game/);
    finish(ws);
    expect(live.state.state).toBe("finished");
    const proposed = await live.proposeRematch(TABLE);
    expect(proposed).toMatchObject({
      state: "rematch",
      tableId: TABLE,
      rematch: { tableId: REMATCH, by: "you", opponent: "Bo", opponentJoined: false },
    });
    const created = bga.calls.find((c) => c.path === "/table/table/createnew.html");
    expect(created?.params.get("rematch")).toBe(TABLE);
    bga.rematch.opponentSeated = true;
    await vi.waitFor(() => expect(live.state.state).toBe("playing"));
    expect(live.state.tableId).toBe(REMATCH);
    expect(bga.calls.some((c) => c.path === "/table/table/startgame.html")).toBe(true);
    const accept = bga.calls.find(
      (c) => c.path === "/table/table/acceptGameStart.html" && c.params.get("table") === REMATCH,
    );
    expect(accept).toBeDefined();
    expect(ws.sent.some((f) => f.includes(`/table/t${REMATCH}`))).toBe(true);
  });

  it("answers the opponent's rematch offer: decline, or accept and play", async () => {
    const { live, bga, ws } = await playing("r3");
    finish(ws);
    const offer = {
      type: "proposeRematch",
      args: { table_id: Number(REMATCH), suggestion_text: { args: { player_name: "Bo" } } },
    };
    ws.push(`/player/p${ME}`, [offer]);
    expect(live.state.rematch).toEqual({
      tableId: REMATCH,
      by: "opponent",
      opponent: "Bo",
      opponentJoined: true,
    });
    await live.answerRematch(REMATCH, false);
    expect(bga.calls.some((c) => c.path === "/table/table/refuseInvitation.html")).toBe(true);
    expect(live.state.rematch).toBeNull();

    ws.push(`/player/p${ME}`, [offer]);
    bga.rematch.admin = THEM;
    bga.rematch.meSeated = false;
    await live.answerRematch(REMATCH, true);
    expect(bga.calls.some((c) => c.path === "/table/table/joingame.html")).toBe(true);
    await vi.waitFor(() => expect(live.state.state).toBe("playing"));
    expect(live.state.tableId).toBe(REMATCH);
  });

  it("reads and saves the Flexible / Locked preferences", async () => {
    await saveBgaAccount("u4", { bgaUserId: ME, bgaUsername: "Ann", cookies: "PHPSESSID=good" });
    const bga = fakeBga();
    const live = new BgaLiveSession("u4", {
      fetch: bga.fetch,
      openSocket: () => fakeSocket().socket,
    });
    expect(await live.preferences()).toEqual({
      preferences: { board: "9x8", boardFlexible: false, opening: "pie", openingFlexible: true },
      estimatedSeconds: 89,
    });
  });

  it("refusing a found table, or the opponent refusing, goes back to idle", async () => {
    await saveBgaAccount("u5", { bgaUserId: ME, bgaUsername: "Ann", cookies: "PHPSESSID=good" });
    const ws = fakeSocket();
    const bga = fakeBga();
    const live = new BgaLiveSession("u5", {
      fetch: bga.fetch,
      openSocket: () => ws.socket,
      pollMs: 1,
    });
    await live.queue(PREFS);
    ws.socket.onopen?.();
    ws.push(`/player/p${ME}`, [{ type: "matchmakingGameStart", args: { table_id: TABLE } }]);
    await vi.waitFor(() => expect(live.state.state).toBe("accepting"));
    expect((await live.answerMatch(TABLE, false)).state).toBe("idle");
    expect(bga.calls.some((c) => c.path === "/table/table/refuseGameStart.html")).toBe(true);

    const ws2 = fakeSocket();
    const other = new BgaLiveSession("u5", {
      fetch: fakeBga({ opponent: "refuses" }).fetch,
      openSocket: () => ws2.socket,
      pollMs: 1,
    });
    await other.queue(PREFS);
    ws2.socket.onopen?.();
    ws2.push(`/player/p${ME}`, [{ type: "matchmakingGameStart", args: { table_id: TABLE } }]);
    await vi.waitFor(() => expect(other.state.state).toBe("accepting"));
    await other.answerMatch(TABLE, true);
    await vi.waitFor(() => expect(other.state.state).toBe("idle"));
    expect(other.state.error).toMatch(/called off/);
  });

  it("marks the sign-in expired when BGA has dropped the session", async () => {
    await saveBgaAccount("u1", { bgaUserId: ME, bgaUsername: "Ann", cookies: "PHPSESSID=good" });
    const live = new BgaLiveSession("u1", {
      fetch: fakeBga({ signedOut: true }).fetch,
      openSocket: () => fakeSocket().socket,
    });
    await expect(live.queue(PREFS)).rejects.toThrow(/signed you out/);
    expect(live.state.state).toBe("error");
    expect((await loadBgaAccount("u1"))?.expired).toBe(true);
    await flushAsync();
  });
});

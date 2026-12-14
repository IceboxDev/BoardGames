// A plain-HTTP Board Game Arena client: what BGA's own page does for a
// signed-in member, without a browser (captured 2026-12-13; see
// tools/bga-userscript/README.md). It holds one member's BGA cookies; the
// caller stores them (encrypted) and hands them back.
//
// - Every page carries the request token (`requestToken: '…'`, sent back as
//   X-Request-Token) and `globalUserInfos={…}` (the member's id, name and the
//   realtime socket's `centrifuge_cred`), plus the socket endpoints.
// - Ajax calls answer `{status: 1, data}` or `{status: 0, error}`.
// - Signing in posts the password once; it is never kept here.

import { randomUUID } from "node:crypto";

export const BGA_ORIGIN = "https://boardgamearena.com";
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0 Safari/537.36";

export class BgaError extends Error {
  constructor(
    message: string,
    /** BGA no longer knows this session: the member must sign in again. */
    readonly expired = false,
  ) {
    super(message);
  }
}

export interface BgaPageInfo {
  requestToken: string;
  userId: string;
  username: string;
  /** The realtime socket's credential (`globalUserInfos.centrifuge_cred`). */
  socketCredentials: string;
  socketUrl: string;
}

/** One matchmaking preference as BGA stores it. */
export interface BgaPref {
  id: number;
  type: "flex" | "strict";
  value: number;
}

export interface BgaPrefsAnswer {
  prefs: BgaPref[];
  /** Expected wait, seconds. */
  time: number | null;
}

function readPrefsAnswer(data: unknown): BgaPrefsAnswer {
  const d = (data ?? {}) as { prefs?: unknown; time?: unknown };
  const prefs = Array.isArray(d.prefs)
    ? d.prefs.flatMap((p) => {
        const r = p as { id?: unknown; type?: unknown; value?: unknown };
        const id = Number(r.id);
        const value = Number(r.value);
        // "complex" (a priority per value) isn't one value: left out.
        if (!Number.isFinite(id) || !Number.isFinite(value)) return [];
        if (r.type !== "flex" && r.type !== "strict") return [];
        return [{ id, type: r.type, value } as BgaPref];
      })
    : [];
  const time = Number(d.time);
  return { prefs, time: Number.isFinite(time) ? time : null };
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** The JSON object literal that starts at `start` (`{` … matching `}`), parsed. */
function objectAt(html: string, start: number): unknown {
  let depth = 0;
  let inString = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return JSON.parse(html.slice(start, i + 1));
  }
  throw new Error("unterminated object");
}

/** What a BGA page says about who is signed in (throws when it can't be read). */
export function readPageInfo(html: string): BgaPageInfo & { signedIn: boolean } {
  const token = /requestToken:\s*'([^']+)'/.exec(html)?.[1];
  const at = html.indexOf("globalUserInfos=");
  if (!token || at < 0) throw new BgaError("BGA's page changed: no request token or user info");
  const info = objectAt(html, html.indexOf("{", at)) as Record<string, unknown>;
  const id = String(info.id ?? "");
  const socket = /"endpoint":"(wss:\\\/\\\/ws-x\d+\.boardgamearena\.com[^"]*)"/.exec(html)?.[1];
  return {
    requestToken: token,
    userId: id,
    username: String(info.name ?? ""),
    socketCredentials: String(info.centrifuge_cred ?? ""),
    socketUrl: (socket ?? "wss://ws-x1.boardgamearena.com/connection/websocket").replace(
      /\\\//g,
      "/",
    ),
    signedIn: /^\d+$/.test(id) && info.name !== "Visitor",
  };
}

export class BgaClient {
  private readonly cookies = new Map<string, string>();
  private token: string | null = null;

  constructor(
    cookieHeader = "",
    private readonly fetchImpl: FetchLike = fetch,
    private readonly origin = BGA_ORIGIN,
  ) {
    for (const part of cookieHeader.split(";")) {
      const eq = part.indexOf("=");
      if (eq > 0) this.cookies.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
    }
  }

  /** The cookies to keep (encrypted) for the next time. */
  cookieHeader(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  private remember(res: Response): void {
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const [pair, ...attrs] = line.split(";");
      const eq = pair.indexOf("=");
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = attrs.some((a) => /max-age=0|expires=thu, 01 jan 1970/i.test(a.trim()));
      if (!value || value === "deleted" || expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("user-agent", UA);
    if (this.cookies.size) headers.set("cookie", this.cookieHeader());
    const res = await this.fetchImpl(new URL(path, this.origin).toString(), { ...init, headers });
    this.remember(res);
    return res;
  }

  /** Reads the home page: the request token, who's signed in, the socket's address. */
  async pageInfo(): Promise<BgaPageInfo & { signedIn: boolean }> {
    const res = await this.request("/");
    if (!res.ok) throw new BgaError(`BGA answered ${res.status}`);
    const info = readPageInfo(await res.text());
    this.token = info.requestToken;
    return info;
  }

  /** Signs in. The password is used for this one request and never kept. */
  async login(username: string, password: string): Promise<BgaPageInfo> {
    const before = await this.pageInfo();
    const res = await this.request("/account/auth/loginUserWithPassword.html", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-request-token": before.requestToken,
        "x-requested-with": "XMLHttpRequest",
      },
      body: new URLSearchParams({
        username,
        password,
        remember_me: "true",
        request_token: before.requestToken,
      }).toString(),
    });
    const body = (await res.json().catch(() => null)) as {
      status?: number | string;
      data?: { success?: boolean };
      error?: string;
    } | null;
    if (!body || Number(body.status) !== 1 || body.data?.success !== true) {
      throw new BgaError(body?.error || "BGA didn't accept that username and password");
    }
    const after = await this.pageInfo();
    if (!after.signedIn) throw new BgaError("BGA signed in but the session didn't stick");
    return after;
  }

  /** One of BGA's ajax calls; `{status: 0}` becomes a BgaError. */
  async ajax(
    path: string,
    params: Record<string, string | number> = {},
    method: "GET" | "POST" = "GET",
  ): Promise<unknown> {
    if (!this.token) await this.pageInfo();
    const query = new URLSearchParams(
      Object.entries(params).map(([k, v]) => [k, String(v)] as [string, string]),
    );
    const headers = {
      "x-request-token": this.token ?? "",
      "x-requested-with": "XMLHttpRequest",
      ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    };
    const res =
      method === "GET"
        ? await this.request(`${path}?${query}`, { headers })
        : await this.request(path, { method, headers, body: query.toString() });
    const text = await res.text();
    let body: { status?: number | string; data?: unknown; error?: string };
    try {
      body = JSON.parse(text);
    } catch {
      // A page instead of JSON: usually the sign-in page.
      throw new BgaError(`BGA answered ${res.status} with a page`, /login|connexion/i.test(text));
    }
    if (Number(body.status) !== 1) {
      const message = body.error || "BGA refused the request";
      throw new BgaError(message, /logged|connect|session|login/i.test(message));
    }
    return body.data;
  }

  // ── Lobby ────────────────────────────────────────────────────────────────

  /** The member's real-time matchmaking preferences and BGA's wait estimate. */
  async getPreferences(gameId: number): Promise<BgaPrefsAnswer> {
    return readPrefsAnswer(
      await this.ajax("/lobby/lobby/getGamePreferencesNew.html", {
        game: gameId,
        gamemode: "realtime",
        withtime: "true",
        rankingmode: "simple",
      }),
    );
  }

  /**
   * Sets real-time matchmaking preferences, as BGA's lobby does: each option a
   * value and Flexible (`flex`: may join a table with another value) or
   * Locked (`strict`: only an exact match). Answers the saved set and BGA's
   * new wait estimate.
   */
  async setPreferences(gameId: number, prefs: readonly BgaPref[]): Promise<BgaPrefsAnswer> {
    return readPrefsAnswer(
      await this.ajax(
        "/lobby/lobby/updateGamePreferencesNew.html",
        {
          game: gameId,
          gamemode: "realtime",
          returnprefs: "true",
          withtime: "true",
          rankingmode: "simple",
          prefs: JSON.stringify(prefs),
        },
        "POST",
      ),
    );
  }

  requestMatchmaking(gameId: number): Promise<unknown> {
    return this.ajax(
      "/lobby/lobby/requestMatchmaking.html",
      { game: gameId, gamemode: "realtime", ranking: "simple", source: "kintsugi" },
      "POST",
    );
  }

  cancelMatchmaking(gameId: number): Promise<unknown> {
    return this.ajax(
      "/lobby/lobby/cancelMatchmaking.html",
      { game: gameId, gamemode: "realtime" },
      "POST",
    );
  }

  /** Says yes to a matched table's start (BGA's "Accept" button). */
  acceptGameStart(tableId: string): Promise<unknown> {
    return this.ajax("/table/table/acceptGameStart.html", { table: tableId });
  }

  /** Says no to a matched table's start (BGA's "Refuse" button). */
  refuseGameStart(tableId: string): Promise<unknown> {
    return this.ajax("/table/table/refuseGameStart.html", { table: tableId });
  }

  /** Concedes a game in progress (BGA's in-game menu, "Concede the game"). */
  concede(tableId: string): Promise<unknown> {
    return this.ajax("/table/table/concede.html", { src: "menu", table: tableId });
  }

  /**
   * Proposes a rematch of a finished table (the game-over "Propose a rematch"):
   * BGA opens a new table with the same players invited and answers its id.
   */
  async proposeRematch(gameId: number, finishedTableId: string): Promise<string> {
    const data = (await this.ajax("/table/table/createnew.html", {
      game: gameId,
      rematch: finishedTableId,
    })) as { table?: unknown } | null;
    const table = data?.table != null ? String(data.table) : "";
    if (!/^\d+$/.test(table)) throw new BgaError("BGA didn't open a rematch table");
    return table;
  }

  /** Sits down at a table one was invited to (a rematch's "Accept"). */
  joinGame(tableId: string): Promise<unknown> {
    return this.ajax("/table/table/joingame.html", { table: tableId });
  }

  /** Declines an invitation (a rematch's "Refuse invitation"). */
  refuseInvitation(tableId: string): Promise<unknown> {
    return this.ajax("/table/table/refuseInvitation.html", { table: tableId });
  }

  /** Starts a real-time table its creator holds, once everyone sits there. */
  startGame(tableId: string): Promise<unknown> {
    return this.ajax("/table/table/startgame.html", { table: tableId });
  }

  /** Leaves a table that hasn't started. */
  quitGame(tableId: string): Promise<unknown> {
    return this.ajax("/table/table/quitgame.html", { table: tableId });
  }

  tableInfos(tableId: string): Promise<unknown> {
    return this.ajax("/table/table/tableinfos.html", { id: tableId });
  }

  // ── A table ──────────────────────────────────────────────────────────────

  /** Every notification packet since `from` (BGA keeps the whole game). */
  notificationHistory(server: number, game: string, tableId: string, from = 1): Promise<unknown> {
    return this.ajax(`/${server}/${game}/${game}/notificationHistory.html`, {
      table: tableId,
      from,
      privateinc: 1,
      history: 1,
    });
  }

  /** A game action (`playDisc`, `swapPieces`…), with a fresh lock as BGA's client sends. */
  action(
    server: number,
    game: string,
    tableId: string,
    name: string,
    args: Record<string, string | number> = {},
  ): Promise<unknown> {
    return this.ajax(`/${server}/${game}/${game}/${name}.html`, {
      lock: randomUUID(),
      ...args,
      table: tableId,
    });
  }
}

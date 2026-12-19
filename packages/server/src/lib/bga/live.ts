// Play on BGA: one live session per member. It queues them for a real-time
// Connect Four game, follows the table they're matched to over BGA's socket,
// relays everything into their BGA bridge stream (the same one the userscript
// feeds, so the web's live board, the adapter and the Match History record
// work unchanged) and sends their moves.
//
// Lives in process memory: a deploy drops it (the table goes on at BGA; the
// member opens the screen again and `resume` rebuilds it from BGA's history).

import {
  connectFrame,
  isPing,
  PONG,
  parseFrames,
  pushOf,
  subscribeFrame,
} from "@boardgames/core/bga/centrifugo";
import type { RawNotif } from "@boardgames/core/bga/envelope";
import { bgaListing } from "@boardgames/core/bga/games";
import {
  applyConnect4Event,
  type BgaConnect4Fold,
  initConnect4Fold,
} from "@boardgames/core/games/connect-4/bga/adapter";
import {
  BGA_BOARD_IDS,
  BGA_BOARD_OPTION,
  BGA_BOARDS,
  BGA_CONNECT4_GAME_ID,
  BGA_OPENING_OPTION,
  BGA_OPENINGS,
  openingOfBgaValue,
} from "@boardgames/core/games/connect-4/bga/options";
import {
  activePlayerOf,
  type BgaTableInfo,
  openerOf,
  readTableInfo,
  tableCheckpoint,
} from "@boardgames/core/games/connect-4/bga/table";
import type {
  BgaEvent,
  BgaPlayState,
  BgaPreferences,
  BgaPreferencesResponse,
  BgaQueueRequest,
} from "@boardgames/core/protocol";
import { recordConnect4BgaEvents } from "../../games/connect4-bga-records.ts";
import { createOrReuseBgaSession, getBgaSessionLastSeq, ingestBgaEvents } from "../bga-sessions.ts";
import { loadBgaAccount, markBgaAccountExpired, touchBgaAccount } from "./accounts.ts";
import {
  BgaClient,
  BgaError,
  type BgaPageInfo,
  type BgaPref,
  type BgaPrefsAnswer,
  type FetchLike,
} from "./client.ts";

/** Our two options as BGA preferences (Flexible = "flex", Locked = "strict"). */
export function bgaPrefsOf(prefs: BgaPreferences): BgaPref[] {
  return [
    {
      id: BGA_BOARD_OPTION,
      type: prefs.boardFlexible ? "flex" : "strict",
      value: BGA_BOARDS[prefs.board],
    },
    {
      id: BGA_OPENING_OPTION,
      type: prefs.openingFlexible ? "flex" : "strict",
      value: BGA_OPENINGS[prefs.opening],
    },
  ];
}

/** BGA's saved preferences read back into ours (defaults where it has none). */
export function preferencesOf(answer: BgaPrefsAnswer): BgaPreferencesResponse {
  const board = answer.prefs.find((p) => p.id === BGA_BOARD_OPTION);
  const opening = answer.prefs.find((p) => p.id === BGA_OPENING_OPTION);
  const boardId = BGA_BOARD_IDS.find((id) => BGA_BOARDS[id] === board?.value);
  return {
    preferences: {
      board: boardId ?? "7x6",
      boardFlexible: board ? board.type === "flex" : true,
      opening: (opening && openingOfBgaValue(opening.value)) || "none",
      openingFlexible: opening ? opening.type === "flex" : true,
    },
    estimatedSeconds: answer.time === null ? null : Math.round(answer.time),
  };
}

// BGA's key for Connect 4 (`connectfour`), from the one BGA listing.
const GAME = (() => {
  const listing = bgaListing("connect-4");
  if (!listing) throw new Error("Connect 4 is missing from BGA_GAMES");
  return listing.id;
})();
const START_POLL_MS = 1000;
/** How long a found table may wait for both accepts plus BGA's start. */
const START_TIMEOUT_MS = 3 * 60_000;
/** Table statuses: started, or called off. */
const STARTED = new Set(["play", "finished", "archive"]);
const CALLED_OFF = new Set(["cancelled", "canceled", "abandonned", "abandoned"]);
/** How often a rematch table's creator retries starting it while waiting for the opponent. */
const START_RETRY_MS = 3000;
/** An invited opponent who hasn't sat down by now has let the rematch go. */
const REMATCH_JOIN_MS = 2 * 60_000;
const RELAY_FLUSH_MS = 250;
const IDLE_CLOSE_MS = 10 * 60_000;

/** Seams for tests: a fake BGA. */
export interface BgaLiveDeps {
  fetch?: FetchLike;
  openSocket?: (url: string) => SocketLike;
  /** How often a found table is re-read while it waits for the accepts (ms). */
  pollMs?: number;
  /** Replaces the relay into the bridge stream. */
  relay?: (userId: string, events: BgaEvent[]) => string | null;
}

export interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
}

/** Feeds events into the member's Connect 4 bridge session; returns its id. */
function relayToBridge(userId: string, events: BgaEvent[]): string | null {
  const { ingestToken, session } = createOrReuseBgaSession(userId, "connect-4");
  const result = ingestBgaEvents(ingestToken, events, { trusted: true });
  if (!result.ok) return session.id;
  if (result.added.length > 0) void recordConnect4BgaEvents(result.sessionId, userId, result.added);
  return session.id;
}

const idle = (): BgaPlayState => ({
  state: "idle",
  estimatedSeconds: null,
  queuedAt: null,
  tableId: null,
  sessionId: null,
  match: null,
  rematch: null,
  error: null,
});

export class BgaLiveSession {
  state: BgaPlayState = idle();
  private client: BgaClient | null = null;
  private info: BgaPageInfo | null = null;
  private socket: SocketLike | null = null;
  private frameId = 0;
  private table: BgaTableInfo | null = null;
  private fold: BgaConnect4Fold = initConnect4Fold();
  /** Table notifications held until the opener (Red) is known. */
  private pending: { notifs: RawNotif[]; packet: Record<string, unknown>; ts: number }[] = [];
  private checkpointSent = false;
  private active: string | null = null;
  private seq = 0;
  private outbox: BgaEvent[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly userId: string,
    private readonly deps: BgaLiveDeps = {},
  ) {}

  /** The member's seat at the current table (0/1), once the game is folded. */
  private mySeat(): number | null {
    const id = this.info?.userId;
    return id ? (this.fold.seats.get(id) ?? null) : null;
  }

  private async connectClient(): Promise<BgaClient> {
    if (this.client && this.info) return this.client;
    const account = await loadBgaAccount(this.userId);
    if (!account || account.expired || !account.cookies) {
      throw new BgaError("Sign in to BGA first", true);
    }
    const client = new BgaClient(account.cookies, this.deps.fetch);
    const info = await client.pageInfo();
    if (!info.signedIn) throw new BgaError("BGA signed you out", true);
    this.client = client;
    this.info = info;
    await touchBgaAccount(this.userId, client.cookieHeader());
    return client;
  }

  private openSocket(): void {
    if (this.socket || !this.info) return;
    const info = this.info;
    const socket = this.deps.openSocket
      ? this.deps.openSocket(info.socketUrl)
      : (new WebSocket(info.socketUrl) as unknown as SocketLike);
    this.socket = socket;
    socket.onopen = () => {
      socket.send(
        connectFrame(++this.frameId, {
          userId: info.userId,
          username: info.username,
          credentials: info.socketCredentials,
        }),
      );
      socket.send(subscribeFrame(++this.frameId, `/player/p${info.userId}`));
      if (this.table) socket.send(subscribeFrame(++this.frameId, `/table/t${this.table.tableId}`));
    };
    socket.onmessage = (event) => this.onMessage(String(event.data));
    socket.onclose = () => {
      if (this.socket === socket) this.socket = null;
      // A live game keeps its socket: reconnect (history fills any gap).
      if (
        this.state.state === "playing" ||
        this.state.state === "starting" ||
        this.state.state === "accepting" ||
        this.state.state === "queued"
      ) {
        setTimeout(() => {
          this.openSocket();
          if (this.table) void this.catchUp();
        }, 2000).unref?.();
      }
    };
    socket.onerror = () => {};
  }

  private onMessage(message: string): void {
    for (const frame of parseFrames(message)) {
      if (isPing(frame)) {
        this.socket?.send(PONG);
        continue;
      }
      const push = pushOf(frame);
      if (!push) continue;
      if (push.channel.startsWith("/player/")) this.onPlayerNotifs(push.notifs);
      else if (this.table && push.channel === `/table/t${this.table.tableId}`) {
        this.onTableNotifs(push.notifs, push.packet);
      }
    }
  }

  private onPlayerNotifs(notifs: RawNotif[]): void {
    for (const n of notifs) {
      if (n.type === "matchmakingGameStart" && this.state.state === "queued") {
        // BGA pushes it twice; startTable leaves "queued" at once, so the second is ignored.
        const tableId = String(n.args.table_id ?? "");
        if (tableId) void this.startTable(tableId);
      } else if (n.type === "matchmakingStatusUpdate" && this.state.state === "queued") {
        const estimate = Number(n.args.estimated_time);
        if (Number.isFinite(estimate))
          this.state = { ...this.state, estimatedSeconds: Math.round(estimate) };
      } else if (n.type === "proposeRematch" && this.state.state === "finished") {
        // The opponent opened a rematch table and invited us (args.table_id).
        const tableId = n.args.table_id != null ? String(n.args.table_id) : "";
        const text = n.args.suggestion_text as { args?: { player_name?: unknown } } | undefined;
        const name = typeof text?.args?.player_name === "string" ? text.args.player_name : null;
        if (tableId) {
          this.state = {
            ...this.state,
            rematch: { tableId, by: "opponent", opponent: name, opponentJoined: true },
          };
        }
      } else if (n.type === "matchmakingCanceled" && this.state.state === "queued") {
        // BGA ends the search with reason "start" (and the table) just BEFORE its
        // matchmakingGameStart: that's a game found, not the queue left.
        const tableId = n.args.table_id != null ? String(n.args.table_id) : "";
        if (n.args.reason === "start" && tableId) void this.startTable(tableId);
        else this.state = idle();
      }
    }
  }

  // ── Queue ──────────────────────────────────────────────────────────────────

  /** The member's saved BGA preferences for Connect Four, and BGA's wait estimate. */
  async preferences(): Promise<BgaPreferencesResponse> {
    return this.guard(async () => {
      const client = await this.connectClient();
      return preferencesOf(await client.getPreferences(BGA_CONNECT4_GAME_ID));
    });
  }

  /** Saves preferences at BGA (as its lobby does on every change); answers the new estimate. */
  async savePreferences(prefs: BgaPreferences): Promise<BgaPreferencesResponse> {
    return this.guard(async () => {
      const client = await this.connectClient();
      return preferencesOf(await client.setPreferences(BGA_CONNECT4_GAME_ID, bgaPrefsOf(prefs)));
    });
  }

  async queue(request: BgaQueueRequest): Promise<BgaPlayState> {
    if (
      this.state.state === "queued" ||
      this.state.state === "accepting" ||
      this.state.state === "starting" ||
      this.state.state === "playing"
    ) {
      return this.state;
    }
    return this.guard(async () => {
      const client = await this.connectClient();
      this.openSocket();
      this.resetTable();
      await client.setPreferences(BGA_CONNECT4_GAME_ID, bgaPrefsOf(request));
      const answer = (await client.requestMatchmaking(BGA_CONNECT4_GAME_ID)) as {
        estimated_time?: number;
      } | null;
      this.state = {
        ...idle(),
        state: "queued",
        queuedAt: Date.now(),
        estimatedSeconds: answer?.estimated_time ? Math.round(answer.estimated_time) : null,
      };
      this.keepAlive();
      return this.state;
    });
  }

  async cancel(): Promise<BgaPlayState> {
    if (this.state.state !== "queued") return this.state;
    return this.guard(async () => {
      await (await this.connectClient()).cancelMatchmaking(BGA_CONNECT4_GAME_ID);
      this.state = idle();
      this.keepAlive();
      return this.state;
    });
  }

  // ── The table ──────────────────────────────────────────────────────────────

  private resetTable(): void {
    this.table = null;
    this.fold = initConnect4Fold();
    this.pending = [];
    this.checkpointSent = false;
    this.active = null;
  }

  /**
   * Follows a table until its game starts, then the game.
   *
   * - "matchmade": BGA found it; it waits in "setup" until both players accept
   *   (`acceptGameStart`) and the member answers on our accept screen.
   * - "rematch": an invite table after a game. The creator starts it once both
   *   sit there (`startgame`), and the start is accepted for the member, who
   *   already said yes by proposing or accepting the rematch.
   *
   * A refusal or a missed accept calls it off.
   */
  async startTable(tableId: string, mode: "matchmade" | "rematch" = "matchmade"): Promise<void> {
    const previous = this.state;
    if (mode === "matchmade") {
      this.resetTable();
      this.state = {
        ...idle(),
        queuedAt: previous.queuedAt,
        sessionId: previous.sessionId,
        state: "accepting",
        tableId,
      };
    }
    const foundAt = Date.now();
    const still = () =>
      mode === "matchmade"
        ? this.state.tableId === tableId && this.state.state !== "idle"
        : this.state.rematch?.tableId === tableId || this.state.tableId === tableId;
    let lastStart = 0;
    let acceptSent = false;
    try {
      await this.guard(async () => {
        const client = await this.connectClient();
        const deadline = Date.now() + START_TIMEOUT_MS;
        let table: BgaTableInfo | null = null;
        while (Date.now() < deadline) {
          // Refused or called off here (or the screen moved on): stop following this table.
          if (!still()) return;
          try {
            table = readTableInfo(await client.tableInfos(tableId));
          } catch (err) {
            // A rematch table the opponent turned down can vanish.
            if (mode === "rematch" && err instanceof BgaError && !err.expired) table = null;
            else throw err;
          }
          const declined =
            mode === "rematch" &&
            table !== null &&
            table.players.some((p) => p.id !== this.info?.userId && !p.seated) &&
            Date.now() - foundAt > REMATCH_JOIN_MS;
          if (!table || table.cancelled || CALLED_OFF.has(table.status) || declined) {
            this.state = {
              ...idle(),
              sessionId: previous.sessionId,
              error:
                mode === "rematch"
                  ? "The rematch didn't happen: it was declined or not answered in time."
                  : "The game start was called off: someone refused or didn't accept in time.",
            };
            return;
          }
          if (table.server > 0 && STARTED.has(table.status)) break;
          if (mode === "rematch") {
            const me = this.info?.userId;
            const everyoneSeated =
              table.players.length >= 2 && table.players.every((p) => p.seated);
            if (table.status === "setup") {
              const mine = table.players.find((p) => p.id === me);
              if (!mine?.accepted && !acceptSent) {
                acceptSent = true;
                await client.acceptGameStart(tableId);
              }
              this.state = { ...this.state, state: "starting", tableId, rematch: null };
            } else {
              if (this.state.rematch) {
                this.state = {
                  ...this.state,
                  rematch: { ...this.state.rematch, opponentJoined: everyoneSeated },
                };
              }
              // The creator starts it once both sit there (BGA refuses an early start).
              if (
                table.adminId === me &&
                everyoneSeated &&
                Date.now() - lastStart > START_RETRY_MS
              ) {
                lastStart = Date.now();
                await client.startGame(tableId).catch(() => {});
              }
            }
          } else if (this.state.state !== "playing") {
            this.showMatch(table, foundAt);
          }
          await new Promise((r) => setTimeout(r, this.deps.pollMs ?? START_POLL_MS));
        }
        if (!table || table.server <= 0 || !STARTED.has(table.status)) {
          this.state = {
            ...idle(),
            sessionId: previous.sessionId,
            error: "The BGA table didn't start in time.",
          };
          return;
        }
        this.resetTable();
        this.table = table;
        this.socket?.send(subscribeFrame(++this.frameId, `/table/t${tableId}`));
        this.state = { ...this.state, state: "playing", tableId, match: null, rematch: null };
        await this.catchUp();
      });
    } finally {
      this.keepAlive();
    }
  }

  /** The proposed table on the accept screen: who, which options, who has accepted. */
  private showMatch(table: BgaTableInfo, foundAt: number): void {
    const me = this.info?.userId;
    const mine = table.players.find((p) => p.id === me);
    const them = table.players.find((p) => p.id !== me) ?? null;
    const accepted = mine?.accepted ?? false;
    this.state = {
      ...this.state,
      state: accepted && (them?.accepted ?? false) ? "starting" : "accepting",
      match: {
        tableId: table.tableId,
        opponent: them ? { name: them.name, rank: them.rank } : null,
        board: table.board,
        opening: table.opening,
        accepted,
        opponentAccepted: them?.accepted ?? false,
        foundAt,
      },
    };
  }

  /** Accepts or refuses the proposed table. */
  async answerMatch(tableId: string, accept: boolean): Promise<BgaPlayState> {
    if (
      this.state.tableId !== tableId ||
      (this.state.state !== "accepting" && this.state.state !== "starting")
    ) {
      throw new BgaError("That game isn't waiting for an answer");
    }
    return this.guard(async () => {
      const client = await this.connectClient();
      if (accept) {
        await client.acceptGameStart(tableId);
        const match = this.state.match;
        if (match) this.state = { ...this.state, match: { ...match, accepted: true } };
      } else {
        await client.refuseGameStart(tableId);
        this.state = idle();
      }
      return this.state;
    });
  }

  /** Resumes the member's game after a restart, from BGA's own record of it. */
  async resume(tableId: string): Promise<BgaPlayState> {
    if (this.table?.tableId === tableId && this.state.state === "playing") return this.state;
    await this.guard(async () => {
      await this.connectClient();
      this.openSocket();
      await this.startTable(tableId);
    });
    return this.state;
  }

  /** BGA's whole notification history for the table, relayed (the adapter drops repeats). */
  private async catchUp(): Promise<void> {
    const table = this.table;
    if (!table || !this.client) return;
    const data = (await this.client.notificationHistory(table.server, GAME, table.tableId, 1)) as {
      data?: unknown[];
    } | null;
    for (const packet of data?.data ?? []) {
      const rec = packet as { data?: unknown[] };
      const notifs: RawNotif[] = (rec.data ?? []).flatMap((n) => {
        const r = n as { type?: unknown; args?: unknown; uid?: unknown };
        return typeof r.type === "string"
          ? [
              {
                type: r.type,
                args: (r.args ?? {}) as Record<string, unknown>,
                uid: typeof r.uid === "string" ? r.uid : undefined,
              },
            ]
          : [];
      });
      // History packets carry BGA's time (epoch seconds): the clocks count from it.
      const time = Number((packet as { time?: unknown }).time);
      this.onTableNotifs(
        notifs,
        packet as Record<string, unknown>,
        Number.isFinite(time) && time > 0 ? time * 1000 : Date.now(),
      );
    }
  }

  private onTableNotifs(
    notifs: RawNotif[],
    packet: Record<string, unknown>,
    ts: number = Date.now(),
  ): void {
    if (!this.table || notifs.length === 0) return;
    this.active = activePlayerOf(notifs, this.active);
    if (!this.checkpointSent) {
      this.pending.push({ notifs, packet, ts });
      const red = openerOf(this.pending.flatMap((p) => p.notifs));
      if (!red) return;
      this.checkpointSent = true;
      this.emit(
        { kind: "gamedatas", payload: tableCheckpoint(this.table, red) },
        this.pending[0].ts,
      );
      for (const held of this.pending) {
        this.emit(
          { kind: "notif", payload: { data: { ...held.packet, data: held.notifs } } },
          held.ts,
        );
      }
      this.pending = [];
      return;
    }
    this.emit({ kind: "notif", payload: { data: { ...packet, data: notifs } } }, ts);
  }

  private emit(event: Omit<BgaEvent, "seq" | "ts">, ts: number = Date.now()): void {
    if (this.seq === 0) {
      const { session } = createOrReuseBgaSession(this.userId, "connect-4");
      this.seq = getBgaSessionLastSeq(session.id) + 1;
    }
    const full: BgaEvent = { ...event, seq: this.seq++, ts };
    applyConnect4Event(this.fold, full);
    this.outbox.push(full);
    if (this.fold.view?.finished && this.state.state === "playing") {
      this.state = { ...this.state, state: "finished" };
      this.keepAlive();
    }
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => this.flush(), RELAY_FLUSH_MS);
      this.flushTimer.unref?.();
    }
  }

  flush(): void {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    while (this.outbox.length) {
      const batch = this.outbox.splice(0, 50);
      const relay = this.deps.relay ?? relayToBridge;
      const sessionId = relay(this.userId, batch);
      if (sessionId) this.state = { ...this.state, sessionId };
    }
  }

  // ── Resign and rematch ───────────────────────────────────────────────────

  /** Concedes the game in progress. */
  async resign(tableId: string): Promise<BgaPlayState> {
    const view = this.fold.view;
    if (!this.table || this.table.tableId !== tableId || !view)
      throw new BgaError("Not at that table");
    if (view.finished) throw new BgaError("The game is over");
    if (this.mySeat() === null) throw new BgaError("You're not seated at that table");
    return this.guard(async () => {
      if (!this.client) throw new BgaError("Not at a table");
      await this.client.concede(tableId);
      return this.state;
    });
  }

  /** Proposes a rematch of the finished table: BGA opens a new one and invites the opponent. */
  async proposeRematch(tableId: string): Promise<BgaPlayState> {
    if (this.state.state !== "finished" || this.state.tableId !== tableId) {
      throw new BgaError("There's no finished game to rematch");
    }
    // They offered first: take theirs instead of opening a second table.
    if (this.state.rematch?.by === "opponent")
      return this.answerRematch(this.state.rematch.tableId, true);
    return this.guard(async () => {
      const client = await this.connectClient();
      const newTable = await client.proposeRematch(BGA_CONNECT4_GAME_ID, tableId);
      const them = this.fold.view?.players.find((p) => p.id !== this.info?.userId) ?? null;
      this.state = {
        ...this.state,
        state: "rematch",
        error: null,
        rematch: {
          tableId: newTable,
          by: "you",
          opponent: them?.name ?? null,
          opponentJoined: false,
        },
      };
      void this.startTable(newTable, "rematch");
      return this.state;
    });
  }

  /** Accepts or declines the opponent's rematch offer. */
  async answerRematch(rematchTableId: string, accept: boolean): Promise<BgaPlayState> {
    const offer = this.state.rematch;
    if (!offer || offer.by !== "opponent" || offer.tableId !== rematchTableId) {
      throw new BgaError("That rematch isn't on offer");
    }
    return this.guard(async () => {
      const client = await this.connectClient();
      if (!accept) {
        await client.refuseInvitation(rematchTableId);
        this.state = { ...this.state, rematch: null };
        return this.state;
      }
      await client.joinGame(rematchTableId);
      this.state = { ...this.state, state: "rematch", error: null };
      void this.startTable(rematchTableId, "rematch");
      return this.state;
    });
  }

  /** Calls off your own rematch proposal (leaves the table you opened). */
  async cancelRematch(rematchTableId: string): Promise<BgaPlayState> {
    const offer = this.state.rematch;
    if (!offer || offer.by !== "you" || offer.tableId !== rematchTableId) {
      throw new BgaError("You haven't proposed that rematch");
    }
    return this.guard(async () => {
      await (await this.connectClient()).quitGame(rematchTableId);
      this.state = { ...this.state, state: "finished", rematch: null };
      return this.state;
    });
  }

  // ── Moves ──────────────────────────────────────────────────────────────────

  /** Drops a disc for the member (column from 0), after checking it's theirs to drop. */
  async move(tableId: string, column: number): Promise<void> {
    const view = this.checkTurn(tableId);
    const board = Array.from({ length: view.cols }, () => 0);
    for (const m of view.moves) board[m.column]++;
    if (column < 0 || column >= view.cols || board[column] >= view.rows) {
      throw new BgaError("That column is full");
    }
    await this.guard(async () => {
      if (!this.client || !this.table) throw new BgaError("Not at a table");
      await this.client.action(this.table.server, GAME, tableId, "playDisc", { x: column + 1 });
    });
  }

  /** Takes the other colour when BGA offers the choice (keeping = just dropping a disc). */
  async swap(tableId: string): Promise<void> {
    this.checkTurn(tableId);
    await this.guard(async () => {
      if (!this.client || !this.table) throw new BgaError("Not at a table");
      await this.client.action(this.table.server, GAME, tableId, "swapPieces");
    });
  }

  private checkTurn(tableId: string) {
    const view = this.fold.view;
    if (!this.table || this.table.tableId !== tableId || !view)
      throw new BgaError("Not at that table");
    if (view.finished) throw new BgaError("The game is over");
    if (this.mySeat() === null) throw new BgaError("You're not seated at that table");
    if (!this.active || this.active !== this.info?.userId) throw new BgaError("It isn't your turn");
    return view;
  }

  // ── Housekeeping ───────────────────────────────────────────────────────────

  private async guard<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      if (err instanceof BgaError && err.expired) {
        await markBgaAccountExpired(this.userId).catch(() => {});
        this.client = null;
        this.info = null;
        this.state = { ...this.state, state: "error", error: "BGA signed you out: sign in again" };
      } else if (err instanceof BgaError) {
        this.state = { ...this.state, error: err.message };
      }
      throw err;
    }
  }

  /** Closes the socket after a while with nothing going on. */
  private keepAlive(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (
        this.state.state === "playing" ||
        this.state.state === "queued" ||
        this.state.state === "starting"
      ) {
        return this.keepAlive();
      }
      this.close();
    }, IDLE_CLOSE_MS);
    this.idleTimer.unref?.();
  }

  close(): void {
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    this.flush();
    if (this.idleTimer) clearTimeout(this.idleTimer);
    sessions.delete(this.userId);
  }

  /** Forgets the BGA sign-in held in memory (after signing out). */
  forget(): void {
    this.client = null;
    this.info = null;
    this.close();
  }
}

const sessions = new Map<string, BgaLiveSession>();

export function bgaLiveSession(userId: string, deps?: BgaLiveDeps): BgaLiveSession {
  let session = sessions.get(userId);
  if (!session) {
    session = new BgaLiveSession(userId, deps);
    sessions.set(userId, session);
  }
  return session;
}

export function peekBgaLiveSession(userId: string): BgaLiveSession | null {
  return sessions.get(userId) ?? null;
}

/** Test seam. */
export function __resetBgaLive(): void {
  for (const s of sessions.values()) s.close();
  sessions.clear();
}

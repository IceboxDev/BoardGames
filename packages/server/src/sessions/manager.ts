import { randomUUID } from "node:crypto";
import type { SeatRequest, StartSeat } from "@boardgames/core/machines/seats";
import type { AnyGameMachineSpec } from "@boardgames/core/machines/types";
import type { WSContext } from "hono/ws";
import type { AnyActorRef } from "xstate";
import { createActor } from "xstate";
import { getServerGame } from "../games/registry.ts";
import { gameLog } from "../lib/game-log.ts";
import { saveMatch } from "../matches/store.ts";
import { handleLeaveRoom, handleRoomWsClose } from "./room-manager.ts";
import { withAccountNames } from "./seat-names.ts";
import { prepareStart } from "./start.ts";
import type { ClientToServerMessage, ServerToClientMessage } from "./types.ts";

// Side-table populated at WS upgrade time after requireAuth runs: the account
// behind every socket. Seat ownership, reconnection and match history key off it.
const wsUserIds = new Map<WSContext, string>();
export const wsAuth = {
  set(ws: WSContext, userId: string): void {
    wsUserIds.set(ws, userId);
  },
  delete(ws: WSContext): void {
    wsUserIds.delete(ws);
  },
  get(ws: WSContext): string | undefined {
    return wsUserIds.get(ws);
  },
};

/**
 * Session ids must be UNGUESSABLE, not merely unique. They used to be
 * `session-${Date.now()}-${counter}`, which any client could enumerate — and
 * `leave-session` acted on the id alone, so walking the space terminated every
 * game on the server. Ownership is enforced below too; this closes the
 * enumeration half.
 */
function generateId(): string {
  return `session-${randomUUID()}`;
}

/**
 * A socket only ever renders one game at a time, so this is generous. It caps
 * the memory an authenticated client can allocate by looping `create-session`,
 * which previously had no bound at all.
 */
const MAX_SESSIONS_PER_SOCKET = 8;

/**
 * How long a solo game waits for its player after the socket it ran on closed
 * (a reload, a phone locking, a laptop sleeping, a wifi blip) before it is
 * thrown away. Longer than a room's grace: nobody else is waiting on a solo
 * game, it only holds memory, and a laptop lid closed over lunch should not
 * cost a 30-minute game. `SOLO_RECONNECT_GRACE_MS` overrides it.
 */
export const SOLO_RECONNECT_GRACE_MS = graceFromEnv(process.env.SOLO_RECONNECT_GRACE_MS);

function graceFromEnv(raw: string | undefined): number {
  const ms = raw === undefined ? Number.NaN : Number(raw);
  return Number.isFinite(ms) && ms >= 0 ? ms : 10 * 60_000;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PlayerConnection {
  ws: WSContext;
  playerIndex: number;
  connected: boolean;
}

/** A seat as this session knows it — the game's `StartSeat` plus who holds it. */
export type SessionSeat = StartSeat & {
  /** The account in a human seat; `null` for AI seats. */
  readonly userId: string | null;
  /** Display name for disconnect notices (rooms); `null` when unknown. */
  readonly name: string | null;
};

interface ActiveSession {
  id: string;
  actor: AnyActorRef;
  spec: AnyGameMachineSpec;
  gameSlug: string;
  seats: readonly SessionSeat[];
  seed: number;
  players: PlayerConnection[];
  roomCode?: string;
  /** When the game began (ms) — for the health check's list of live games. */
  startedAtMs: number;
  /** Which run of games this one continues (`recentLogsFor`). */
  chainKey: string;
  /**
   * Solo only: the seats and options the client asked for, handed back on a
   * resume so the client's Play Again can repeat them.
   */
  soloStart?: { readonly seats: readonly SeatRequest[]; readonly config: unknown };
  /** Solo only: armed while the player's socket is gone (`parkSoloSession`). */
  parkTimer: ReturnType<typeof setTimeout> | null;
  /** The saved match, once the game is over and saved — for a resume's result screen. */
  replayId?: number;
}

const sessions = new Map<string, ActiveSession>();

// ---------------------------------------------------------------------------
// Session chains — the games played one after another at the same table
// ---------------------------------------------------------------------------

/** How many earlier games a chain remembers. */
const CHAIN_DEPTH = 12;
/** Chains kept at once; the least recently used is forgotten first. */
const MAX_CHAINS = 2000;
const chains = new Map<string, unknown[]>();
const guestChainIds = new WeakMap<WSContext, string>();

/**
 * A room's games form one chain, and so do a player's solo games of one slug
 * (a guest's, per connection). The next game's `buildStart` sees the chain's
 * replay logs (`StartInput.recentLogs`), so Codenames deals fresh words the way
 * a table flips the cards. Process memory only: a deploy starts every chain
 * afresh, which costs nothing but a possible repeat.
 */
// Local testing only (never in production): replay benchmark deals.
// DEV_START_SEEDS="7:0:111,222;7:1:333;6:1:444" — a solo game with that many
// seats and Edifice off (0) / on (1) is dealt from the next seed of its list, in
// turn. DEV_START_SEED=<n> deals every solo game from one seed.
const devSeedTurn = new Map<string, number>();
function devStartSeed(seatCount: number, rawConfig: unknown): number | undefined {
  const edifice =
    typeof rawConfig === "object" &&
    rawConfig !== null &&
    "edifice" in rawConfig &&
    rawConfig.edifice === true;
  const key = `${seatCount}:${edifice ? 1 : 0}`;
  for (const entry of (process.env.DEV_START_SEEDS ?? "").split(";")) {
    const [n, ed, list] = entry.split(":");
    if (`${n}:${ed}` !== key || !list) continue;
    const seeds = list.split(",").map(Number).filter(Number.isInteger);
    if (seeds.length === 0) continue;
    const turn = devSeedTurn.get(key) ?? 0;
    devSeedTurn.set(key, turn + 1);
    const seed = seeds[turn % seeds.length];
    console.log(`[session] DEV_START_SEEDS: ${key} dealt seed ${seed}`);
    return seed;
  }
  const one = Number(process.env.DEV_START_SEED);
  return process.env.DEV_START_SEED && Number.isInteger(one) && one >= 0 ? one : undefined;
}

function chainKeyFor(params: {
  gameSlug: string;
  roomCode?: string;
  seats: readonly SessionSeat[];
  players: readonly PlayerConnection[];
}): string {
  if (params.roomCode) return `room:${params.roomCode}`;
  const userId = params.seats.find((s) => s.kind === "human")?.userId;
  if (userId) return `user:${userId}:${params.gameSlug}`;
  const ws = params.players[0]?.ws;
  if (!ws) return `none:${params.gameSlug}`;
  let id = guestChainIds.get(ws);
  if (!id) {
    id = generateId();
    guestChainIds.set(ws, id);
  }
  return `guest:${id}:${params.gameSlug}`;
}

function recentLogsFor(key: string): readonly unknown[] {
  return chains.get(key) ?? [];
}

function rememberLog(key: string, log: unknown): void {
  if (log === null || log === undefined) return;
  const logs = [log, ...(chains.get(key) ?? [])].slice(0, CHAIN_DEPTH);
  chains.delete(key);
  chains.set(key, logs);
  if (chains.size > MAX_CHAINS) {
    const oldest = chains.keys().next().value;
    if (oldest !== undefined) chains.delete(oldest);
  }
}

/** Test seam: the chain bookkeeping, without a session. */
export const sessionChainsForTests = {
  chainKeyFor,
  rememberLog,
  recentLogsFor,
  reset: () => chains.clear(),
};

/** A room closed: its chain ends with it. */
export function forgetRoomChain(roomCode: string): void {
  chains.delete(`room:${roomCode}`);
}
const wsSessions = new Map<WSContext, Set<string>>();

// ---------------------------------------------------------------------------
// Send helpers
// ---------------------------------------------------------------------------

function send(ws: WSContext, msg: ServerToClientMessage): void {
  // A closed or closing socket still accepts `send()` in some ws builds and
  // throws in others; either way the write is pointless. Checking keeps a
  // teardown race from turning into an exception on the emit path.
  if (ws.readyState !== 1 /* OPEN */) return;
  try {
    ws.send(JSON.stringify(msg));
  } catch (err) {
    console.error("[ws] send failed:", err);
  }
}

function sendToAllPlayers(
  active: ActiveSession,
  buildMsg: (p: PlayerConnection) => ServerToClientMessage,
): void {
  for (const player of active.players) {
    if (!player.connected) continue;
    send(player.ws, buildMsg(player));
  }
}

function phaseOf(snapshot: ReturnType<AnyActorRef["getSnapshot"]>): string {
  return typeof snapshot.value === "string" ? snapshot.value : JSON.stringify(snapshot.value);
}

// ---------------------------------------------------------------------------
// Match persistence
// ---------------------------------------------------------------------------

/**
 * Save the finished game — its outcome, seed, log and who sat where. A game
 * that reports no outcome or log is a spec bug; it is logged, not saved.
 */
async function persistMatch(
  active: ActiveSession,
  snapshot: ReturnType<AnyActorRef["getSnapshot"]>,
): Promise<number | undefined> {
  const outcome = active.spec.getOutcome(snapshot);
  const log = active.spec.getReplayLog(snapshot);
  if (!outcome || log === null) {
    console.error(
      `[persistMatch] ${active.gameSlug}: game over without an outcome or replay log — NOT saved`,
    );
    return undefined;
  }
  const id = await saveMatch({
    gameSlug: active.gameSlug,
    seed: active.seed,
    outcome,
    log,
    seats: active.seats.map((seat) => ({
      kind: seat.kind,
      userId: seat.kind === "human" ? seat.userId : null,
      strategy: seat.kind === "ai" ? seat.strategy : null,
    })),
  });
  gameLog(active.gameSlug, active.id, "match saved", { id, outcome });
  return id;
}

/**
 * The game's own follow-up once it is over (`ServerGame.afterGameOver`).
 * Isolated: a failure is logged and never reaches the session or the players.
 */
async function runAfterGameOver(
  active: ActiveSession,
  snapshot: ReturnType<AnyActorRef["getSnapshot"]>,
  replayId: number | undefined,
): Promise<void> {
  const hook = getServerGame(active.gameSlug)?.afterGameOver;
  if (!hook) return;
  try {
    await hook({
      sessionId: active.id,
      roomCode: active.roomCode ?? null,
      seatUserIds: active.seats.map((seat) => (seat.kind === "human" ? seat.userId : null)),
      replayLog: active.spec.getReplayLog(snapshot),
      replayId: replayId ?? null,
      endedAt: new Date(),
    });
  } catch (err) {
    console.error(`[afterGameOver] ${active.gameSlug} ${active.id} failed:`, err);
    gameLog(active.gameSlug, active.id, "after-game-over failed", {
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

// ---------------------------------------------------------------------------
// Session subscription — fan out state updates to all connected players
// ---------------------------------------------------------------------------

/**
 * Tear a session down and tell whoever is still connected why.
 *
 * Used for an explicit `leave-session`, the error path below, the end of a
 * room's reconnect grace and server shutdown, so a dying actor can never leave
 * orphaned entries in `sessions`.
 */
function destroySession(active: ActiveSession, reason?: string): void {
  if (active.parkTimer) clearTimeout(active.parkTimer);
  active.parkTimer = null;
  if (reason) {
    sendToAllPlayers(active, () => ({
      type: "error",
      sessionId: active.id,
      message: reason,
    }));
  }
  try {
    active.actor.stop();
  } catch (err) {
    console.error(`[session ${active.id}] actor.stop() threw during teardown:`, err);
  }
  sessions.delete(active.id);
  for (const p of active.players) wsSessions.get(p.ws)?.delete(active.id);
}

/** Whether a session has finished (or is gone) — a room may only play again after its game. */
export function isSessionOver(sessionId: string): boolean {
  const active = sessions.get(sessionId);
  return !active || active.spec.isGameOver(active.actor.getSnapshot());
}

/** End a session by id — the room manager's hook when a room is finally closed. */
export function endSession(sessionId: string, reason?: string): void {
  const active = sessions.get(sessionId);
  if (active) destroySession(active, reason);
}

function subscribeSession(active: ActiveSession): void {
  let isFirstGameUpdate = true;
  let chainLogged = false;
  let overHandled = false;

  const fail = (err: unknown, what: string): void => {
    console.error(`[session ${active.id}] ${active.gameSlug} ${what}:`, err);
    gameLog(active.gameSlug, active.id, "machine error", {
      message: err instanceof Error ? err.message : String(err),
    });
    destroySession(active, "The game hit an internal error and had to stop.");
  };

  const emit = (snapshot: ReturnType<ActiveSession["actor"]["getSnapshot"]>): void => {
    const phase = phaseOf(snapshot);
    if (phase === "idle") return;

    const activePlayer = active.spec.getActivePlayer(snapshot);
    gameLog(active.gameSlug, active.id, `→ ${phase}`, { activePlayer });

    if (active.spec.isGameOver(snapshot)) {
      // Saved, announced and followed up ONCE: a finished machine may still
      // take events (a bot's late answer lands in its context) and every one
      // is a new snapshot — each used to save the match again.
      if (overHandled) return;
      overHandled = true;
      const outcome = active.spec.getOutcome(snapshot);
      gameLog(active.gameSlug, active.id, "game over", { outcome });
      if (!chainLogged) {
        chainLogged = true;
        rememberLog(active.chainKey, active.spec.getReplayLog(snapshot));
      }
      void (async () => {
        let replayId: number | undefined;
        try {
          replayId = await persistMatch(active, snapshot);
          active.replayId = replayId;
        } catch (err) {
          console.error(`[persistMatch] ${active.gameSlug} failed:`, err);
        }
        // Saving is a round trip to Turso. Everyone can have left meanwhile,
        // in which case the session is already gone — nothing to send (the
        // game's follow-up writes still run: they don't need anyone online).
        if (sessions.has(active.id)) {
          sendToAllPlayers(active, (p) => ({
            type: "game-over",
            sessionId: active.id,
            result: active.spec.getResult(snapshot),
            outcome,
            playerView: active.spec.getPlayerView(snapshot, p.playerIndex),
            playerIndex: p.playerIndex,
            replayId,
          }));
        }
        await runAfterGameOver(active, snapshot, replayId);
      })();
      return;
    }

    if (isFirstGameUpdate) {
      isFirstGameUpdate = false;
      if (!active.roomCode) {
        sendToAllPlayers(active, (p) => ({
          type: "session-created",
          sessionId: active.id,
          playerIndex: p.playerIndex,
          playerView: active.spec.getPlayerView(snapshot, p.playerIndex),
          legalActions: active.spec.getLegalActions(snapshot, p.playerIndex),
          activePlayer,
          phase,
        }));
      } else {
        sendToAllPlayers(active, (p) => ({
          type: "game-started",
          roomCode: active.roomCode ?? "",
          sessionId: active.id,
          playerIndex: p.playerIndex,
          activePlayer,
          playerView: active.spec.getPlayerView(snapshot, p.playerIndex),
          legalActions: active.spec.getLegalActions(snapshot, p.playerIndex),
          phase,
        }));
      }
      return;
    }

    if (active.seats[activePlayer]?.kind === "ai") {
      gameLog(active.gameSlug, active.id, "ai-thinking", { activePlayer });
      sendToAllPlayers(active, () => ({ type: "ai-thinking", sessionId: active.id }));
    }

    sendToAllPlayers(active, (p) => ({
      type: "state-update",
      sessionId: active.id,
      playerView: active.spec.getPlayerView(snapshot, p.playerIndex),
      legalActions: active.spec.getLegalActions(snapshot, p.playerIndex),
      activePlayer,
      playerIndex: p.playerIndex,
      phase,
    }));
  };

  // An OBSERVER OBJECT, not a bare function. With no `error` handler XState
  // re-raises a failed transition on a macrotask (`setTimeout(() => { throw
  // err })`) — an uncaught exception that used to take down the process and
  // every concurrent game with it. Supplying `error` keeps the blast radius at
  // this one session. `next` is wrapped for the same reason: the player-view
  // projection runs inside the observer, and a throw there escapes identically.
  active.actor.subscribe({
    next: (snapshot) => {
      try {
        emit(snapshot);
      } catch (err) {
        fail(err, "failed to project a snapshot");
      }
    },
    error: (err) => fail(err, "machine transition failed"),
  });
}

// ---------------------------------------------------------------------------
// Starting sessions
// ---------------------------------------------------------------------------

type StartResult =
  | { readonly ok: true; readonly sessionId: string }
  | { readonly ok: false; readonly reason: string };

/**
 * Validate, build and start a game. Every session — solo or room — starts
 * here; the START event comes only from the game's `buildStart`. A game with
 * `prepareConfig` (a Duet campaign mission) checks and completes the options
 * against the database first.
 */
async function startSession(params: {
  gameSlug: string;
  seats: readonly SessionSeat[];
  rawConfig: unknown;
  players: PlayerConnection[];
  roomCode?: string;
  soloStart?: ActiveSession["soloStart"];
}): Promise<StartResult> {
  const game = getServerGame(params.gameSlug);
  if (!game) return { ok: false, reason: `Unknown game: ${params.gameSlug}` };

  let rawConfig = params.rawConfig;
  if (game.prepareConfig) {
    try {
      const humanUserIds = params.seats.flatMap((s) => (s.kind === "human" ? [s.userId] : []));
      const prepared = await game.prepareConfig(rawConfig, { humanUserIds });
      if (!prepared.ok) return prepared;
      rawConfig = prepared.config;
    } catch (err) {
      console.error(`[prepareConfig] ${params.gameSlug} failed:`, err);
      return { ok: false, reason: "Could not check the game options — try again" };
    }
  }

  // A game whose bots talk to people by name: a solo player's seat takes their
  // account's first name (rooms already name every person).
  let seats = params.seats;
  if (game.namesSoloPlayers && params.roomCode === undefined) {
    try {
      seats = await withAccountNames(params.seats);
    } catch (err) {
      console.error(`[session] ${params.gameSlug}: player names unavailable:`, err);
    }
  }

  const chainKey = chainKeyFor(params);
  const devSeed =
    process.env.NODE_ENV !== "production" && params.roomCode === undefined
      ? devStartSeed(seats.length, rawConfig)
      : undefined;
  const prepared = prepareStart(game.spec, seats, rawConfig, devSeed, recentLogsFor(chainKey));
  if (!prepared.ok) return prepared;

  const active: ActiveSession = {
    id: generateId(),
    actor: createActor(game.createMachine()),
    spec: game.spec,
    gameSlug: params.gameSlug,
    seats,
    seed: prepared.seed,
    players: params.players,
    ...(params.roomCode ? { roomCode: params.roomCode } : {}),
    startedAtMs: Date.now(),
    chainKey,
    ...(params.soloStart ? { soloStart: params.soloStart } : {}),
    parkTimer: null,
  };
  sessions.set(active.id, active);
  for (const p of active.players) {
    const set = wsSessions.get(p.ws) ?? new Set();
    set.add(active.id);
    wsSessions.set(p.ws, set);
  }

  gameLog(params.gameSlug, active.id, `session created (${params.roomCode ? "room" : "solo"})`, {
    seats: seats.map((s) => (s.kind === "ai" ? s.strategy : "human")),
    seed: prepared.seed,
  });
  subscribeSession(active);
  active.actor.start();
  active.actor.send(prepared.event);
  return { ok: true, sessionId: active.id };
}

function handleCreateSession(
  ws: WSContext,
  msg: Extract<ClientToServerMessage, { type: "create-session" }>,
): void {
  if ((wsSessions.get(ws)?.size ?? 0) >= MAX_SESSIONS_PER_SOCKET) {
    send(ws, { type: "error", message: "Too many open sessions on this connection" });
    return;
  }
  // The requesting socket holds every human seat of a solo game.
  const userId = wsAuth.get(ws) ?? null;
  const seats: SessionSeat[] = msg.seats.map((seat) =>
    seat.kind === "ai"
      ? { kind: "ai", strategy: seat.strategy, userId: null, name: null }
      : { kind: "human", userId, name: null },
  );
  const firstHuman = seats.findIndex((s) => s.kind === "human");
  // A new game replaces this member's earlier one of the same game: the one
  // parked from a closed socket, or one still bound to this socket.
  if (userId) {
    for (const old of soloSessionsOf(userId, msg.gameSlug)) {
      if (old.players.every((p) => !p.connected || p.ws === ws)) {
        gameLog(old.gameSlug, old.id, "solo session replaced by a new game");
        destroySession(old);
      }
    }
  }
  void startSession({
    gameSlug: msg.gameSlug,
    seats,
    rawConfig: msg.config,
    players: [{ ws, playerIndex: Math.max(0, firstHuman), connected: true }],
    soloStart: { seats: msg.seats, config: msg.config },
  }).then((started) => {
    if (!started.ok) send(ws, { type: "error", message: started.reason });
  });
}

/** Start a room's game (called by the room manager with the seated room). */
export function startRoomSession(params: {
  gameSlug: string;
  seats: readonly SessionSeat[];
  players: PlayerConnection[];
  rawConfig: unknown;
  roomCode: string;
}): Promise<StartResult> {
  return startSession(params);
}

// ---------------------------------------------------------------------------
// Solo games outlive their socket
// ---------------------------------------------------------------------------

/** The account that owns a solo game: its human seat's. */
function soloOwner(active: ActiveSession): string | null {
  if (active.roomCode) return null;
  return active.seats.find((s) => s.kind === "human")?.userId ?? null;
}

/** This member's solo games of one slug, the most recently started first. */
function soloSessionsOf(userId: string, gameSlug: string): ActiveSession[] {
  return [...sessions.values()]
    .filter((s) => s.gameSlug === gameSlug && soloOwner(s) === userId)
    .sort((a, b) => b.startedAtMs - a.startedAtMs);
}

/**
 * The solo game's socket closed. The game keeps running — the machine and its
 * AI live here, and every send to a disconnected player is skipped — and waits
 * `SOLO_RECONNECT_GRACE_MS` for its player to `resume-session`. A game with no
 * account behind it can never be found again, so it ends at once.
 */
function parkSoloSession(active: ActiveSession, ws: WSContext): void {
  const player = active.players.find((p) => p.ws === ws);
  if (player) player.connected = false;
  if (active.players.some((p) => p.connected)) return;
  if (!soloOwner(active)) {
    destroySession(active);
    return;
  }
  if (active.parkTimer) clearTimeout(active.parkTimer);
  gameLog(active.gameSlug, active.id, "solo session parked (socket closed)", {
    graceMs: SOLO_RECONNECT_GRACE_MS,
  });
  active.parkTimer = setTimeout(() => {
    active.parkTimer = null;
    if (!sessions.has(active.id) || active.players.some((p) => p.connected)) return;
    gameLog(active.gameSlug, active.id, "solo session ended (nobody came back)");
    destroySession(active);
  }, SOLO_RECONNECT_GRACE_MS);
  active.parkTimer.unref?.();
}

/**
 * Bind this member's solo game of `gameSlug` to this socket and send the
 * whole game. A parked game is preferred; a game still bound to another socket
 * is taken over (a phone back from sleep, whose old socket the server never saw
 * close) and that socket is told.
 */
function handleResumeSession(
  ws: WSContext,
  msg: Extract<ClientToServerMessage, { type: "resume-session" }>,
): void {
  const userId = wsAuth.get(ws);
  const candidates = userId ? soloSessionsOf(userId, msg.gameSlug) : [];
  const active =
    candidates.find((s) => s.players.every((p) => !p.connected)) ??
    candidates.find((s) => s.players.some((p) => p.ws === ws)) ??
    candidates[0];
  const player = active?.players[0];
  if (!active || !player) {
    send(ws, { type: "no-resumable-session", gameSlug: msg.gameSlug });
    return;
  }

  if (active.parkTimer) clearTimeout(active.parkTimer);
  active.parkTimer = null;
  if (player.ws !== ws) {
    wsSessions.get(player.ws)?.delete(active.id);
    if (player.connected) {
      send(player.ws, {
        type: "error",
        sessionId: active.id,
        message: "This game was opened in another window.",
      });
    }
  }
  player.ws = ws;
  player.connected = true;
  const wsSet = wsSessions.get(ws) ?? new Set();
  wsSet.add(active.id);
  wsSessions.set(ws, wsSet);

  const snapshot = active.actor.getSnapshot();
  const over = active.spec.isGameOver(snapshot);
  const activePlayer = active.spec.getActivePlayer(snapshot);
  gameLog(active.gameSlug, active.id, "solo session resumed", { over });
  send(ws, {
    type: "session-resumed",
    sessionId: active.id,
    gameSlug: active.gameSlug,
    playerIndex: player.playerIndex,
    seats: [...(active.soloStart?.seats ?? seatRequestsOf(active.seats))],
    config: active.soloStart?.config ?? {},
    playerView: active.spec.getPlayerView(snapshot, player.playerIndex),
    legalActions: over ? [] : active.spec.getLegalActions(snapshot, player.playerIndex),
    activePlayer,
    phase: phaseOf(snapshot),
    aiThinking: !over && active.seats[activePlayer]?.kind === "ai",
    gameOver: over
      ? {
          result: active.spec.getResult(snapshot),
          outcome: active.spec.getOutcome(snapshot),
          ...(active.replayId === undefined ? {} : { replayId: active.replayId }),
        }
      : null,
  });
}

function seatRequestsOf(seats: readonly SessionSeat[]): SeatRequest[] {
  return seats.map((s) =>
    s.kind === "ai" ? { kind: "ai", strategy: s.strategy } : { kind: "human" },
  );
}

/** Test seam: whether a session is still held, and whether anyone is on it. */
export function soloSessionStateForTests(sessionId: string): "gone" | "parked" | "bound" {
  const active = sessions.get(sessionId);
  if (!active) return "gone";
  return active.players.some((p) => p.connected) ? "bound" : "parked";
}

// ---------------------------------------------------------------------------
// Reconnection (called by room-manager)
// ---------------------------------------------------------------------------

export function reconnectPlayer(sessionId: string, ws: WSContext, playerIndex: number): void {
  const active = sessions.get(sessionId);
  if (!active) return;

  const existing = active.players.find((p) => p.playerIndex === playerIndex);
  if (existing) {
    existing.ws = ws;
    existing.connected = true;
  } else {
    active.players.push({ ws, playerIndex, connected: true });
  }

  const wsSet = wsSessions.get(ws) ?? new Set();
  wsSet.add(sessionId);
  wsSessions.set(ws, wsSet);

  // Send current state to the reconnecting player
  const snapshot = active.actor.getSnapshot();
  if (active.spec.isGameOver(snapshot)) {
    send(ws, {
      type: "game-over",
      sessionId,
      result: active.spec.getResult(snapshot),
      outcome: active.spec.getOutcome(snapshot),
      playerView: active.spec.getPlayerView(snapshot, playerIndex),
      playerIndex,
    });
  } else {
    send(ws, {
      type: "state-update",
      sessionId,
      playerView: active.spec.getPlayerView(snapshot, playerIndex),
      legalActions: active.spec.getLegalActions(snapshot, playerIndex),
      activePlayer: active.spec.getActivePlayer(snapshot),
      playerIndex,
      phase: phaseOf(snapshot),
    });
  }

  for (const p of active.players) {
    if (p.playerIndex !== playerIndex && p.connected) {
      send(p.ws, {
        type: "player-reconnected",
        sessionId,
        playerIndex,
        playerName: active.seats[playerIndex]?.name ?? "",
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Action handling — with turn validation for multi-client
// ---------------------------------------------------------------------------

function handleAction(
  ws: WSContext,
  msg: Extract<ClientToServerMessage, { type: "action" }>,
): void {
  const active = sessions.get(msg.sessionId);
  if (!active) {
    send(ws, { type: "error", sessionId: msg.sessionId, message: "Session not found" });
    return;
  }

  const player = active.players.find((p) => p.ws === ws);
  if (!player) {
    send(ws, { type: "error", sessionId: msg.sessionId, message: "Not your session" });
    return;
  }

  gameLog(active.gameSlug, active.id, "client action", {
    player: player.playerIndex,
    action: msg.action,
  });

  const snapshot = active.actor.getSnapshot();
  const seat = resolveSeat(active, player, msg.action.player);

  // Turn validation for multi-client sessions. `-1` means simultaneous play,
  // where every seat may act at once; a game names the actions a seat may
  // send while another is to move (resigning, answering an offer) with
  // `acceptsOffTurn` — `validateAction` still adjudicates them.
  if (active.players.length > 1) {
    const onTurn = isActiveSeat(active.spec.getActivePlayer(snapshot), player.playerIndex);
    if (!onTurn && !active.spec.acceptsOffTurn?.(snapshot, player.playerIndex, msg.action)) {
      send(ws, { type: "error", sessionId: msg.sessionId, message: "Not your turn" });
      return;
    }
  }

  // The spec turns the untrusted payload into a machine event, or refuses.
  // Nothing client-controlled reaches `actor.send` any more: validators built
  // on `playerActionValidator` hand back an event carrying the ENGINE's own
  // legal-action object.
  const validated = active.spec.validateAction(snapshot, seat, msg.action);
  if (!validated.ok) {
    gameLog(active.gameSlug, active.id, "action rejected", { reason: validated.reason });
    send(ws, { type: "error", sessionId: active.id, message: validated.reason });
    return;
  }

  active.actor.send(validated.event);
  // A machine mid-beat (an AI's pause, a reveal) does not take moves; say so
  // rather than let the click vanish.
  if (active.actor.getSnapshot() === snapshot) {
    send(ws, { type: "error", sessionId: active.id, message: "Not yet — try that move again" });
  }
}

function isActiveSeat(activePlayer: number, seat: number): boolean {
  return activePlayer === -1 || activePlayer === seat;
}

/**
 * A room seat's connection changed. Games that opt in
 * (`ServerGame.observesConnections`) get a `SEAT_CONNECTION` event — chess
 * lets the opponent claim a game its player has walked away from. Other games
 * only see the `player-disconnected` notice, as before.
 */
export function seatConnectionChanged(sessionId: string, seat: number, connected: boolean): void {
  const active = sessions.get(sessionId);
  if (!active || !getServerGame(active.gameSlug)?.observesConnections) return;
  if (active.spec.isGameOver(active.actor.getSnapshot())) return;
  gameLog(active.gameSlug, active.id, connected ? "seat back" : "seat gone", { seat });
  active.actor.send({ type: "SEAT_CONNECTION", seat, connected });
}

/**
 * Which seat is this action played for?
 *
 * Rooms: always the authenticated seat — a client cannot name another.
 * Solo: the socket holds every human seat (Pandemic solo plays all roles, Sky
 * Team solo can fly both seats), so an explicitly claimed seat is honoured —
 * but only a human one; the AI seats are the machine's.
 */
function resolveSeat(
  active: ActiveSession,
  player: PlayerConnection,
  claimed: number | undefined,
): number {
  if (active.roomCode || claimed === undefined) return player.playerIndex;
  return active.seats[claimed]?.kind === "human" ? claimed : player.playerIndex;
}

// ---------------------------------------------------------------------------
// Session cleanup
// ---------------------------------------------------------------------------

function handleLeaveSession(
  ws: WSContext,
  msg: Extract<ClientToServerMessage, { type: "leave-session" }>,
): void {
  const active = sessions.get(msg.sessionId);
  if (!active) return;

  // Only a socket actually seated in this session may end it. This used to
  // act on the id alone, so any authenticated socket — or any web page, via
  // the unauthenticated WebSocket upgrade — could terminate every game on the
  // server by walking the id space.
  if (!active.players.some((p) => p.ws === ws)) {
    send(ws, { type: "error", sessionId: msg.sessionId, message: "Not your session" });
    return;
  }

  // A room game belongs to the whole table: one person going back to the menu
  // leaves their seat (they may come back with the code), it doesn't end the
  // game for everyone. The room ends the session once nobody is left.
  if (active.roomCode) {
    handleLeaveRoom(ws, { roomCode: active.roomCode });
    dropRoomPlayer(active, ws);
    wsSessions.get(ws)?.delete(active.id);
    return;
  }

  destroySession(active);
}

/** A seated socket left a room game: its seat goes quiet and the table is told. */
function dropRoomPlayer(active: ActiveSession, ws: WSContext): void {
  const player = active.players.find((p) => p.ws === ws);
  if (!player) return;
  player.connected = false;
  for (const p of active.players) {
    if (!p.connected) continue;
    send(p.ws, {
      type: "player-disconnected",
      sessionId: active.id,
      playerIndex: player.playerIndex,
      playerName: active.seats[player.playerIndex]?.name ?? "",
    });
  }
}

/**
 * Stop any SOLO sessions still bound to this socket. Called by the room
 * manager when the socket creates or joins a room: solo and room games
 * can't run side by side on one connection (the client renders a single
 * shared view), so a dangling solo game would keep emitting state-updates
 * into the room game's UI. The client prompts the user before reaching
 * this point; this is the server-side guarantee for direct-URL paths.
 */
export function endSoloSessionsForWs(ws: WSContext): void {
  const ids = wsSessions.get(ws);
  if (!ids) return;
  for (const id of [...ids]) {
    const active = sessions.get(id);
    if (!active || active.roomCode) continue;
    gameLog(active.gameSlug, active.id, "solo session ended (socket entered a room)");
    destroySession(active);
  }
}

// ---------------------------------------------------------------------------
// Message routing
// ---------------------------------------------------------------------------

export function handleWsMessage(ws: WSContext, msg: ClientToServerMessage): void {
  // Caller is responsible for envelope validation (see server.ts → parseClientMessage).
  switch (msg.type) {
    case "create-session":
      handleCreateSession(ws, msg);
      break;
    case "action":
      handleAction(ws, msg);
      break;
    case "leave-session":
      handleLeaveSession(ws, msg);
      break;
    case "resume-session":
      handleResumeSession(ws, msg);
      break;
    default:
      // Room messages are handled by the room manager — delegate from server.ts
      return;
  }
}

export interface LiveRoomGame {
  readonly slug: string;
  readonly startedAt: string;
  /** People connected right now. */
  readonly connected: number;
}

/**
 * Room games still being played — what a deploy would end. Counts only: no
 * codes, names or seats. The pre-push guard reads it off `/api/health` so a
 * push doesn't end a game night's Clocktower game halfway through.
 */
export function liveRoomGames(): LiveRoomGame[] {
  const out: LiveRoomGame[] = [];
  for (const active of sessions.values()) {
    if (!active.roomCode || active.spec.isGameOver(active.actor.getSnapshot())) continue;
    out.push({
      slug: active.gameSlug,
      startedAt: new Date(active.startedAtMs).toISOString(),
      connected: active.players.filter((p) => p.connected).length,
    });
  }
  return out;
}

/**
 * Stop every live session, telling players why. Used by the SIGTERM path so a
 * deploy produces an explicit "server restarting" message instead of sockets
 * that simply go dark and a board that silently freezes.
 *
 * Live games do not survive a restart — actors are process memory and are
 * never snapshotted. Draining is the honest version of that, not a fix for it.
 */
export function shutdownAllSessions(reason: string): number {
  const count = sessions.size;
  for (const active of [...sessions.values()]) destroySession(active, reason);
  return count;
}

/**
 * A socket went away. A solo game is parked for its player to come back to
 * (`parkSoloSession`). A room game only marks the
 * seat disconnected: the room manager owns the room's lifetime, keeps it open
 * through a reconnect grace period and ends the session with `endSession`.
 */
export function handleWsClose(ws: WSContext): void {
  handleRoomWsClose(ws);

  const sessionIds = wsSessions.get(ws);
  if (!sessionIds) return;
  for (const id of [...sessionIds]) {
    const active = sessions.get(id);
    if (!active) continue;
    if (!active.roomCode) {
      // A finished game has nothing to come back to (its replay is saved):
      // returning to the solo page should land on setup, not the old debrief.
      if (active.spec.isGameOver(active.actor.getSnapshot())) destroySession(active);
      else parkSoloSession(active, ws);
      continue;
    }
    dropRoomPlayer(active, ws);
  }
  wsSessions.delete(ws);
}

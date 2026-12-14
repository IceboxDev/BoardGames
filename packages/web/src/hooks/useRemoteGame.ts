import type { GameOutcome } from "@boardgames/core/machines/outcome";
import type { SeatRequest } from "@boardgames/core/machines/seats";
import { useCallback, useState } from "react";
import type { ConnectionStatus, GameSession, ResumedStart } from "../lib/ws-client";

/**
 * `TAction` is the game's legal-action type: the server lists them in
 * `legalActions`, and `send` plays one back (wrapped in the shared
 * `PLAYER_ACTION` envelope by the session).
 */
export interface RemoteGameState<TView, TAction, TResult> {
  view: TView | null;
  /** The moves the server says this player may make now. */
  legalActions: TAction[];
  phase: string;
  activePlayer: number;
  playerIndex: number;
  isMyTurn: boolean;
  result: TResult | null;
  /** How the finished game ended, in the shape every game shares. */
  outcome: GameOutcome | null;
  replayId: number | null;
  /** Full transport status. Prefer this over `isConnected` when the UI needs
   *  to distinguish "connecting" / "reconnecting" from a hard failure. */
  status: ConnectionStatus;
  /** Convenience derived from `status` — kept for existing consumers. */
  isConnected: boolean;
  isAiThinking: boolean;
  /** Game-rule error (illegal move, etc.). Distinct from `connectionError`. */
  error: string | null;
  /** Forget the last game-rule error (the next refusal shows again, even if worded the same). */
  clearError: () => void;
  /** Transport-level error (socket down / send dropped). */
  connectionError: string | null;
  /** Asking the server whether a parked game of this slug is waiting (solo routes). */
  resuming: boolean;
  /** The game came back from the server after a reload or a drop: how it was started. */
  resumedStart: ResumedStart | null;
  /**
   * How the game on now was started — by this page, or (resumed) by an earlier
   * one. Kept by the shell, so a game left for the menu and opened again still
   * names its seats and plays again the same.
   */
  currentStart: SoloStartRecord | null;
  /** Play one of `legalActions`; `seat` claims a human seat when one person holds several. */
  send: (action: TAction, seat?: number) => void;
  /** Start a game: who sits where (this player holds every human seat) and the options. */
  start: (seats: readonly SeatRequest[], config?: unknown) => void;
  reset: () => void;
}

/**
 * Projection over a shared {@link GameSession} for solo (vs-AI / single-player)
 * gameplay. The session itself is owned by {@link useGameShell} so a single
 * WebSocket backs both this projection and {@link useMultiplayerRoom}.
 */
/** A solo game's seats and options, as it was started. */
export interface SoloStartRecord {
  readonly seats: readonly SeatRequest[];
  readonly config?: unknown;
}

export function useRemoteGame<TView = unknown, TAction = unknown, TResult = unknown>(
  gameSlug: string,
  session: GameSession<TView, TAction, TResult>,
): RemoteGameState<TView, TAction, TResult> {
  const [ownStart, setOwnStart] = useState<SoloStartRecord | null>(null);
  const started = ownStart !== null;

  const start = useCallback(
    (seats: readonly SeatRequest[], config: unknown = {}) => {
      session.createSession(gameSlug, seats, config);
      setOwnStart({ seats, config });
    },
    [session.createSession, gameSlug],
  );

  const reset = useCallback(() => {
    session.leaveSession();
    setOwnStart(null);
  }, [session.leaveSession]);

  // The shared session also carries room games (`useMultiplayerRoom`); this
  // projection only surfaces SOLO sessions, otherwise a room game would show
  // up as a phantom solo game (and vice versa).
  const isSoloGame = session.gameRoomCode == null;

  return {
    view: isSoloGame ? session.playerView : null,
    legalActions: isSoloGame ? session.legalActions : [],
    phase: started || (isSoloGame && session.resumedStart) ? "active" : "idle",
    activePlayer: session.activePlayer,
    playerIndex: session.playerIndex,
    isMyTurn: session.activePlayer === session.playerIndex,
    result: isSoloGame ? session.result : null,
    outcome: isSoloGame ? session.outcome : null,
    replayId: session.replayId,
    status: session.status,
    isConnected: session.status === "connected",
    isAiThinking: isSoloGame && session.aiThinking,
    error: session.error,
    clearError: session.clearError,
    connectionError: session.connectionError,
    resuming: session.resuming,
    resumedStart: isSoloGame ? session.resumedStart : null,
    currentStart:
      ownStart ??
      (isSoloGame && session.resumedStart
        ? { seats: session.resumedStart.seats, config: session.resumedStart.config }
        : null),
    send: session.sendAction,
    start,
    reset,
  };
}

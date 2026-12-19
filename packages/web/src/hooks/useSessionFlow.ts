import { strategyLabel } from "@boardgames/core/machines/manifest";
import type { GameOutcome } from "@boardgames/core/machines/outcome";
import type { SeatRequest } from "@boardgames/core/machines/seats";
import { roomSeating } from "@boardgames/core/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { GameOverAction } from "../components/game-over/GameOverLayout";
import { useGoBackTo } from "../lib/history-trail";
import { useCurrentUser } from "./useCurrentUser";
import type { GameSource } from "./useGameShell";
import { useGameShell } from "./useGameShell";
import { useSoloGameHistory } from "./useSoloGameHistory";

/** What a game component renders right now. */
export type SessionPhase =
  /** Solo, before a game: the setup screen. */
  | "setup"
  /** A start (solo) or the room's game is on its way. */
  | "waiting"
  | "playing"
  | "finished";

/** Who sits at one seat, as the flow knows it. */
export interface SeatInfo {
  /** A person's room name ("You" in a solo game), or an AI's strategy label. */
  readonly name: string;
  readonly kind: "human" | "ai";
  /**
   * A person's profile picture (for `<Avatar image>`): the room seat's
   * server-served URL, or in a solo game this player's own. `null` for AI
   * seats and people without one.
   */
  readonly image: string | null;
}

/** A solo game's seats (this player holds every human seat) and options. */
export interface SoloStart {
  readonly seats: readonly SeatRequest[];
  readonly config?: unknown;
}

export interface SessionFlow<TView, TAction, TResult, TSetup> {
  readonly source: GameSource;
  readonly phase: SessionPhase;
  /** The live view — or, once the game is over, the last one (for the final board). */
  readonly view: TView | null;
  readonly legalActions: TAction[];
  readonly result: TResult | null;
  /** How the game ended, in the shape every game shares; `null` until it has. */
  readonly outcome: GameOutcome | null;
  /** The seat this player plays. */
  readonly seat: number;
  readonly activePlayer: number;
  readonly isMyTurn: boolean;
  readonly isAiThinking: boolean;
  readonly error: string | null;
  /** Forget the last rule-rejection, so the next one shows even if worded the same. */
  readonly clearError: () => void;
  /**
   * Who sits at each seat: people by their room name (or "You" in a solo
   * game), AI seats by their strategy's label. Follows the room's seat order,
   * so a swapped Pilot/Co-Pilot is named right.
   */
  readonly seats: readonly SeatInfo[];
  /** `seats`' names, by seat. */
  readonly seatNames: readonly string[];
  /** Solo: start a game from the setup screen's choice (remembered for Play Again). */
  readonly start: (setup: TSetup) => void;
  /** Solo: the same setup again; `null` in rooms or before a first game. */
  readonly playAgain: (() => void) | null;
  /** Solo: back to the setup screen; `null` in rooms. */
  readonly changeSetup: (() => void) | null;
  /** Leave the game (solo or room) for the game's menu. */
  readonly backToMenu: () => void;
  /** Open the finished game's replay; `null` when the game has no viewer or no saved replay. */
  readonly viewReplay: (() => void) | null;
  /**
   * The game-over buttons, the same in every game: solo — Play Again, Change
   * Setup; room host — Rematch (and the game's `rematchRotations`), Back to
   * Menu; room guest — Back to Menu; both — View replay when there is one.
   */
  readonly endActions: readonly GameOverAction[];
  /** A room guest at a finished game: the host decides whether there is another. */
  readonly waitingForHost: boolean;
  /**
   * The player is looking back at an earlier position (the phone bar's ‹):
   * `view` is that position, `legalActions` is empty and `sendAction` sends
   * nothing — it brings the player back to live, where they can act on what
   * is really on the table (a silent no-op read as a hung game, 2026-12-14).
   * A game that animates the change between views should skip the motion
   * while this is set.
   */
  readonly lookingBack: boolean;
  /**
   * Play one of `legalActions`. `seat` claims one of this player's human seats
   * in a solo game where they hold several (Pandemic's roles); rooms ignore it.
   */
  readonly sendAction: (action: TAction, seat?: number) => void;
}

export interface SessionFlowOptions<TSetup> {
  /**
   * Turn the game's setup-screen choice into seats and options. Omit for games
   * with no solo server game (Set and Quiztopia solo are local trainers).
   */
  readonly toSoloStart?: (setup: TSetup) => SoloStart;
  /**
   * A solo game with nothing to set up (Parks: one AI, no options): the start
   * it always makes. It begins at once and offers no "Change Setup".
   */
  readonly autoStart?: () => SoloStart;
  /**
   * Solo: other ways to play again after a game, each a changed setup (chess:
   * "Play as Black"). They follow Play Again among the game-over buttons.
   */
  readonly soloRematches?: (
    setup: TSetup,
    start: SoloStart,
  ) => readonly { readonly label: string; readonly setup: TSetup }[];
}

/**
 * The session flow every game component shares: solo setup → waiting → play →
 * finished, the same for a room (without the setup). Games render per phase
 * and never touch the transport, the seat mapping or the navigation.
 */
export function useSessionFlow<TView, TAction, TResult, TSetup = never>(
  source: GameSource,
  { toSoloStart, autoStart, soloRematches }: SessionFlowOptions<TSetup> = {},
): SessionFlow<TView, TAction, TResult, TSetup> {
  const navigate = useNavigate();
  const goBackTo = useGoBackTo();
  const {
    def,
    game,
    mp,
    lookBack,
    chrome,
    replay: shellReplay,
  } = useGameShell<TView, TAction, TResult>();
  const myImage = useCurrentUser().user?.image ?? null;
  const active = source === "mp" ? mp : game;

  // How the game on now was started — kept by the shell (`useRemoteGame`), so
  // a game left for the menu and reopened, or resumed after a reload, is named
  // and replayed the same.
  const lastStart: SoloStart | null = game.currentStart;
  // The setup behind it: Play Again re-runs it, so a random choice is drawn again.
  const [lastSetup, setLastSetup] = useState<{ value: TSetup } | null>(null);
  // The error showing when a start was sent — a start is in flight until the
  // game arrives or a *new* error (the server refusing it) replaces that one.
  const [starting, setStarting] = useState<{ errorBefore: string | null } | null>(null);
  useEffect(() => {
    if (starting && (game.view !== null || game.error !== starting.errorBefore)) setStarting(null);
  }, [starting, game.view, game.error]);

  // Keep the last view so a finished game can still show its final board.
  const lastView = useRef<TView | null>(null);
  if (active.view !== null) lastView.current = active.view;

  const launch = useCallback(
    (soloStart: SoloStart) => {
      setStarting({ errorBefore: game.error });
      lastView.current = null;
      // Play Again: close the finished game first, so the board goes straight
      // to loading instead of showing the old result until the new one lands
      // (and the server isn't left holding it).
      game.reset();
      game.start(soloStart.seats, soloStart.config);
    },
    [game.error, game.reset, game.start],
  );

  const changeSetup = useCallback(() => {
    lastView.current = null;
    game.reset();
  }, [game.reset]);

  // A solo game is one history entry above its setup screen: Back returns there.
  const gameHistory = useSoloGameHistory(source === "solo" && !autoStart, changeSetup);

  const start = useCallback(
    (setup: TSetup) => {
      if (!toSoloStart) throw new Error(`${def.slug} has no solo game to start`);
      gameHistory.enterGame();
      setLastSetup({ value: setup });
      launch(toSoloStart(setup));
    },
    [toSoloStart, def.slug, launch, gameHistory.enterGame],
  );

  const backToMenu = useCallback(() => {
    if (source === "mp") mp.reset();
    else game.reset();
    // Back to the menu entry already behind this one, not a new one on top.
    goBackTo(`/play/${def.slug}`);
  }, [source, mp.reset, game.reset, def.slug, goBackTo]);

  const seats = useMemo((): SeatInfo[] => {
    if (shellReplay) return [...shellReplay.seats];
    const ai = (strategy: string | undefined): SeatInfo => {
      const label = def.manifest ? strategyLabel(def.manifest, strategy) : undefined;
      return { name: label ? `${label} (AI)` : "AI", kind: "ai", image: null };
    };
    if (source === "mp") {
      const room = mp.roomState;
      if (!room) return [];
      return roomSeating(room.slots, room.seatOrder).map((slotIndex) => {
        const slot = room.slots[slotIndex];
        return slot?.kind === "ai"
          ? ai(slot.aiStrategy)
          : { name: slot?.playerName ?? "Player", kind: "human", image: slot?.avatarUrl ?? null };
      });
    }
    return (lastStart?.seats ?? []).map((seat) =>
      seat.kind === "ai" ? ai(seat.strategy) : { name: "You", kind: "human", image: myImage },
    );
  }, [shellReplay, source, mp.roomState, lastStart, def.manifest, myImage]);
  const seatNames = useMemo(() => seats.map((s) => s.name), [seats]);

  const autoStartNow =
    autoStart !== undefined &&
    source === "solo" &&
    starting === null &&
    !game.resuming &&
    game.view === null &&
    game.result === null;
  useEffect(() => {
    if (autoStartNow && autoStart) launch(autoStart());
  }, [autoStartNow, autoStart, launch]);

  const phase: SessionPhase =
    active.result !== null
      ? "finished"
      : active.view !== null
        ? "playing"
        : source === "solo" && starting === null && !autoStart && !game.resuming
          ? "setup"
          : "waiting";

  const viewReplay =
    phase === "finished" && active.replayId !== null && def.replayComponent
      ? () => navigate(`/play/${def.slug}/match-history/${active.replayId}`)
      : null;

  const replay = (setup: TSetup) => {
    if (!toSoloStart) return;
    setLastSetup({ value: setup });
    launch(toSoloStart(setup));
  };
  const playAgain =
    source !== "solo" || !lastStart
      ? null
      : lastSetup && toSoloStart
        ? () => replay(lastSetup.value)
        : () => launch(lastStart);
  const rematches =
    source === "solo" && lastSetup && lastStart && soloRematches
      ? soloRematches(lastSetup.value, lastStart).map((r) => ({
          kind: "rotate" as const,
          label: r.label,
          variant: "secondary" as const,
          onClick: () => replay(r.setup),
        }))
      : [];
  const endActions: GameOverAction[] = [
    ...(source === "solo"
      ? [
          ...(playAgain
            ? [
                {
                  kind: "play-again" as const,
                  label: "Play Again",
                  variant: "primary" as const,
                  onClick: playAgain,
                },
              ]
            : []),
          ...rematches,
          ...(autoStart
            ? [
                {
                  kind: "back-to-menu" as const,
                  label: "Back to Menu",
                  variant: "secondary" as const,
                  onClick: backToMenu,
                },
              ]
            : [
                {
                  kind: "change-setup" as const,
                  label: "Change Setup",
                  variant: "secondary" as const,
                  onClick: gameHistory.exitGame,
                },
              ]),
        ]
      : mp.isHost
        ? [
            {
              kind: "rematch" as const,
              label: "Rematch",
              variant: "primary" as const,
              onClick: () => mp.rematchRoom(0),
            },
            ...(def.kind === "playable" ? (def.rematchRotations ?? []) : []).map((r) => ({
              kind: "rotate" as const,
              label: r.label,
              variant: "secondary" as const,
              onClick: () => mp.rematchRoom(r.by),
            })),
            {
              kind: "back-to-menu" as const,
              label: "Back to Menu",
              variant: "secondary" as const,
              onClick: backToMenu,
            },
          ]
        : [
            {
              kind: "back-to-menu" as const,
              label: "Back to Menu",
              variant: "primary" as const,
              onClick: backToMenu,
            },
          ]),
    ...(viewReplay
      ? [
          {
            kind: "view-replay" as const,
            label: "View Replay",
            variant: "secondary" as const,
            onClick: viewReplay,
          },
        ]
      : []),
  ];

  // The phone menu's game-over group.
  useEffect(() => {
    chrome.set({ endActions: phase === "finished" ? endActions : [] });
  });
  useEffect(() => () => chrome.set({ endActions: [] }), [chrome]);

  const lookingBack = lookBack.lookingBack && (phase === "playing" || phase === "finished");
  const send: (action: TAction, seat?: number) => void =
    source === "mp" ? (action) => mp.send(action) : game.send;

  return {
    source,
    phase,
    view: lookingBack ? (lookBack.pastView as TView) : (active.view ?? lastView.current),
    legalActions: lookingBack ? [] : active.legalActions,
    result: active.result,
    outcome: active.outcome,
    seat: active.playerIndex,
    activePlayer: active.activePlayer,
    isMyTurn: lookingBack ? false : active.isMyTurn,
    isAiThinking: active.isAiThinking,
    error: active.error,
    clearError: active.clearError,
    seats,
    seatNames,
    start,
    playAgain,
    changeSetup: source === "solo" && !autoStart ? gameHistory.exitGame : null,
    backToMenu,
    viewReplay,
    endActions,
    waitingForHost: source === "mp" && phase === "finished" && !mp.isHost,
    lookingBack,
    sendAction: lookingBack ? () => lookBack.nav.go(lookBack.nav.count) : send,
  };
}

/** One person against `seats − 1` copies of one AI — most games' solo table. */
export function againstAi(seats: number, strategy: string): SeatRequest[] {
  return [
    { kind: "human" },
    ...Array.from({ length: seats - 1 }, (): SeatRequest => ({ kind: "ai", strategy })),
  ];
}

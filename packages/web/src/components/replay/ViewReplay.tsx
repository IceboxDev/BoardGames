import { strategyLabel } from "@boardgames/core/machines/manifest";
import type { MatchSummary } from "@boardgames/core/protocol";
import { useEffect, useMemo, useState } from "react";
import { GameShellOverride, type GameShellValue, useGameShell } from "../../hooks/useGameShell";
import type { RemoteGameState } from "../../hooks/useRemoteGame";
import { createGameChromeStore } from "../game-layout/game-chrome";
import type { MoveNav } from "../game-layout/move-nav";
import { Button } from "../ui/Button";
import { ErrorAlert } from "../ui/ErrorAlert";

// ── ViewReplay ───────────────────────────────────────────────────────────
//
// A saved game, step by step, through the game's OWN board: the game's core
// rebuilds what one seat saw after every move (its `replayViews`), and this
// hands those views to the game's component as if they were arriving live —
// a shell whose `game.view` is the position on screen, with no legal actions
// and a send that does nothing. The board, rails and phone bar are exactly
// the live game's; GameScreen shows the review bar (☰ · Analysis · ▶ · ‹ · ›)
// with "Back to history" in ☰, and ←/→ step on a keyboard.
//
// A game gets a replay from this with one function in core and a two-line
// replay component — no replay UI of its own.

/** Autoplay: one position this long. */
const PLAY_STEP_MS = 900;

export function ViewReplay({
  views,
  seat,
  match,
  onBack,
  emptyMessage = "This game was saved before step-by-step replays were recorded.",
}: {
  /** What `seat` saw after each move, first to last; null when the log can't be rebuilt. */
  views: readonly unknown[] | null;
  seat: number;
  match?: MatchSummary;
  onBack?: () => void;
  emptyMessage?: string;
}) {
  const shell = useGameShell();
  const count = Math.max(0, (views?.length ?? 1) - 1);
  const [index, setIndex] = useState(count);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    if (index >= count) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setIndex((i) => Math.min(count, i + 1)), PLAY_STEP_MS);
    return () => clearTimeout(t);
  }, [playing, index, count]);

  // ←/→ on a keyboard, as every other replay.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      else if (e.key === "ArrowRight") setIndex((i) => Math.min(count, i + 1));
      else if (e.key === "Home") setIndex(0);
      else if (e.key === "End") setIndex(count);
      else return;
      // A step the player asks for stops autoplay, or its next step would undo it.
      setPlaying(false);
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count]);

  const [chrome] = useState(createGameChromeStore);
  const manifest = shell.def.manifest;
  const seats = useMemo(
    () =>
      (match?.seats ?? []).map((s) =>
        s.kind === "ai"
          ? {
              name: `${(manifest && strategyLabel(manifest, s.strategy ?? undefined)) || "AI"} (AI)`,
              kind: "ai" as const,
              image: null,
            }
          : {
              name: s.isViewer ? "You" : (s.name ?? "Player"),
              kind: "human" as const,
              image: null,
            },
      ),
    [match, manifest],
  );

  const view = views?.[index] ?? null;
  const value = useMemo((): GameShellValue<unknown, unknown, unknown> => {
    const nav: MoveNav = {
      index,
      count,
      step: (by) => {
        setPlaying(false);
        setIndex((i) => Math.min(count, Math.max(0, i + by)));
      },
      go: (i) => {
        setPlaying(false);
        setIndex(Math.min(count, Math.max(0, i)));
      },
      playing,
      togglePlay: () => {
        if (playing) setPlaying(false);
        else {
          if (index >= count) setIndex(0);
          setPlaying(true);
        }
      },
      disabled: count === 0,
    };
    const game: RemoteGameState<unknown, unknown, unknown> = {
      currentStart: null,
      view,
      legalActions: [],
      phase: "playing",
      activePlayer: -1,
      playerIndex: seat,
      isMyTurn: false,
      result: null,
      outcome: null,
      replayId: null,
      status: "connected",
      isConnected: true,
      isAiThinking: false,
      error: null,
      clearError: () => {},
      connectionError: null,
      resuming: false,
      resumedStart: null,
      send: () => {},
      start: () => {},
      reset: () => {},
    };
    return {
      ...shell,
      game,
      lookBack: { nav, lookingBack: false, pastView: null },
      chrome,
      replay: { seats, onBack: onBack ?? null },
    };
  }, [shell, view, seat, index, count, playing, chrome, seats, onBack]);

  if (!views || views.length === 0) {
    return (
      <div className="mx-auto flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <ErrorAlert message={emptyMessage} />
        {onBack && (
          <Button variant="secondary" size="sm" onClick={onBack}>
            Back to history
          </Button>
        )}
      </div>
    );
  }

  const Component = shell.def.component;
  return (
    <GameShellOverride value={value}>
      <Component source="solo" />
    </GameShellOverride>
  );
}

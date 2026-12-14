import type { Action, Connect4PlayerView } from "@boardgames/core/games/connect-4/types";
import { useMemo } from "react";
import { ActionLog } from "../../../components/action-log";
import { GameScreen } from "../../../components/game-layout";
import { useMuted } from "../../../lib/sound/useMuted";
import { mapConnect4Log } from "../log-mapper";
import { CONNECT4_MUTE_KEY } from "../logic/sound";
import { colourName, endWords, namesByColour, seatName } from "../logic/text";
import { useAssists } from "../logic/useAssists";
import { useBackgroundAnalysis } from "../logic/useBackgroundAnalysis";
import { useBoardHotkeys } from "../logic/useBoardHotkeys";
import { useConnect4Controls } from "../logic/useConnect4Controls";
import { useMoveSender } from "../logic/useMoveSender";
import { useMoveSounds } from "../logic/useMoveSounds";
import { ActionBar, ChoiceNotice } from "./ActionBar";
import Connect4Board from "./board/Connect4Board";
import { colourInk } from "./board/palette";
import { EvalBar } from "./EvalBar";
import { PlayersPanel } from "./PlayersPanel";

interface Props {
  view: Connect4PlayerView;
  legal: readonly Action[];
  /** The viewer's seat, or null for a spectator. */
  seat: number | null;
  names: readonly string[];
  isAiThinking: boolean;
  send: (action: Action) => void;
  /** The shell's look-back is on: a past position, so no drop sounds and scrub-speed motion. */
  lookingBack?: boolean;
}

/** One line over the board: whose move, or how the game just ended. */
function statusLine(
  view: Connect4PlayerView,
  seat: number | null,
  names: readonly string[],
  thinking: boolean,
): string {
  if (view.phase !== "playing") {
    const last = view.games.at(-1);
    if (!last) return "";
    const { status } = endWords(last, names);
    return view.phase === "between-games" ? `${status} · next game starts shortly` : status;
  }
  const name = seatName(view.currentPlayer, names);
  const mine = seat === view.currentPlayer;
  if (view.openingStage === "placing") {
    const disc = `${colourName(view.toMove)} disc ${view.moves.length + 1} of 3`;
    return mine ? `Place the opening — ${disc}` : `${name} places the opening — ${disc}`;
  }
  if (view.openingStage === "choose") {
    if (mine) return "Keep your colour, or switch?";
    return thinking ? `${name} is choosing a colour…` : `${name} chooses a colour`;
  }
  if (mine) return "Your move";
  return thinking ? `${name} is thinking…` : `${name} to move`;
}

export default function GameBoard({
  view,
  legal,
  seat,
  names,
  isAiThinking,
  send,
  lookingBack = false,
}: Props) {
  const [muted, toggleMuted] = useMuted(CONNECT4_MUTE_KEY);
  useMoveSounds(view, muted || lookingBack);
  useBackgroundAnalysis(view);

  const mover = useMoveSender(legal, send, `${view.gameIndex}:${view.moves.length}`);
  const droppable = useMemo(
    () => (mover.pending ? [] : legal.flatMap((a) => (a.type === "drop" ? [a.column] : []))),
    [legal, mover.pending],
  );
  const poppable = useMemo(
    () => (mover.pending ? [] : legal.flatMap((a) => (a.type === "pop" ? [a.column] : []))),
    [legal, mover.pending],
  );
  const myTurn = droppable.length + poppable.length > 0;

  const assists = useAssists(view, myTurn);
  const focus = useBoardHotkeys({
    cols: view.cols,
    myTurn,
    drop: mover.drop,
    pop: mover.pop,
    hint: assists.requestHint,
    toggleEval: assists.evalAvailable ? assists.toggleEval : null,
  });

  const controls = useConnect4Controls({
    legal,
    send,
    assists,
    muted,
    onToggleMute: toggleMuted,
    chooserColour:
      view.openingStage === "choose" && seat === view.currentPlayer
        ? view.seatColour[view.currentPlayer]
        : null,
  });
  const colourNames = useMemo(
    () => namesByColour(names, view.seatColour),
    [names, view.seatColour],
  );

  const playing = view.phase === "playing";
  return (
    <GameScreen
      leftSidebarLabel="Players"
      leftSidebar={
        <PlayersPanel view={view} seat={seat} names={names} aiThinking={isAiThinking}>
          {assists.evalOn && (
            <EvalBar
              state={assists.evaluation}
              toMove={view.toMove}
              names={colourNames}
              board={view}
              reach={assists.reach}
            />
          )}
        </PlayersPanel>
      }
      sidebar={
        <ActionLog
          blocks={mapConnect4Log(
            view.games,
            {
              moves: view.moves,
              inProgress: playing,
              decision: view.decision,
              firstPlayer: view.firstPlayer,
            },
            names,
          )}
          emptyMessage="No moves yet"
        />
      }
      actionBar={<ActionBar controls={controls} />}
      notice={controls.choice ? <ChoiceNotice controls={controls} /> : null}
      menu={controls.menu}
    >
      {controls.confirmDialog}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2">
        <p
          className="text-center text-sm font-semibold text-fg-primary"
          aria-live="polite"
          style={playing ? { color: colourInk(view.toMove) } : undefined}
        >
          {statusLine(view, seat, names, isAiThinking)}
        </p>
        <Connect4Board
          className="min-h-0 w-full flex-1"
          motionMode={lookingBack ? "analysis" : "live"}
          cols={view.cols}
          rows={view.rows}
          popOut={view.config.popOut}
          gameIndex={view.gameIndex}
          moves={view.moves}
          winningCells={playing ? [] : view.winningCells}
          toMove={view.toMove}
          droppable={droppable}
          poppable={poppable}
          onDrop={mover.drop}
          onPop={mover.pop}
          highlight={assists.hint.flatMap((m) => (m.type === "drop" ? [m.column] : []))}
          highlightPops={assists.hint.flatMap((m) => (m.type === "pop" ? [m.column] : []))}
          focusColumn={myTurn ? focus : null}
        />
      </div>
    </GameScreen>
  );
}

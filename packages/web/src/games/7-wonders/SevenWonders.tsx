import type {
  SevenWondersPlayerView,
  SevenWondersResult,
} from "@boardgames/core/games/7-wonders/machine";
import type { SevenWondersAction } from "@boardgames/core/games/7-wonders/types";

import { MotionConfig } from "framer-motion";
import { useCallback, useState } from "react";
import { BoardFallback } from "../../components/RouteFallback";
import { useGameShell } from "../../hooks/useGameShell";
import { againstAi, type SoloStart, useSessionFlow } from "../../hooks/useSessionFlow";
import type { GameComponentProps } from "../types";
import GameBoard from "./components/GameBoard";
import GameOverScreen from "./components/GameOverScreen";
import LostGameModal from "./components/LostGameModal";
import SetupScreen, { type SevenWondersSetup } from "./components/SetupScreen";
import SidePicker from "./components/SidePicker";
import { toConfig } from "./logic/options";

/** Every action this game sends: a move, taking back an unrevealed pick, or a hand-over. */
type SevenWondersWireAction =
  | SevenWondersAction
  | { type: "unselect" }
  | { type: "hand-over"; seat: number };

/** An engine move (the legal actions are only ever these). */
const isMove = (a: SevenWondersWireAction): a is SevenWondersAction =>
  a.type !== "unselect" && a.type !== "hand-over";

// The setup's options travel as the start's config (`logic/options.ts`).
const toSoloStart = ({ playerCount, strategy, options }: SevenWondersSetup): SoloStart => ({
  seats: againstAi(playerCount, strategy),
  config: toConfig(options),
});

export default function SevenWonders({ source }: GameComponentProps) {
  const flow = useSessionFlow<
    SevenWondersPlayerView,
    SevenWondersWireAction,
    SevenWondersResult,
    SevenWondersSetup
  >(source, { toSoloStart });
  // A Match History replay: past positions only, nothing to choose or pay.
  const replaying = useGameShell().replay !== undefined;
  // At the end the last war plays out on the board, then the results open by
  // themselves (once); from there the final board is one button away.
  const [showResults, setShowResults] = useState(false);
  const [resultsSeen, setResultsSeen] = useState(false);
  const openResults = useCallback(() => {
    setShowResults(true);
    setResultsSeen(true);
  }, []);

  if (flow.phase === "setup") {
    return (
      <SetupScreen
        onStart={(setup) => {
          setShowResults(false);
          setResultsSeen(false);
          flow.start(setup);
        }}
      />
    );
  }
  if (!flow.view) return <BoardFallback />;

  if (flow.phase === "finished" && flow.result) {
    if (showResults) {
      return (
        <GameOverScreen
          result={flow.result}
          view={flow.view}
          myIndex={flow.seat}
          seatNames={flow.seatNames}
          actions={[
            ...flow.endActions.map((a) => ({
              ...a,
              onClick: () => {
                setShowResults(false);
                setResultsSeen(false);
                a.onClick();
              },
            })),
            {
              label: "Final board",
              variant: "secondary" as const,
              onClick: () => setShowResults(false),
            },
          ]}
        />
      );
    }
    return (
      <GameBoard
        view={flow.view}
        myIndex={flow.seat}
        seatNames={flow.seatNames}
        legalActions={[]}
        onAction={flow.sendAction}
        isGameOver
        onShowResults={openResults}
        autoShowResults={!resultsSeen}
      />
    );
  }

  return (
    // Looking back: a card built, a deck turned, steps in place instead of moving.
    <MotionConfig reducedMotion={flow.lookingBack ? "always" : "user"}>
      <GameBoard
        view={flow.view}
        myIndex={flow.seat}
        seatNames={flow.seatNames}
        legalActions={flow.legalActions.filter(isMove)}
        onAction={flow.sendAction}
        onTakeBack={() => flow.sendAction({ type: "unselect" })}
        onHandOver={(seat) => flow.sendAction({ type: "hand-over", seat })}
        lookingBack={flow.lookingBack || replaying}
      />
      {/* Before Age I: the side choice, over the game itself. */}
      {flow.view.phase === "choosing-sides" && !flow.lookingBack && !replaying && (
        <SidePicker
          view={flow.view}
          myIndex={flow.seat}
          seatNames={flow.seatNames}
          onAction={flow.sendAction}
        />
      )}
      {flow.error === SESSION_GONE && (
        <LostGameModal
          onPlayAgain={flow.playAgain}
          onChangeSetup={flow.changeSetup}
          onMenu={flow.backToMenu}
        />
      )}
    </MotionConfig>
  );
}

/** What the server answers a move for a game it no longer holds. */
const SESSION_GONE = "Session not found";

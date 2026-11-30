import type { ReactNode } from "react";
import { GameActionBar, SoundToggle } from "../../../components/game-layout";
import { FlagIcon, GaugeIcon, LightbulbIcon } from "../../../components/icons";
import { Button } from "../../../components/ui";
import type { Connect4Controls } from "../logic/useConnect4Controls";

interface Props {
  controls: Connect4Controls;
  extra?: ReactNode;
}

/**
 * The bar under the board (wide screens; phones get the same controls in the
 * ☰ menu). Buttons only — what you can do right now; whose turn it is shows
 * in the players rail and on the board, guidance in tooltips.
 */
export function ActionBar({ controls, extra }: Props) {
  const { send, assists, muted, onToggleMute, resign, next, onResign } = controls;
  return (
    <GameActionBar
      start={
        <>
          <SoundToggle muted={muted} onToggle={onToggleMute} />
          {assists.evalAvailable && (
            <Button
              size="xs"
              variant="ghost"
              onClick={assists.toggleEval}
              aria-pressed={assists.evalOn}
              title="Show the solver's verdict on the position (E)"
            >
              <GaugeIcon className="h-3.5 w-3.5" />
              {assists.evalOn ? "Eval on" : "Eval"}
            </Button>
          )}
        </>
      }
      end={
        <>
          {extra}
          {resign && (
            <Button size="xs" variant="ghost" onClick={onResign} title="Give up this game">
              <FlagIcon />
              Resign
            </Button>
          )}
        </>
      }
    >
      {next && (
        <Button
          size="xs"
          variant="primary"
          onClick={() => send(next)}
          title="Start the next game now"
        >
          Next game
        </Button>
      )}
      {assists.requestHint && (
        <Button
          size="xs"
          variant="tinted"
          tone="emerald"
          onClick={assists.requestHint}
          loading={assists.hintBusy}
          title="Light up the best column (H)"
        >
          <LightbulbIcon className="h-3.5 w-3.5" />
          Hint
        </Button>
      )}
    </GameActionBar>
  );
}

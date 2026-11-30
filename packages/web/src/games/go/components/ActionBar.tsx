import { GameActionBar } from "../../../components/game-layout";
import { Button, Surface } from "../../../components/ui";
import { type GoControls, resumeTitle, undoTitle } from "../logic/useGoControls";

const passTitle = (passEnds: boolean) =>
  passEnds
    ? "Your opponent passed — passing too ends the game and starts counting"
    : "Pass your turn (two passes in a row end the game)";

/**
 * The bar under the board (wide screens). Buttons and nothing else: whose
 * move it is shows in the player rail; what a button does lives in its tooltip.
 */
export default function ActionBar({ controls }: { readonly controls: GoControls }) {
  const { view, vsAi, send, pass, undo, allow, refuse, accept, resume, resign, passEnds } =
    controls;
  return (
    <GameActionBar
      start={
        undo && (
          <Button size="xs" variant="secondary" onClick={() => send(undo)} title={undoTitle(vsAi)}>
            ↶ {vsAi ? "Undo" : "Ask to undo"}
          </Button>
        )
      }
      end={
        resign && (
          <Button size="xs" variant="ghost" onClick={controls.onResign} title="Concede the game">
            Resign
          </Button>
        )
      }
    >
      {allow && refuse && (
        <>
          <Button
            size="xs"
            variant="primary"
            onClick={() => send(allow)}
            title="Let your opponent take back their last move"
          >
            Allow undo
          </Button>
          <Button
            size="xs"
            variant="secondary"
            onClick={() => send(refuse)}
            title="Keep the move on the board"
          >
            Refuse
          </Button>
        </>
      )}
      {pass && (
        <Button
          size="xs"
          variant={passEnds ? "primary" : "secondary"}
          onClick={() => send(pass)}
          title={passTitle(passEnds)}
        >
          Pass
        </Button>
      )}
      {accept && (
        <Button
          size="xs"
          variant="primary"
          onClick={() => send(accept)}
          title="Agree to the marked dead stones and count"
        >
          Accept score
        </Button>
      )}
      {resume && (
        <Button
          size="xs"
          variant="secondary"
          onClick={() => send(resume)}
          title={resumeTitle(view)}
        >
          Resume play
        </Button>
      )}
    </GameActionBar>
  );
}

/**
 * Phones: the moves to press now (pass, accept the count) and an undo
 * request to answer, above the phone bar. Null when there's none.
 */
export function GoNotice({ controls }: { readonly controls: GoControls }) {
  const { send, pass, allow, refuse, accept, passEnds } = controls;
  if (!pass && !accept && !(allow && refuse)) return null;
  return (
    <Surface
      variant="raised"
      padding="sm"
      className="flex flex-wrap items-center justify-center gap-2 whitespace-nowrap"
    >
      {allow && refuse && (
        <>
          <Button size="xs" variant="primary" onClick={() => send(allow)}>
            Allow undo
          </Button>
          <Button size="xs" variant="secondary" onClick={() => send(refuse)}>
            Refuse undo
          </Button>
        </>
      )}
      {pass && (
        <Button size="xs" variant={passEnds ? "primary" : "secondary"} onClick={() => send(pass)}>
          {passEnds ? "Pass — end the game" : "Pass"}
        </Button>
      )}
      {accept && (
        <Button size="xs" variant="primary" onClick={() => send(accept)}>
          Accept score
        </Button>
      )}
    </Surface>
  );
}

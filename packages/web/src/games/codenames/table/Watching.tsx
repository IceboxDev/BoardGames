import type { ReactNode } from "react";
import { LastTurnLine } from "./LastTurnLine";
import { ThinkingLine } from "./TableHeader";
import type { LastTurnSummary } from "./table-logic";

// The header's centre while someone else moves, shared by Codenames and Duet:
// the line saying who and what, with the last turn in one line under it for
// whoever looked away.

/** Someone else's move: the line saying so, and what happened on the last turn under it. */
export function Watching({
  last,
  echoesStatus = false,
  children,
}: {
  last: LastTurnSummary | null;
  /**
   * The line only repeats the header's status ("… is thinking"): a phone,
   * which stacks the two, shows the last turn instead.
   */
  echoesStatus?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 max-w-full flex-col items-center gap-1">
      <div className={echoesStatus && last ? "max-sm:hidden" : "contents"}>{children}</div>
      {last && <LastTurnLine last={last} />}
    </div>
  );
}

/**
 * Waiting on a clue: who is thinking of it (an AI "weighing" one), or — back at
 * the table while the AI stand-in finishes the clue it started — that.
 */
export function ClueWait({
  who,
  weighing,
  standInIsMe,
  last,
}: {
  who: string;
  /** An AI is working on it. */
  weighing: boolean;
  /** The viewer's own seat, still played by its stand-in. */
  standInIsMe: boolean;
  last: LastTurnSummary | null;
}) {
  return (
    <Watching last={last} echoesStatus>
      {standInIsMe ? (
        <ThinkingLine who="Your AI stand-in" what="is finishing this clue for you…" />
      ) : (
        <ThinkingLine
          who={who}
          what={weighing ? "is weighing a clue…" : "is thinking of a clue…"}
        />
      )}
    </Watching>
  );
}

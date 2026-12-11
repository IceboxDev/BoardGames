import type { AppealRuling, TurnEnd, TurnRecord } from "@boardgames/core/games/codenames/types";
import type { LogAction, LogBlock } from "../../../components/action-log";
import { clueLogEntry, endLogEntry, type TouchOutcome, touchLogEntry } from "../table";
import { RESULT_TEXT, seatLabel, teamName } from "./labels";

const END_TEXT: Record<TurnEnd, string> = {
  miss: "Turn over",
  limit: "Used every guess",
  stopped: "Stopped guessing",
  assassin: "Hit the assassin",
  won: "Found the last agent",
  "clue-timeout": "Ran out of time for a clue",
  "guess-timeout": "Ran out of time guessing",
};

const RULING_TEXT: Record<AppealRuling, string> = {
  allowed: "allowed",
  refused: "refused",
  unanswered: "no answer — it stands",
  withdrawn: "withdrawn",
};

/**
 * One block per turn, oldest first (ActionLog shows newest first). Clue
 * questions appear only where the view carries them: to the spymasters during
 * play, to everyone after the game.
 */
export function mapCodenamesLog(
  turns: readonly TurnRecord[],
  words: readonly string[],
  names: readonly (string | null)[],
): LogBlock[] {
  return turns.map((turn, t) => {
    const actions: LogAction[] = [];
    (turn.appeals ?? []).forEach((a, i) => {
      actions.push({
        key: `a${i}`,
        icon: "⚖",
        variant: a.ruling === "refused" ? "warning" : "info",
        spans: [
          `${seatLabel(a.by, names)} asked ${seatLabel(a.judge, names)} about `,
          { text: a.word.toUpperCase(), bold: true },
          ` (${a.clash.toUpperCase()} on the table) — ${RULING_TEXT[a.ruling]}`,
        ],
      });
    });
    if (turn.clue) actions.push(clueLogEntry(seatLabel(turn.team, names), turn.clue));
    turn.guesses.forEach((g, i) => {
      const outcome: TouchOutcome =
        g.result === "assassin"
          ? "assassin"
          : g.result === turn.team
            ? "hit"
            : g.result === "bystander"
              ? "bystander"
              : "opponent";
      actions.push(
        touchLogEntry(
          i,
          seatLabel(g.by, names),
          words[g.card] ?? "?",
          outcome,
          RESULT_TEXT[g.result],
        ),
      );
    });
    if (turn.end) actions.push(endLogEntry(END_TEXT[turn.end]));
    return { key: t, label: `Turn ${t + 1} · ${teamName(turn.team)}`, actions };
  });
}

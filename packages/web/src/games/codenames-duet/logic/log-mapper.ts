import type { DuetKeyEntry, DuetTurn } from "@boardgames/core/games/codenames-duet/types";
import type { LogAction, LogBlock } from "../../../components/action-log";
import { clueLogEntry, endLogEntry, type TouchOutcome, touchLogEntry } from "../../codenames/table";
import { sideLabel } from "./labels";
import { END_TEXT } from "./review";

// The history rail: one block per turn, oldest first (ActionLog shows newest first).

const OUTCOME: Record<DuetKeyEntry, TouchOutcome> = {
  agent: "hit",
  bystander: "bystander",
  assassin: "assassin",
};

const RESULT: Record<DuetKeyEntry, string> = {
  agent: "an agent",
  bystander: "a bystander",
  assassin: "an assassin",
};

export function mapDuetLog(
  turns: readonly DuetTurn[],
  words: readonly string[],
  names: readonly (string | null)[],
): LogBlock[] {
  return turns.map((turn, t) => {
    const actions: LogAction[] = [];
    if (turn.clue && turn.giver !== null)
      actions.push(clueLogEntry(sideLabel(turn.giver, names), turn.clue));
    turn.guesses.forEach((g, i) => {
      actions.push(
        touchLogEntry(
          i,
          sideLabel(g.by, names),
          words[g.card] ?? "?",
          OUTCOME[g.result],
          RESULT[g.result],
        ),
      );
    });
    if (turn.end) actions.push(endLogEntry(END_TEXT[turn.end]));
    return { key: t, label: turn.giver === null ? "Sudden death" : `Turn ${t + 1}`, actions };
  });
}

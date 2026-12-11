import { formatClueCount } from "@boardgames/core/games/codenames/clue-rules";
import { TOTAL_AGENTS } from "@boardgames/core/games/codenames-duet/manifest";
import type {
  DuetKeyEntry,
  DuetPlayerView,
  DuetTurnEnd,
  Side,
} from "@boardgames/core/games/codenames-duet/types";
import {
  type AwayNotice,
  awayNoticesOf,
  type LastTurnSummary,
  type ScoreItem,
  type StripClue,
  type TouchMark,
} from "../../codenames/table";
import { sideLabel } from "./labels";

// What the live table derives from a view, for the board's chrome: the clue
// strip (each of your clues with what it still owes), the last turn in one
// line, who is away, and what the game is waiting on this player for. Pure,
// so it is tested on its own.

/** The viewer's own clues for the strip, with what each still owes (its targets not yet found). */
export function duetStripClues(view: DuetPlayerView): StripClue[] {
  if (view.seat !== 0 && view.seat !== 1) return [];
  return view.turns.flatMap((turn, index) => {
    if (turn.giver !== view.seat || !turn.clue) return [];
    const targets = turn.note?.targets ?? [];
    return [
      {
        turn: index,
        word: turn.clue.word,
        count: turn.clue.count,
        found: turn.guesses.filter((g) => g.result === "agent").length,
        pinned: 0,
        owed: targets.length > 0 ? targets.filter((c) => view.cards[c]?.found === false) : null,
      },
    ];
  });
}

const TOUCH_MARK: Record<DuetKeyEntry, TouchMark> = {
  agent: "own",
  bystander: "bystander",
  assassin: "assassin",
};

const NO_TOUCH: Partial<Record<DuetTurnEnd, string>> = {
  "clue-timeout": "ran out of time for a clue",
  "guess-timeout": "ran out of time to guess",
};

/** The last finished turn in one line, for whoever looked away. */
export function duetLastTurn(
  view: DuetPlayerView,
  names: readonly (string | null)[],
): LastTurnSummary | null {
  for (let i = view.turns.length - 1; i >= 0; i--) {
    const turn = view.turns[i];
    if (!turn || turn.end === null) continue;
    return {
      who: turn.giver === null ? "Sudden death" : sideLabel(turn.giver, names),
      tone: turn.giver === null ? "ink" : "green",
      clue: turn.clue,
      touches: turn.guesses.map((g) => ({
        word: view.cards[g.card]?.word ?? "?",
        mark: TOUCH_MARK[g.result],
      })),
      idle: NO_TOUCH[turn.end] ?? "touched nothing",
    };
  }
  return null;
}

/** The seat the game is waiting on: the clue-giver, else the one touching cards. */
export function waitedOnSeat(view: DuetPlayerView): Side | null {
  if (view.phase === "clue" || view.phase === "sudden-death") return view.giver;
  if (view.phase === "guessing") return (1 - view.giver) as Side;
  return null;
}

/** The partner gone from the table, once the viewer may (or soon may) hand their seat over. */
export function duetAwayNotices(view: DuetPlayerView): AwayNotice[] {
  return awayNoticesOf(
    view.seats,
    view.seat,
    view.canHandOver,
    (seat) => seat === waitedOnSeat(view),
  );
}

/** What the game is waiting on this player for, for the tab title — or null. */
export function duetAlertLabel(view: DuetPlayerView): string | null {
  if (view.mustGiveClue) return "Your clue";
  if (view.canGuess) {
    if (view.phase === "sudden-death") return "Your pick";
    // The clue itself, so a player in another tab knows what to look for.
    return view.clue
      ? `Your guess: ${view.clue.word.toUpperCase()} ${formatClueCount(view.clue.count)}`
      : "Your guess";
  }
  return null;
}

/** At or below this many tokens the timer is running out: its pill and card turn amber. */
export const LOW_TOKENS = 2;

/** The timer is the thing to watch: in sudden death, or with LOW_TOKENS or fewer left. */
export function timerRunningOut(view: Pick<DuetPlayerView, "phase" | "tokens">): boolean {
  if (view.phase === "sudden-death") return true;
  return view.phase !== "over" && view.tokens <= LOW_TOKENS;
}

/**
 * The score row's pills: the agents still to find (as Codenames counts its
 * race) and the turns left, amber once they are running out.
 */
export function duetScoreItems(view: DuetPlayerView): ScoreItem[] {
  const left = TOTAL_AGENTS - view.agentsFound;
  return [
    {
      key: "agents",
      dotClass: "bg-cn-green",
      name: "Agents",
      nameClass: "text-cn-green",
      value: left,
      title: `${left} of ${TOTAL_AGENTS} agents still to find`,
    },
    {
      key: "turns",
      dotClass: "bg-cn-tan",
      name: view.phase === "sudden-death" ? "Sudden death" : "Turns",
      nameClass: "text-cn-tan",
      value: view.tokens,
      emphasis: timerRunningOut(view) ? "warn" : "plain",
      title:
        view.phase === "sudden-death"
          ? "No turns left: sudden death — any miss loses"
          : `${view.tokens} of ${view.tokensTotal} turns left`,
    },
  ];
}

/** The line under the timer: what a bystander costs now, or how sudden death works. */
export function timerNote(t: {
  suddenDeath: boolean;
  mistakesLeft: number | null;
  mistakesTotal: number | null;
}): string {
  if (t.suddenDeath)
    return "No more clues: take turns picking a card. Any bystander or the assassin loses.";
  if (t.mistakesTotal === null || t.mistakesLeft === null)
    return "Every token is bystander side: each turn costs one.";
  if (t.mistakesLeft === 0) return "No free mistakes left: a bystander now costs two turns.";
  return `${t.mistakesLeft} free ${t.mistakesLeft === 1 ? "mistake" : "mistakes"} left (tan tokens).`;
}

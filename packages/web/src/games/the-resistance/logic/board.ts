import { CHARACTERS } from "@boardgames/core/games/the-resistance/characters";
import { PLOT_CARDS } from "@boardgames/core/games/the-resistance/plot-cards";
import type {
  ResistanceAction,
  ResistancePlayerView,
  Step,
} from "@boardgames/core/games/the-resistance/types";

// What the board says about the table right now, in one line each: the
// status slot above the table never grows or moves.

export type Phase =
  | "reveal"
  | "plot"
  | "propose"
  | "discuss"
  | "vote"
  | "mission"
  | "result"
  | "accuse";

export function phaseOf(step: Step): Phase {
  switch (step.kind) {
    case "propose":
    case "assign":
      return "propose";
    case "plot-give":
    case "plot-resolve":
    case "plot-window":
      return "plot";
    case "discuss":
      return step.topic === "team" ? "discuss" : "result";
    case "vote":
      return "vote";
    case "play":
    case "sergeant":
    case "trapper":
      return "mission";
    case "investigate":
    case "show":
    case "inquire":
      return "result";
    case "early-accuse":
    case "accuse":
    case "assassinate":
      return "accuse";
    case "game-over":
      return "result";
  }
}

const list = (names: readonly string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The status line: who the table waits for, and on what. */
export function statusOf(view: ResistancePlayerView, names: readonly string[]): string {
  const step = view.step;
  const n = (s: number) => names[s] ?? `Player ${s + 1}`;
  const actors = view.actors;
  const mine = actors.includes(view.seat);
  const others = actors.filter((s) => s !== view.seat).map(n);
  const last = view.record.rounds.at(-1)?.proposals.at(-1);
  switch (step.kind) {
    case "propose":
      return mine ? "You lead: pick a team" : `${n(view.leader)} is choosing a team`;
    case "assign":
      return mine
        ? `Give the ${step.token} token`
        : `${n(view.leader)} is giving the ${step.token} token`;
    case "plot-give":
      return mine ? "Deal your plot cards" : `${n(view.leader)} is dealing plot cards`;
    case "plot-resolve":
      return mine
        ? `Resolve ${PLOT_CARDS[step.card].label}`
        : `${n(step.seat)} is using ${PLOT_CARDS[step.card].label}`;
    case "plot-window":
      return mine
        ? `Use ${PLOT_CARDS[step.card].label}?`
        : `${list(actors.map(n))} may use ${PLOT_CARDS[step.card].label}`;
    case "discuss":
      if (step.topic === "team")
        return last
          ? `Talk it over: ${n(last.leader)}'s team of ${last.team.length}`
          : "Talk it over";
      if (step.topic === "assassination") return "The spies confer before the Assassin names one";
      return "The mission is over: talk it over";
    case "vote":
      if (step.early)
        return mine ? "You are an Opinion Maker: vote first" : `${list(actors.map(n))} vote first`;
      return mine
        ? "Vote on the team"
        : `Waiting for ${actors.length} vote${actors.length === 1 ? "" : "s"}`;
    case "play":
      return mine ? "Play your mission card" : `${list(actors.map(n))} on the mission`;
    case "sergeant":
      return mine ? "You are the Sergeant" : `${others[0] ?? "The Sergeant"} may switch a card`;
    case "trapper":
      return mine ? "Set one card aside" : `${n(view.leader)} sets a card aside`;
    case "early-accuse":
    case "accuse":
      return mine ? "Name the Chief" : `${others[0] ?? "A Hunter"} may accuse`;
    case "assassinate":
      return mine ? "Name the Commander" : "The Assassin is choosing";
    case "investigate":
      return mine ? "Investigate a player" : `${n(step.investigator)} investigates`;
    case "show":
      return mine ? "Choose the card you show" : `${n(step.target)} chooses a card to show`;
    case "inquire":
      return mine ? "Use the Inquisitor" : `${others[0] ?? "The Inquisitor"} looks at a loyalty`;
    case "game-over":
      return view.record.winner === "resistance" ? "The Resistance wins" : "The spies win";
  }
}

/** Your character in one line ("Commander — Resistance"). */
export function youLine(view: ResistancePlayerView): string {
  const c = view.character;
  if (!c) return view.role === "spy" ? "Spy" : "Resistance";
  const side = view.role === "spy" ? "Spy" : "Resistance";
  return CHARACTERS[c].label === side || c === "resistance" || c === "spy"
    ? side
    : `${CHARACTERS[c].label} — ${side}`;
}

/** Steps the overlay answers (votes, proposals and discussions have their own controls). */
export function overlayFor(
  view: ResistancePlayerView,
  legal: readonly ResistanceAction[],
): boolean {
  const k = view.step.kind;
  if (legal.length === 0 || k === "propose" || k === "vote" || k === "discuss" || k === "game-over")
    return false;
  return true;
}

// A decision as the bot is asked it: the step and the bot's legal moves,
// turned into a question with labelled options (or, for a proposal, the
// names and team sizes the schema enumerates). Names, never seat numbers.

import { PLOT_CARDS } from "../plot-cards";
import type { ChiefCard, MissionCard } from "../record";
import { teamSizeFor } from "../rules";
import type { ResistanceAction, ResistancePlayerView, Step } from "../types";
import type { Ask, ChoiceOption } from "./types";

const CARD_LABEL: Record<MissionCard, string> = {
  success: "Success",
  fail: "Fail",
  "rogue-success": "Rogue Success",
  reverse: "Reverse",
  "chief-fail": "Chief Fail",
};

const CHIEF_LABEL: Record<ChiefCard, string> = {
  chief: "Chief",
  "resistance-chief": "Resistance Chief",
  "spy-chief": "Spy Chief",
  "not-a-chief": "Not a Chief",
};

export function nameOf(view: Pick<ResistancePlayerView, "record">, seat: number): string {
  return view.record.names?.[seat] ?? `Player ${seat + 1}`;
}

export function namesOf(view: Pick<ResistancePlayerView, "record" | "playerCount">): string[] {
  return Array.from({ length: view.playerCount }, (_, s) => nameOf(view, s));
}

/** One action in words, from the deciding seat's side of the table. */
export function describeAction(view: ResistancePlayerView, a: ResistanceAction): string {
  const n = (s: number) => nameOf(view, s);
  switch (a.type) {
    case "propose":
      return `Propose ${a.team.map(n).join(", ")} for mission ${a.mission + 1}`;
    case "vote":
      return a.approve ? "Approve" : "Reject";
    case "play":
      return `Play ${CARD_LABEL[a.card]}`;
    case "say":
      return `Say "${a.text}"`;
    case "ready":
      return "Ready — nothing to add";
    case "give-plot":
      return `Give ${PLOT_CARDS[a.card].label} to ${n(a.to)}`;
    case "use-plot": {
      const card = PLOT_CARDS[a.card].label;
      if (a.take) return `Use ${card}: take ${PLOT_CARDS[a.take].label} from ${n(a.target ?? -1)}`;
      return a.target === undefined ? `Use ${card}` : `Use ${card} on ${n(a.target)}`;
    }
    case "pass-plot":
      return "Don't use it";
    case "assign":
      return `Give the ${a.token === "watch" ? "Watch" : a.token === "sergeant" ? "Sergeant" : "Investigator"} token to ${n(a.seat)}`;
    case "switch":
      return a.target === null ? "Switch nobody's card" : `Switch ${n(a.target)}'s card`;
    case "set-aside":
      return `Set aside ${n(a.target)}'s card`;
    case "accuse":
      return a.target === null ? "Don't accuse" : `Accuse ${n(a.target)}`;
    case "assassinate":
      return `Assassinate ${n(a.target)}`;
    case "investigate":
      return `Investigate ${n(a.target)}`;
    case "show":
      return `Show "${CHIEF_LABEL[a.card]}"`;
    case "inquire":
      return `Use the Inquisitor on ${n(a.target)}`;
    case "blame":
      return `Reveal as the Deep Agent and blame ${n(a.target)}`;
  }
}

/** What the step asks, in a sentence. */
export function questionOf(view: ResistancePlayerView, step: Step): string {
  const n = (s: number) => nameOf(view, s);
  const last = view.record.rounds.at(-1)?.proposals.at(-1);
  const team = last ? last.team.map(n).join(", ") : "";
  switch (step.kind) {
    case "vote":
      return step.early
        ? `You are an Opinion Maker: vote first, face up, on ${n(view.leader)}'s team (${team}).`
        : `Vote on ${last ? n(last.leader) : "the leader"}'s team for mission ${(last?.mission ?? 0) + 1}: ${team}.`;
    case "play":
      return `You are on the mission (${team}). Choose your mission card in secret.`;
    case "assign":
      return `As leader, give the ${step.token} token.`;
    case "plot-give":
      return "As leader, deal each plot card you drew to a player (not yourself).";
    case "plot-resolve":
      return `Resolve your ${PLOT_CARDS[step.card].label}: ${PLOT_CARDS[step.card].effect}`;
    case "plot-window":
      return `You hold ${PLOT_CARDS[step.card].label} (${PLOT_CARDS[step.card].effect}). Use it now?`;
    case "discuss":
      return "The table is talking. Anything to do before the vote?";
    case "sergeant":
      return "You are the Sergeant: switch one other team member's card (you saw nothing yet), or nobody's.";
    case "trapper":
      return "As leader with the Trapper, look at one team member's card and set it aside (it won't count).";
    case "early-accuse":
      return "The Spy Chief failed the mission: as the Spy Hunter you may reveal and accuse a player of being the Resistance Chief now.";
    case "accuse":
      return step.side === "resistance"
        ? "As the Resistance Hunter: accuse the player you think is the Spy Chief (right = the Resistance wins)."
        : "As the Spy Hunter: accuse the player you think is the Resistance Chief (right = the spies win).";
    case "assassinate":
      return "The Resistance won three missions. As the Assassin, name the Commander.";
    case "investigate":
      return "Investigate one player: they show you a Loyalty card.";
    case "show":
      return `${n(step.investigator)} is investigating you (the Dummy Agent): choose the card you show.`;
    case "inquire":
      return "You hold the Inquisitor: look at one player's loyalty (they take the token).";
    case "propose":
      return "As leader, propose a team.";
    case "game-over":
      return "The game is over.";
  }
}

/** The proposal ask, or a choice among the legal moves. */
export function askFor(view: ResistancePlayerView, legal: readonly ResistanceAction[]): Ask {
  const step = view.step;
  if (step.kind === "propose") {
    const missions = [
      ...new Set(legal.flatMap((a) => (a.type === "propose" ? [a.mission] : []))),
    ].sort((a, b) => a - b);
    return {
      kind: "propose",
      missions: missions.map((mission) => ({
        mission,
        size: teamSizeFor(view.playerCount, mission, view.variants),
      })),
      names: namesOf(view),
    };
  }
  const options: ChoiceOption[] = legal.map((action, i) => ({
    id: String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26)) : ""),
    label: describeAction(view, action),
    action,
  }));
  const secret = step.kind === "vote" || step.kind === "play" || step.kind === "show";
  return { kind: "choose", question: questionOf(view, step), options, canSay: !secret };
}

/** The floor's topic, from the step. */
export function topicOf(view: ResistancePlayerView): string {
  const step = view.step;
  if (step.kind === "discuss") {
    if (step.topic === "team") {
      const last = view.record.rounds.at(-1)?.proposals.at(-1);
      return last
        ? `${nameOf(view, last.leader)}'s proposed team: ${last.team.map((s) => nameOf(view, s)).join(", ")}`
        : "the proposed team";
    }
    if (step.topic === "assassination")
      return "who the Commander is, before the Assassin names one";
    return "the mission that just ended";
  }
  return "the game so far";
}

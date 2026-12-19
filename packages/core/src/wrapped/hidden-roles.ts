// Which side of a social deduction game a member sat on, read from the
// recorded match. Only a record whose teams say which side they are counts: a
// form that tags its members with their side, or one that fixes the team order.

import type { MatchOutcome } from "../protocol/http/history.ts";

/** "alone" = a side that wins by itself, against everyone (Werewolf's Tanner). */
export const HIDDEN_SIDES = ["good", "evil", "alone"] as const;
export type HiddenSide = (typeof HIDDEN_SIDES)[number];

type Team = Extract<MatchOutcome, { kind: "teams" }>["teams"][number];

/** Werewolf drops its empty teams, so the side is the tag on the team's members. */
function taggedSide(team: Team): HiddenSide | null {
  switch ((team.members[0]?.role ?? "").toLowerCase()) {
    case "village":
      return "good";
    case "werewolf":
    case "werewolves":
    case "minion":
      return "evil";
    case "tanner":
      return "alone";
    default:
      return null;
  }
}

/** Clocktower and The Resistance always record good first, then evil. */
const goodThenEvil = (_: Team, index: number): HiddenSide | null =>
  index === 0 ? "good" : index === 1 ? "evil" : null;

/** A new social deduction game joins here once its match form records sides. */
const SIDE_OF_TEAM: Record<string, (team: Team, index: number) => HiddenSide | null> = {
  "blood-on-the-clocktower": goodThenEvil,
  "the-resistance": goodThenEvil,
  "one-night-ultimate-werewolf": taggedSide,
};

/** The side `userId` played on, or null when the record doesn't say. */
export function hiddenSideOf(
  slug: string,
  outcome: MatchOutcome,
  userId: string,
): HiddenSide | null {
  if (outcome.kind !== "teams") return null;
  const index = outcome.teams.findIndex((t) => t.members.some((m) => m.userId === userId));
  return index < 0 ? null : (SIDE_OF_TEAM[slug]?.(outcome.teams[index], index) ?? null);
}

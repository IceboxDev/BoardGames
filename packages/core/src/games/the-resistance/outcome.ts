import type { TeamsOutcome } from "../../machines/outcome";
import type { Role } from "./record";

/** Team 0 = the Resistance, team 1 = the Spies, team 2 = a Rogue who won alone. */
export const TEAM_OF_ROLE: Record<Role, number> = { resistance: 0, spy: 1 };
export const ROGUE_TEAM = 2;

/**
 * Teams by loyalty at the END (a Defector who switched plays for their new
 * side). A Rogue's solo win puts that Rogue alone on the winning team; a
 * Rogue who missed their own goal shares their side's win (partial victory).
 */
export function resistanceOutcome(
  finalRoles: readonly Role[],
  winner: Role,
  rogueWinner: number | null = null,
): TeamsOutcome {
  const teamOf = finalRoles.map((r, seat) => (seat === rogueWinner ? ROGUE_TEAM : TEAM_OF_ROLE[r]));
  return {
    kind: "teams",
    teamOf,
    winningTeam: rogueWinner !== null ? ROGUE_TEAM : TEAM_OF_ROLE[winner],
  };
}

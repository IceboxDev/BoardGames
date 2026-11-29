import type { MatchOutcomeLastStanding } from "@boardgames/core/history/types";

// ── Durak as a recorded match ─────────────────────────────────────────────
//
// In Durak nobody is knocked out: players GO OUT, emptying their hand, and
// the first one out wins; the last one still holding cards is the durak, the
// one loser. Stored on the last-standing shape the way poker's chip standings
// are, so ratings, placements and validation need nothing of their own:
//
//   went out k-th  → survivor with `survivorRank: k` (rank 1 alone wins)
//   the durak      → the one eliminated player (`eliminationOrder: 1`), last
//
// A game is complete once everyone but the durak is out.

export const DURAK_SLUG = "durak";

type Player = MatchOutcomeLastStanding["players"][number];

/** The order players went out in (ids, first out first). */
export function durakOutOrder(players: readonly Player[]): string[] {
  return players
    .filter((p) => p.survivorRank !== undefined)
    .sort((a, b) => (a.survivorRank ?? 0) - (b.survivorRank ?? 0))
    .map((p) => p.userId);
}

/** Rewrites the players for a finishing order; the last one left is the durak. */
export function withDurakOutOrder(
  players: readonly Player[],
  outOrder: readonly string[],
): Player[] {
  const rank = new Map(outOrder.map((id, i) => [id, i + 1] as const));
  const done = players.length >= 2 && outOrder.length === players.length - 1;
  return players.map(({ eliminationOrder: _e, survivorRank: _s, ...p }) => {
    const r = rank.get(p.userId);
    if (r !== undefined) return { ...p, survivorRank: r };
    return done ? { ...p, eliminationOrder: 1 } : p;
  });
}

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** How a player finished, for match cards and standings ("1st out", "Durak"). */
export function durakNote(p: Player): string | null {
  if (p.eliminationOrder !== undefined) return "Durak";
  return p.survivorRank === undefined ? null : `${ordinal(p.survivorRank)} out`;
}

/** Why a Durak result can't be saved yet, or null. */
export function describeDurakError(outcome: MatchOutcomeLastStanding): string | null {
  if (outcome.players.length < 2) return "Add at least two players";
  const out = durakOutOrder(outcome.players).length;
  if (out < outcome.players.length - 1) return "Mark players out until only the durak is left";
  return null;
}

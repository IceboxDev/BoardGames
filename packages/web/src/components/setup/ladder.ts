// ── Ladder colours ───────────────────────────────────────────────────────
//
// A briefing's level row (the AI ladder, a co-op game's difficulties) is
// coloured by POSITION, the same in every game: the first card green, the
// second amber, the third rose. A player learns "the third card is the
// hardest" once, not per game. The tier word (Medium, Hard, Master…) stays as
// the card's label; it no longer picks the colour, so two tiers of one
// ladder can never share a colour again (Chess's Medium and Master were both
// yellow under the old per-tier table).
//
// Theme tokens, so a palette preset can retune them.

import type { DifficultyTier } from "@boardgames/core/machines/manifest";
import { TONE_COLOR } from "../ui/tones";

export type { DifficultyTier };

const RUNGS = [
  TONE_COLOR.emerald,
  TONE_COLOR.amber,
  TONE_COLOR.rose,
  // Rows longer than three (none today) carry on rather than repeat.
  TONE_COLOR.sky,
  TONE_COLOR.accent,
] as const;

/** The colour of the card at `index` (from 0) in a level row. */
export function rungColor(index: number): string {
  return RUNGS[Math.min(index, RUNGS.length - 1)] ?? TONE_COLOR.accent;
}

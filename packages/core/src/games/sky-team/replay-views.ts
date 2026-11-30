import { z } from "zod";
import { buildPlayerView } from "./player-view";
import type { PlayerIndex, SkyTeamGameState, SkyTeamPlayerView } from "./types";

// ── Step-through replay ──────────────────────────────────────────────────
//
// The log (`buildGameLog`) already keeps the whole state after every step, so
// each step's view is the seat's projection of it. Every saved game steps.

const StateSchema = z.custom<SkyTeamGameState>(
  (v) =>
    typeof v === "object" &&
    v !== null &&
    "unplacedDice" in v &&
    Array.isArray(v.unplacedDice) &&
    "slots" in v &&
    "approach" in v,
);

const LogSchema = z.object({ steps: z.array(z.object({ state: StateSchema })).min(1) });

/** What `seat` saw after every step, first to last, or null for a malformed log. */
export function replayViews(
  log: unknown,
  seat: number,
  _seatCount?: number,
): SkyTeamPlayerView[] | null {
  const parsed = LogSchema.safeParse(log);
  if (!parsed.success) return null;
  const viewer: PlayerIndex = seat === 1 ? 1 : 0;
  try {
    return parsed.data.steps.map((step) => buildPlayerView(step.state, viewer));
  } catch {
    return null;
  }
}

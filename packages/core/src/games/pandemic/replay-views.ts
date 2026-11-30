import { z } from "zod";
import { getPublicView } from "./player-view";
import type { GameState } from "./types";

// ── Step-through replay ──────────────────────────────────────────────────
//
// The log (`buildGameLog`) already keeps the whole state after every step
// (player actions and the automated draw / epidemic / infect / turn steps),
// so each step's view is the viewer's projection of it. Every saved game steps.
// Solo is one person holding every role: the viewer's seat only decides whose
// forecast peek shows.

const StateSchema = z.custom<GameState>(
  (v) =>
    typeof v === "object" &&
    v !== null &&
    "players" in v &&
    Array.isArray(v.players) &&
    "infectionDeck" in v &&
    Array.isArray(v.infectionDeck),
);

const LogSchema = z.object({ steps: z.array(z.object({ state: StateSchema })).min(1) });

/** What `seat` saw after every step, first to last, or null for a malformed log. */
export function replayViews(log: unknown, seat: number, _seatCount?: number): GameState[] | null {
  const parsed = LogSchema.safeParse(log);
  if (!parsed.success) return null;
  try {
    return parsed.data.steps.map((step) => getPublicView(step.state, seat));
  } catch {
    return null;
  }
}

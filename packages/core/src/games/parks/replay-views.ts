import { z } from "zod";
import { applyActionPure, createInitialState } from "./game-engine";
import { buildParksPlayerView } from "./player-view";
import type { Action, AIStrategyId, ParksPlayerView } from "./types";

// ── Step-through replay ──────────────────────────────────────────────────
//
// A v2 log (`getReplayLog`) carries the seed, each seat's strategy and every
// move applied; replaying them through the engine rebuilds every position.
// v1 logs held only the descriptive action log, so they can't be stepped.

const ActionSchema = z.custom<Action>(
  (v) => typeof v === "object" && v !== null && typeof (v as { type?: unknown }).type === "string",
);

const ReplayLogV2Schema = z.object({
  formatVersion: z.literal(2),
  seed: z.number(),
  strategies: z.array(z.enum(["random", "greedy"] satisfies AIStrategyId[]).nullable()),
  moves: z.array(z.object({ seat: z.number().int(), action: ActionSchema })),
});

/**
 * What a seat saw after every move, first (the deal) to last (the final
 * position), or null for a log saved before moves were recorded. Parks is
 * open information, so every seat sees the same.
 */
export function replayViews(
  log: unknown,
  _seat: number,
  _seatCount?: number,
): ParksPlayerView[] | null {
  const parsed = ReplayLogV2Schema.safeParse(log);
  if (!parsed.success) return null;
  const { seed, strategies, moves } = parsed.data;
  try {
    let state = createInitialState(strategies, seed);
    const views = [buildParksPlayerView(state)];
    for (const { action } of moves) {
      state = applyActionPure(state, action);
      views.push(buildParksPlayerView(state));
    }
    return views;
  } catch {
    // An engine that no longer accepts the recorded moves: nothing to step.
    return null;
  }
}

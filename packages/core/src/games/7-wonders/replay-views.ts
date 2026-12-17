// ---------------------------------------------------------------------------
// A finished game, step by step: what one seat saw after every reveal.
//
// Format 3 and 4 logs keep (4 adds the Leaders / Cities / Armada flags) the start config and every applied choice (`moves`:
// side picks, selections, pending actions), so the game replays exactly from
// its seed; a reveal follows whenever every seat has selected. Format 2 logs
// keep only the event log, which misses the side mode, the Edifice flag and
// the chosen sides — those return null.
//
// One step = one thing the table saw: the deal, every reveal, every pending
// action (Babylon's seventh card, Halikarnassos' pick), each Age's end. A
// half-made draft (some seats picked) is never a step of its own.
// ---------------------------------------------------------------------------

import { z } from "zod";
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  applySideChoice,
  createInitialState,
} from "./game-engine";
import { buildPlayerViewOf, type SevenWondersPlayerView } from "./machine";
import type { GameState, SevenWondersAction } from "./types";

const ActionSchema = z.custom<SevenWondersAction>(
  (v) => typeof v === "object" && v !== null && "type" in v && typeof v.type === "string",
);

const LogSchema = z.object({
  /** 3: base + Edifice; 4: + the Leaders / Cities / Armada flags. */
  formatVersion: z.union([z.literal(3), z.literal(4)]),
  seed: z.number(),
  playerCount: z.number().int(),
  sideMode: z.enum(["A", "B", "random", "choose"]),
  edifice: z.boolean(),
  leaders: z.boolean().optional(),
  cities: z.boolean().optional(),
  armada: z.boolean().optional(),
  moves: z.array(z.object({ seat: z.number().int(), action: ActionSchema })),
});

/** Every state from the deal to game over, reveals included. */
function rebuildStates(log: z.infer<typeof LogSchema>): GameState[] {
  let state = createInitialState({
    playerCount: log.playerCount,
    seed: log.seed,
    sideMode: log.sideMode,
    edifice: log.edifice,
    leaders: log.leaders,
    cities: log.cities,
    armada: log.armada,
  });
  const states = [state];
  const revealAll = () => {
    while (state.phase === "revealing") {
      state = applyReveal(state);
      states.push(state);
    }
  };
  for (const { seat, action } of log.moves) {
    revealAll();
    if (state.phase === "choosing-sides") state = applySideChoice(state, seat, action);
    else if (state.phase === "pending") state = applyPendingAction(state, seat, action);
    else if (action.type === "choose-side") throw new Error("A side pick after the sides are set");
    else state = applySelection(state, seat, action);
    states.push(state);
  }
  revealAll();
  return states;
}

/** A state between two steps: some seats have picked their side or card, not all. */
function isPartial(state: GameState, index: number): boolean {
  if (index === 0) return false;
  if (state.phase === "choosing-sides") return true;
  return state.phase === "selecting" && state.selections.some((s) => s !== null);
}

/**
 * What `seat` saw after each step, first (the deal) to last (game over);
 * consecutive identical views collapse. Null for a format-2 log or one that
 * doesn't replay.
 */
export function replayViews(
  log: unknown,
  seat: number,
  _seatCount?: number,
): SevenWondersPlayerView[] | null {
  const parsed = LogSchema.safeParse(log);
  if (!parsed.success) return null;
  let states: GameState[];
  try {
    states = rebuildStates(parsed.data);
  } catch {
    return null;
  }
  if (states[states.length - 1]?.phase !== "game-over") return null;
  const views: SevenWondersPlayerView[] = [];
  let previous = "";
  states.forEach((state, i) => {
    if (isPartial(state, i)) return;
    const view = buildPlayerViewOf(state, seat);
    const key = JSON.stringify(view);
    if (key === previous) return;
    previous = key;
    views.push(view);
  });
  return views;
}

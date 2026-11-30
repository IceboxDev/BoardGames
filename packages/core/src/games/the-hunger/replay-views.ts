// ---------------------------------------------------------------------------
// A finished game, step by step: what one seat saw after every action.
//
// Format 2 logs keep every applied action (`moves`), so the game is replayed
// exactly from its seed. Format 1 logs keep only the engine's log; those are
// rebuilt by `rebuildReplay`'s search, capped so a browser never waits more
// than a couple of seconds — a game it can't match in time returns null.
// Hidden choices the old log never showed (which Missions went back) may
// differ from what was really played; the board, the log and the scores match.
// ---------------------------------------------------------------------------

import { z } from "zod";
import { applyActionPure, createInitialState } from "./game-engine";
import { buildPlayerView } from "./player-view";
import { rebuildReplay } from "./replay";
import type {
  Action,
  AIStrategyId,
  GameOptions,
  GameState,
  HungerPlayerView,
  LogEntry,
} from "./types";

/** How long a format-1 log may search for its moves. */
const OLD_LOG_BUDGET_MS = 1500;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const ActionSchema = z.custom<Action>((v) => isRecord(v) && typeof v.type === "string");
const LogEntrySchema = z.custom<LogEntry>((v) => isRecord(v) && typeof v.t === "string");
const StrategySchema = z.enum(["random", "heuristic-v1", "strigoi", "dracula", "lilith"]);
const OptionsSchema = z.custom<Partial<GameOptions>>(isRecord);

const LogSchema = z.object({
  formatVersion: z.number(),
  seed: z.number(),
  options: OptionsSchema,
  strategies: z.array(StrategySchema.nullable()),
  log: z.array(LogEntrySchema),
  breakdown: z.array(z.object({ missions: z.array(z.object({ id: z.string() })) })),
  moves: z.array(z.object({ seat: z.number().int(), action: ActionSchema })).optional(),
});

/** States from the start position to the end, or null when the log can't be replayed. */
function rebuildStates(log: z.infer<typeof LogSchema>, budgetMs: number): GameState[] | null {
  const strategies: (AIStrategyId | null)[] = log.strategies;
  if (log.moves) {
    let state = createInitialState({
      playerCount: strategies.length,
      strategies,
      seed: log.seed,
      options: log.options,
    });
    const states = [state];
    for (const { seat, action } of log.moves) {
      state = applyActionPure(state, seat, action);
      states.push(state);
    }
    return states;
  }
  const steps = rebuildReplay(
    {
      seed: log.seed,
      options: log.options,
      strategies,
      log: log.log,
      breakdown: log.breakdown,
    },
    200_000,
    budgetMs,
  );
  if (!steps || steps.length === 0) return null;
  const last = steps[steps.length - 1];
  return [...steps.map((s) => s.state), applyActionPure(last.state, last.seat, last.action)];
}

/**
 * What `seat` saw after each action, first (the deal) to last (game over);
 * consecutive identical views collapse. Null for a log that can't be replayed.
 */
export function replayViews(
  log: unknown,
  seat: number,
  _seatCount?: number,
  /** Search time for a format-1 log (tests pass Infinity, so no verdict hangs on the clock). */
  oldLogBudgetMs = OLD_LOG_BUDGET_MS,
): HungerPlayerView[] | null {
  const parsed = LogSchema.safeParse(log);
  if (!parsed.success) return null;
  if (seat < 0 || seat >= parsed.data.strategies.length) return null;
  let states: GameState[] | null;
  try {
    states = rebuildStates(parsed.data, oldLogBudgetMs);
  } catch {
    return null;
  }
  if (!states) return null;
  const views: HungerPlayerView[] = [];
  let previous = "";
  for (const state of states) {
    const view = buildPlayerView(state, seat);
    const key = JSON.stringify(view);
    if (key === previous) continue;
    previous = key;
    views.push(view);
  }
  return views;
}

import { z } from "zod";
import { applyActionPure, createInitialState } from "./game-engine";
import { DurakConfigSchema } from "./manifest";
import type { Action, AIStrategyId, DurakConfig, GameState } from "./types";

/**
 * A finished game: the deal's seed, the table's options, who sat where and
 * every move in order — enough to re-simulate it exactly. Version 1 (before
 * 2026-11-26) kept only the action log, which can't be replayed.
 */
export interface DurakReplay {
  formatVersion: 2;
  seed: number;
  config: DurakConfig;
  /** Per seat: the AI's id, or null for a person. */
  strategies: (AIStrategyId | null)[];
  moves: Action[];
  durak: number | null;
}

const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("attack"), cardIds: z.array(z.number().int()) }),
  z.object({ type: z.literal("defend"), attackIndex: z.number().int(), cardId: z.number().int() }),
  z.object({ type: z.literal("transfer"), cardIds: z.array(z.number().int()) }),
  z.object({ type: z.literal("take") }),
  z.object({ type: z.literal("pass") }),
]);

const ReplaySchema = z.object({
  formatVersion: z.literal(2),
  seed: z.number().int(),
  config: DurakConfigSchema,
  strategies: z.array(z.string().nullable()),
  moves: z.array(ActionSchema),
  durak: z.number().int().nullable(),
});

export function parseDurakReplay(raw: unknown): DurakReplay | null {
  const parsed = ReplaySchema.safeParse(raw);
  return parsed.success ? (parsed.data as DurakReplay) : null;
}

export interface ReplayStep {
  state: GameState;
  /** The move that led here (null for the deal). */
  action: Action | null;
}

/** Every position of the game, the deal first. Throws if the record no longer replays. */
export function replaySteps(replay: DurakReplay): ReplayStep[] {
  let state = createInitialState(
    replay.strategies.length,
    replay.strategies,
    replay.seed,
    replay.config,
  );
  const steps: ReplayStep[] = [{ state, action: null }];
  for (const action of replay.moves) {
    state = applyActionPure(state, action);
    steps.push({ state, action });
  }
  return steps;
}

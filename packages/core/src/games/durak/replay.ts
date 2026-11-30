import { z } from "zod";
import { applyActionPure, createInitialState } from "./game-engine";
import { DurakConfigSchema } from "./manifest";
import { simActor } from "./rules";
import type { Action, AIStrategyId, DurakConfig, GameState } from "./types";

/** One move and who made it — several seats may act at once, so the seat is part of the record. */
export interface ReplayMove {
  seat: number;
  action: Action;
}

/**
 * A finished game: the deal's seed, the table's options, who sat where and
 * every move in order — enough to re-simulate it exactly. Version 1 (before
 * 2026-11-26) kept only the action log, which can't be replayed; version 2
 * (until 2026-11-30) kept moves without seats, under one-at-a-time throw-ins.
 */
export interface DurakReplay {
  formatVersion: 3;
  seed: number;
  config: DurakConfig;
  /** Per seat: the AI's id, or null for a person. */
  strategies: (AIStrategyId | null)[];
  moves: ReplayMove[];
  durak: number | null;
}

const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("attack"), cardIds: z.array(z.number().int()) }),
  z.object({ type: z.literal("defend"), attackIndex: z.number().int(), cardId: z.number().int() }),
  z.object({ type: z.literal("transfer"), cardIds: z.array(z.number().int()) }),
  z.object({ type: z.literal("take") }),
  z.object({ type: z.literal("pass") }),
]);

const ReplayV3Schema = z.object({
  formatVersion: z.literal(3),
  seed: z.number().int(),
  config: DurakConfigSchema,
  strategies: z.array(z.string().nullable()),
  moves: z.array(z.object({ seat: z.number().int().min(0), action: ActionSchema })),
  durak: z.number().int().nullable(),
});

/** Version 2 was played before the throw-in options: these are the rules it ran under. */
const V2_RULES = {
  attackLimit: "six",
  throwInOpens: "all-beaten",
  throwOrder: "priority",
  afterTake: "pile-on",
} as const;

const ReplayV2Schema = z.object({
  formatVersion: z.literal(2),
  seed: z.number().int(),
  config: z.object({
    variant: z.enum(["podkidnoy", "perevodnoy"]),
    throwIn: z.enum(["all", "neighbours"]),
    firstBoutFive: z.boolean(),
  }),
  strategies: z.array(z.string().nullable()),
  moves: z.array(ActionSchema),
  durak: z.number().int().nullable(),
});

export function parseDurakReplay(raw: unknown): DurakReplay | null {
  const v3 = ReplayV3Schema.safeParse(raw);
  if (v3.success) return v3.data as DurakReplay;
  const v2 = ReplayV2Schema.safeParse(raw);
  if (!v2.success) return null;
  // Then only one seat could ever move, so each move's seat is the one to move.
  const config: DurakConfig = { ...v2.data.config, ...V2_RULES };
  const strategies = v2.data.strategies as (AIStrategyId | null)[];
  let state = createInitialState(strategies.length, strategies, v2.data.seed, config);
  const moves: ReplayMove[] = [];
  try {
    for (const action of v2.data.moves) {
      const seat = simActor(state);
      state = applyActionPure(state, action, seat);
      moves.push({ seat, action });
    }
  } catch {
    return null;
  }
  return { ...v2.data, formatVersion: 3, config, strategies, moves };
}

export interface ReplayStep {
  state: GameState;
  /** The move that led here (null for the deal). */
  move: ReplayMove | null;
}

/** Every position of the game, the deal first. Throws if the record no longer replays. */
export function replaySteps(replay: DurakReplay): ReplayStep[] {
  let state = createInitialState(
    replay.strategies.length,
    replay.strategies,
    replay.seed,
    replay.config,
  );
  const steps: ReplayStep[] = [{ state, move: null }];
  for (const move of replay.moves) {
    state = applyActionPure(state, move.action, move.seat);
    steps.push({ state, move });
  }
  return steps;
}

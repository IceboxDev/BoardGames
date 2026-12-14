import { z } from "zod";
import { type DifficultyTier, defineManifest } from "../../machines/manifest";
import {
  AI_STRATEGY_DESCRIPTIONS,
  AI_STRATEGY_IDS,
  AI_STRATEGY_LABELS,
  type AIStrategyId,
} from "./strategy-info";

/**
 * The board sizes on offer, `<columns>x<rows>`. 7×6 is the classic frame; 9×8,
 * 8×9, 9×9 and 10×10 are Board Game Arena's bigger boards (BGA names them
 * rows × columns: its "8x9" is our 9×8). 6×5, 7×6 and 8×7 fit the exact
 * solver's 64-bit bitboard; the bigger ones are searched (`solver/big-engine.ts`).
 */
export const BOARD_SIZES = ["7x6", "6x5", "8x7", "9x8", "8x9", "9x9", "10x10"] as const;
export type BoardSize = (typeof BOARD_SIZES)[number];

/** How a game opens: plainly, or with the pie or swap rule (RULES.md). */
export const OPENING_RULES = ["none", "pie", "swap"] as const;

/** Series lengths on offer: a single game, best of three, best of five. */
export const BEST_OF = [1, 3, 5] as const;
export type BestOf = (typeof BEST_OF)[number];

/** Who opens game 1: a seat, or a coin toss. */
export const FIRST_PLAYER_CHOICES = ["seat0", "seat1", "random"] as const;

export const Connect4ConfigSchema = z.object({
  /** Columns × rows. 7×6 is the classic frame. */
  board: z.enum(BOARD_SIZES).default("7x6"),
  /** Hasbro's PopOut: a turn may instead pop one of your own discs out of the bottom row. */
  popOut: z.boolean().default(false),
  /** A series of games; the first player alternates from game to game. */
  bestOf: z.literal(BEST_OF).default(1),
  /** Who opens game 1. */
  firstPlayer: z.enum(FIRST_PLAYER_CHOICES).default("seat0"),
  /** The pie or swap rule against the opener's advantage. */
  opening: z.enum(OPENING_RULES).default("none"),
  /** Hints, the evaluation bar and post-game analysis are shown at this table. */
  assists: z.boolean().default(true),
});
export type Connect4Config = z.infer<typeof Connect4ConfigSchema>;

export function boardDimensions(size: BoardSize): { cols: number; rows: number } {
  const [cols, rows] = size.split("x").map(Number);
  return { cols, rows };
}

/** Each bot's tier on the setup screen, easiest first. */
const STRATEGY_TIERS = {
  blocker: "Easy",
  lookahead: "Medium",
  deep: "Hard",
  perfect: "Hard",
} as const satisfies Record<AIStrategyId, DifficultyTier>;

const OFFERED = AI_STRATEGY_IDS.filter((id) => id !== "deep");

export const connect4Manifest = defineManifest({
  slug: "connect-4",
  seats: { min: 2, max: 2 },
  seatNames: ["Red", "Yellow"],
  strategies: OFFERED.map((id) => ({
    id,
    label: AI_STRATEGY_LABELS[id],
    description: AI_STRATEGY_DESCRIPTIONS[id],
    difficulty: STRATEGY_TIERS[id],
  })),
  defaultStrategy: "lookahead",
  /** Off the ladder since 2026-11-26 (Oracle still plays it where it can't solve); old games still name it. */
  retiredStrategies: [{ id: "deep", label: AI_STRATEGY_LABELS.deep }],
  config: Connect4ConfigSchema,
});

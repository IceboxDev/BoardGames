/**
 * Connect 4's table options on Board Game Arena (game id 1186), as BGA numbers
 * them (from a real table's `tableInfosChanged`, 2026-12-12): option 100 is
 * the board size, written rows then columns as digits ("67" = 6 rows × 7
 * columns, our 7x6), option 101 the opening rule (1 none, 2 pie, 3 swap).
 */

import type { BoardSize } from "../manifest";
import type { OpeningRule } from "../types";

export const BGA_CONNECT4_GAME_ID = 1186;
export const BGA_BOARD_OPTION = 100;
export const BGA_OPENING_OPTION = 101;

/** Our board ids BGA offers, with BGA's option value for each. */
export const BGA_BOARDS = {
  "7x6": 67,
  "9x8": 89,
  "8x9": 98,
  "9x9": 99,
  "10x10": 1010,
} as const satisfies Partial<Record<BoardSize, number>>;
export type BgaBoard = keyof typeof BGA_BOARDS;
export const BGA_BOARD_IDS = Object.keys(BGA_BOARDS) as BgaBoard[];

export const BGA_OPENINGS: Record<OpeningRule, number> = { none: 1, pie: 2, swap: 3 };

/** BGA's board option value → columns × rows (null for a value it doesn't have). */
export function boardOfBgaValue(value: number | string): { cols: number; rows: number } | null {
  const digits = String(value);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 2) return { rows: Number(digits[0]), cols: Number(digits[1]) };
  if (digits.length === 4)
    return { rows: Number(digits.slice(0, 2)), cols: Number(digits.slice(2)) };
  return null;
}

/** BGA's opening option value → our rule (null when unknown). */
export function openingOfBgaValue(value: number | string | null | undefined): OpeningRule | null {
  const n = Number(value);
  if (n === 1) return "none";
  if (n === 2) return "pie";
  if (n === 3) return "swap";
  return null;
}

/**
 * BGA's Elo as BGA shows it: players carry a raw rating starting at 1300
 * (`tableinfos` `rank`); BGA displays it minus 1300, floored at 0, with a
 * level name (from BGA's own `formatElo` / `getRankClassFromElo`).
 */
export function bgaElo(raw: number): { elo: number; level: string } {
  const elo = Math.floor(Math.max(0, raw - 1300));
  const level =
    raw === 1300
      ? "Beginner"
      : raw < 1400
        ? "Apprentice"
        : raw < 1500
          ? "Average"
          : raw < 1600
            ? "Good"
            : raw < 1800
              ? "Strong"
              : raw < 2000
                ? "Expert"
                : "Master";
  return { elo, level };
}

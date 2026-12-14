import { describe, expect, it } from "vitest";
import { createRng } from "../../../lib/rng";
import { createBoard } from "../rules";
import { SearchBoard } from "../search/board";
import type { Board, Colour } from "../types";
import { BIG_WIN, bigEngine, needsBigEngine } from "./big-engine";
import { BitSolver } from "./bitboard-solver";

/** Random drops with no four, `length` discs long (restarting when stuck). */
function randomBoard(cols: number, rows: number, length: number, seed: number): Board {
  const rng = createRng(seed);
  for (;;) {
    const sb = new SearchBoard(cols, rows, false, 0);
    const board = createBoard(cols, rows);
    let placed = 0;
    let stuck = 0;
    while (placed < length && stuck < 60) {
      const c = Math.floor(rng() * cols);
      if (sb.heights[c] >= rows) {
        stuck++;
        continue;
      }
      const mover = sb.toMove;
      const won = sb.play(c);
      if (won !== -1) {
        sb.undo(c);
        stuck++;
        continue;
      }
      board[c][sb.heights[c] - 1] = mover;
      placed++;
    }
    if (placed === length) return board;
  }
}

const toMoveOf = (board: Board): Colour =>
  (board.flat().filter((v) => v !== null).length % 2) as Colour;

describe("the big boards' engine", () => {
  it("is needed only past 64 bits", () => {
    expect(needsBigEngine(7, 6)).toBe(false);
    expect(needsBigEngine(8, 7)).toBe(false);
    expect(needsBigEngine(9, 8)).toBe(true);
    expect(needsBigEngine(10, 10)).toBe(true);
  });

  it("solves 7×6 middle games exactly as the 64-bit solver does", () => {
    const engine = bigEngine(7, 6);
    expect(engine).not.toBeNull();
    const solver = new BitSolver(7, 6, 20);
    for (let seed = 1; seed <= 12; seed++) {
      const board = randomBoard(7, 6, 18 + (seed % 8), seed);
      const toMove = toMoveOf(board);
      solver.setBoard(board, toMove);
      const expected = solver.solve();
      engine?.load(board, toMove);
      expect(engine?.exact(Number.POSITIVE_INFINITY), `seed ${seed}`).toBe(expected);
    }
  });

  it("finds the same immediate wins as the search board on a 10×10 board", () => {
    const engine = bigEngine(10, 10);
    for (let seed = 1; seed <= 20; seed++) {
      const board = randomBoard(10, 10, 20 + seed * 3, seed);
      const toMove = toMoveOf(board);
      engine?.load(board, toMove);
      const sb = new SearchBoard(10, 10, false, toMove);
      for (let c = 0; c < 10; c++) {
        for (let r = 0; r < 10 && board[c][r] !== null; r++) {
          sb.cells[c * 10 + r] = board[c][r] as Colour;
          sb.heights[c] = r + 1;
        }
      }
      for (let c = 0; c < 10; c++) {
        if (sb.heights[c] >= 10) {
          expect(engine?.canPlay(c)).toBe(false);
          continue;
        }
        const won = sb.play(c);
        sb.undo(c);
        expect(engine?.isWinningMove(c), `seed ${seed} col ${c}`).toBe(won === toMove);
      }
    }
  });

  it("takes a win in one and blocks the opponent's on a 9×9 board", () => {
    const engine = bigEngine(9, 9);
    const board = createBoard(9, 9);
    // Red has three on the bottom row (columns 1-3), Yellow three stacked in column 7.
    for (const c of [1, 2, 3]) board[c][0] = 0;
    board[7][0] = 1;
    board[7][1] = 1;
    board[7][2] = 1;
    engine?.load(board, 0);
    const win = engine?.search(6, 200_000);
    expect([0, 4]).toContain(win?.column);
    expect(win?.score).toBeGreaterThan(BIG_WIN / 2);
    // Yellow to move with Red's three open at both ends: Yellow can't stop both.
    engine?.load(board, 1);
    const yellow = engine?.search(6, 200_000);
    expect(yellow?.column).toBe(7); // its own win comes first
  });

  it("searches seeded and node-bounded: the same answer every time", () => {
    const board = randomBoard(9, 8, 14, 3);
    const a = bigEngine(9, 8);
    const b = bigEngine(9, 8);
    a?.load(board, toMoveOf(board));
    b?.load(board, toMoveOf(board));
    expect(a?.search(30, 150_000)).toEqual(b?.search(30, 150_000));
  });

  it("solves a 9×9 endgame exactly", () => {
    const engine = bigEngine(9, 9);
    const board = randomBoard(9, 9, 81 - 12, 11);
    engine?.load(board, toMoveOf(board));
    const score = engine?.exact(50_000_000);
    expect(score).not.toBeNull();
    expect(Math.abs(score ?? 99)).toBeLessThanOrEqual(41);
  });
});

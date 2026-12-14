import { describe, expect, it } from "vitest";
import { createRng } from "../../../lib/rng";
import { pickAiAction } from "../ai-strategies";
import { connect4Manifest } from "../manifest";
import { applyAction, createBoard, createInitialState, getLegalActions } from "../rules";
import { evaluateColumns, evaluatePosition, gradeGame, solverSupport } from "./analysis";

describe("analysis on the big boards", () => {
  it("estimates the opening of a 10×10 board and names a move", () => {
    const evaluation = evaluatePosition(
      { cols: 10, rows: 10, popOut: false, board: createBoard(10, 10), toMove: 0 },
      300_000,
      { nodeBudget: 100_000, rng: createRng(1) },
    );
    expect(evaluation.solved).toBe(false);
    if (!evaluation.solved) {
      expect(evaluation.reason).toBe("too-early");
      expect(evaluation.advantage).not.toBeNull();
      expect(Math.abs(evaluation.advantage ?? 1)).toBeLessThan(1);
    }
    expect(evaluation.best).toHaveLength(1);
  });

  it("is in the exact solver's reach only near the end", () => {
    expect(solverSupport(9, 9, false, 10)).toBe("too-early");
    expect(solverSupport(9, 9, false, 81 - 30)).toBe("ok");
  });

  it("calls a column that wins at once a win, and blocks are estimates", () => {
    const board = createBoard(9, 8);
    for (const c of [2, 3, 4]) board[c][0] = 0;
    board[8][0] = 1;
    board[8][1] = 1;
    const columns = evaluateColumns({ cols: 9, rows: 8, popOut: false, board, toMove: 0 }, 50_000);
    expect(columns[1]).toEqual({ kind: "win", discs: 1 });
    expect(columns[5]).toEqual({ kind: "win", discs: 1 });
    expect(columns[0]?.kind).toMatch(/estimate|win|loss|draw/);
  });

  it("grades a played 9×9 game, every move graded", () => {
    const state = createInitialState(
      ["lookahead", "lookahead"],
      connect4Manifest.config.parse({ board: "9x9" }),
      4,
    );
    for (let i = 0; i < 200 && state.phase === "playing"; i++) {
      applyAction(
        state,
        pickAiAction(state, getLegalActions(state, state.currentPlayer)),
        state.currentPlayer,
      );
    }
    const moves = state.games[0].moves.slice(0, 14);
    expect(moves.length).toBeGreaterThan(4);
    const grades = gradeGame(9, 9, moves, 60_000);
    expect(grades).toHaveLength(moves.length);
    for (const g of grades) expect(g.grade).not.toBe("unknown");
    expect(grades.some((g) => g.estimated)).toBe(true);
  });
});

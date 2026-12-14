import { describe, expect, it } from "vitest";
import { createRng } from "../../lib/rng";
import { judgePosition, pickOpeningAction } from "./ai-opening";
import { pickAiAction } from "./ai-strategies";
import { connect4Manifest } from "./manifest";
import { buildReplayLog, Connect4ReplayLogSchema, replayPositions } from "./replay-log";
import { applyAction, createInitialState, getLegalActions, seatColoursAt } from "./rules";
import { loadOpeningBooks } from "./solver/book";
import type { AIStrategyId, GameState } from "./types";

function newGame(
  config: Record<string, unknown>,
  strategies: (AIStrategyId | null)[] = [null, null],
) {
  return createInitialState(strategies, connect4Manifest.config.parse(config), 1);
}

function drop(state: GameState, column: number): void {
  applyAction(state, { type: "drop", column }, state.currentPlayer);
}

describe("the pie rule", () => {
  it("lets the second seat choose its colour after Red's first disc", () => {
    const s = newGame({ opening: "pie" });
    expect(s.openingStage).toBeNull();
    drop(s, 3);
    expect(s.openingStage).toBe("choose");
    expect(s.currentPlayer).toBe(1);
    expect(getLegalActions(s, 1)).toEqual([
      { type: "switch" },
      { type: "keep" },
      { type: "resign" },
    ]);
    expect(getLegalActions(s, 0)).toEqual([{ type: "resign" }]);
  });

  it("a switch gives the second seat Red and the opener the move as Yellow", () => {
    const s = newGame({ opening: "pie" });
    drop(s, 3);
    applyAction(s, { type: "switch" }, 1);
    expect(s.seatColour).toEqual([1, 0]);
    expect(s.toMove).toBe(1);
    expect(s.currentPlayer).toBe(0);
    expect(s.decision).toEqual({ after: 1, seat: 1, switched: true });
  });

  it("keeping lets play go on as dealt", () => {
    const s = newGame({ opening: "pie" });
    drop(s, 3);
    applyAction(s, { type: "keep" }, 1);
    expect(s.seatColour).toEqual([0, 1]);
    expect(s.currentPlayer).toBe(1);
  });

  it("credits a win to the seat holding the colour, after a switch", () => {
    const s = newGame({ opening: "pie" });
    drop(s, 0); // Red, by seat 0
    applyAction(s, { type: "switch" }, 1); // seat 1 now owns that Red disc
    for (const c of [1, 0, 1, 0, 1, 0]) drop(s, c);
    expect(s.phase).toBe("game-over");
    expect(s.games[0].winner).toBe(1);
    expect(s.games[0].seatColour).toEqual([1, 0]);
    expect(s.moves[0]).toMatchObject({ player: 0, colour: 0 });
    expect(s.moves[2]).toMatchObject({ player: 1, colour: 0 });
  });
});

describe("the swap rule", () => {
  it("has the opener place Red, Yellow, Red, then the second seat choose", () => {
    const s = newGame({ opening: "swap", firstPlayer: "seat1" });
    expect(s.openingStage).toBe("placing");
    for (const c of [3, 3, 2]) {
      expect(s.currentPlayer).toBe(1);
      drop(s, c);
    }
    expect(s.moves.map((m) => [m.player, m.colour])).toEqual([
      [1, 0],
      [1, 1],
      [1, 0],
    ]);
    expect(s.openingStage).toBe("choose");
    expect(s.currentPlayer).toBe(0);
    applyAction(s, { type: "keep" }, 0);
    expect(s.currentPlayer).toBe(0);
    expect(s.toMove).toBe(1);
  });

  it("allows no pops while placing", () => {
    const s = newGame({ opening: "swap", popOut: true });
    drop(s, 3);
    expect(getLegalActions(s, 0).some((a) => a.type === "pop")).toBe(false);
  });

  it("resets the opening for every game of a series, with the opener alternating", () => {
    const s = newGame({ opening: "swap", bestOf: 3 });
    applyAction(s, { type: "resign" }, 1);
    applyAction(s, { type: "continue" }, 0);
    expect(s.firstPlayer).toBe(1);
    expect(s.seatColour).toEqual([1, 0]);
    expect(s.openingStage).toBe("placing");
    expect(s.currentPlayer).toBe(1);
  });
});

describe("replays", () => {
  it("replays a series with switches to its own result", () => {
    const s = newGame({ opening: "pie", bestOf: 3 });
    drop(s, 0);
    applyAction(s, { type: "switch" }, 1);
    for (const c of [1, 0, 1, 0, 1, 0]) drop(s, c);
    applyAction(s, { type: "continue" }, 0);
    drop(s, 3);
    applyAction(s, { type: "keep" }, 0);
    applyAction(s, { type: "resign" }, 1); // 1–1
    applyAction(s, { type: "continue" }, 0);
    drop(s, 3);
    applyAction(s, { type: "switch" }, 1);
    applyAction(s, { type: "resign" }, 0);
    const log = Connect4ReplayLogSchema.parse(buildReplayLog(s));
    const positions = replayPositions(log);
    expect(positions.at(-1)?.view.seriesWinner).toBe(s.seriesWinner);
    expect(seatColoursAt(log.games[0], 0)).toEqual([0, 1]);
    expect(seatColoursAt(log.games[0], 1)).toEqual([1, 0]);
  });

  it("reads a version 1 log: the opener's discs become Red", () => {
    const v1 = {
      formatVersion: 1,
      seed: 3,
      config: { board: "7x6", popOut: false, bestOf: 1, firstPlayer: "seat1", assists: true },
      strategies: [null, "blocker"],
      games: [
        {
          firstPlayer: 1,
          moves: [0, 1, 0, 1, 0, 1, 0].map((column, i) => ({
            type: "drop",
            column,
            row: Math.floor(i / 2),
            player: i % 2 === 0 ? 1 : 0,
          })),
          winner: 1,
          reason: "connect",
          winningCells: [0, 1, 2, 3].map((row) => ({ column: 0, row })),
        },
      ],
      wins: [0, 1],
      seriesWinner: 1,
    };
    const log = Connect4ReplayLogSchema.parse(v1);
    expect(log.formatVersion).toBe(2);
    expect(log.config.opening).toBe("none");
    expect(log.games[0].seatColour).toEqual([1, 0]);
    expect(log.games[0].moves[0]).toMatchObject({ player: 1, colour: 0 });
    expect(replayPositions(log).at(-1)?.view.seriesWinner).toBe(1);
  });
});

describe("the bots' opening play", () => {
  it("Oracle opens a 7×6 pie game in a drawing column (c or e)", async () => {
    await loadOpeningBooks();
    const s = newGame({ opening: "pie" }, ["perfect", null]);
    const action = pickAiAction(s, getLegalActions(s, 0));
    expect(action.type === "drop" && [2, 4].includes(action.column)).toBe(true);
  });

  it("Oracle takes Red after a winning first disc, and keeps Yellow after a losing one", async () => {
    await loadOpeningBooks();
    const centre = newGame({ opening: "pie" }, [null, "perfect"]);
    drop(centre, 3); // the centre column wins for Red
    expect(pickAiAction(centre, getLegalActions(centre, 1))).toEqual({ type: "switch" });
    const edge = newGame({ opening: "pie" }, [null, "perfect"]);
    drop(edge, 0); // the edge column loses for Red
    expect(pickAiAction(edge, getLegalActions(edge, 1))).toEqual({ type: "keep" });
  });

  it("places the swap rule's three discs on a big board and plays on", () => {
    const s = newGame({ opening: "swap", board: "9x9" }, ["lookahead", "lookahead"]);
    for (let i = 0; i < 3; i++) {
      const action = pickOpeningAction(s, "lookahead", createRng(i + 1));
      expect(action.type).toBe("drop");
      applyAction(s, action, s.currentPlayer);
    }
    expect(s.openingStage).toBe("choose");
    const choice = pickAiAction(s, getLegalActions(s, s.currentPlayer));
    expect(["switch", "keep"]).toContain(choice.type);
  });

  it("judges a position the same however often it is asked (seeded)", () => {
    const s = newGame({ board: "9x8" });
    const input = { cols: 9, rows: 8, popOut: false, board: s.board, toMove: 0 as const };
    expect(judgePosition(input, "lookahead", createRng(5))).toBe(
      judgePosition(input, "lookahead", createRng(5)),
    );
  });
});

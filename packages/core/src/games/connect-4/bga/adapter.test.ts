import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BgaBridgeEvent } from "../../../bga/envelope";
import {
  clockLeft,
  colourOfHex,
  foldConnect4Events,
  reconstructOrder,
  toConnect4Record,
  ungradedMoves,
} from "./adapter";

// Synthetic events in BGA's real shapes (see adapter.ts and fixtures/real-capture.jsonl):
// columns are `x`, counted from 1.

const gamedatas = (extra: Record<string, unknown> = {}): BgaBridgeEvent => ({
  kind: "gamedatas",
  payload: {
    table_id: 4242,
    players: {
      "11": { id: "11", name: "Ann", color: "ff0000", player_no: 1 },
      "22": { id: "22", name: "Bo", color: "ffff00", player_no: 2 },
    },
    ...extra,
  },
});

function must<T>(value: T | null): T {
  if (value === null) throw new Error("no view");
  return value;
}

/** A disc already down in a checkpoint: BGA's x from 1, y from 1 at the top (6 rows). */
const cell = (player: string, col: number, height: number) => ({
  x: String(col + 1),
  y: String(6 - height),
  player,
});

let uid = 0;
const notif = (type: string, args: Record<string, unknown>): BgaBridgeEvent => ({
  kind: "notif",
  payload: { data: { data: [{ type, args, uid: `u${++uid}` }] } },
});
/** A disc into our column `col` (BGA's x = col + 1). */
const disc = (player: string, col: number) =>
  notif("playDisc", { player_id: player, x: String(col + 1) });

describe("BGA Connect Four adapter", () => {
  it("reads BGA's colours", () => {
    expect(colourOfHex("ff0000")).toBe(0);
    expect(colourOfHex("#ffff00")).toBe(1);
    expect(colourOfHex("0000ff")).toBeNull();
  });

  it("follows a game to four in a row, rows from gravity", () => {
    const events = [gamedatas()];
    for (const [p, c] of [
      ["11", 0],
      ["22", 1],
      ["11", 0],
      ["22", 1],
      ["11", 0],
      ["22", 1],
      ["11", 0],
    ] as const) {
      events.push(disc(p, c));
    }
    const view = foldConnect4Events(events);
    expect(view).toMatchObject({ tableId: "4242", cols: 7, rows: 6, finished: true, winner: 0 });
    expect(view?.moves.map((m) => m.row)).toEqual([0, 0, 1, 1, 2, 2, 3]);
    expect(view?.winningCells).toHaveLength(4);
    expect(view?.problems).toEqual([]);
  });

  it("applies a notification once, however many copies arrive", () => {
    const one = disc("11", 3);
    const view = foldConnect4Events([gamedatas(), one, one]);
    expect(view?.moves).toHaveLength(1);
  });

  it("reads a real BGA table end to end (fixtures/real-capture.jsonl)", () => {
    const events = readFileSync(new URL("./fixtures/real-capture.jsonl", import.meta.url), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as BgaBridgeEvent);
    const view = must(foldConnect4Events(events));
    expect(view).toMatchObject({
      tableId: "900000001",
      cols: 7,
      rows: 6,
      opening: "none",
      players: [{ name: "Ann" }, { name: "Bo" }],
      firstPlayer: 1, // Bo held Red
      finished: true,
      reason: "connect",
      winner: 1,
      reconstructed: 0,
      problems: [],
      unknownTypes: [],
    });
    expect(view.moves).toHaveLength(27);
    expect(view.moves.map((m) => m.column + 1).join("")).toBe("444423333212232467766677555");
    // BGA's own `won` names three of the cells: x4, x6, x7 on y4 (row 3 from the bottom).
    expect(view.winningCells.map((c) => `${c.column + 1}${6 - c.row}`).sort()).toEqual([
      "44",
      "54",
      "64",
      "74",
    ]);
  });

  it("reads the board size from BGA's digits and from the legal-moves grid", () => {
    expect(foldConnect4Events([gamedatas({ board_size: "89" })])).toMatchObject({
      cols: 9,
      rows: 8,
    });
    expect(foldConnect4Events([gamedatas({ board_size: "1010" })])).toMatchObject({
      cols: 10,
      rows: 10,
    });
    const grid = Object.fromEntries(
      Array.from({ length: 8 }, (_, x) => [
        String(x + 1),
        Object.fromEntries(Array.from({ length: 9 }, (_, y) => [String(y + 1), true])),
      ]),
    );
    expect(
      foldConnect4Events([gamedatas({ gamestate: { id: 10, args: { possibleMoves: grid } } })]),
    ).toMatchObject({ cols: 8, rows: 9 });
  });

  it("records a pie switch and who holds which colour after it", () => {
    const view = foldConnect4Events([
      gamedatas({ board_size: "89" }),
      disc("11", 4),
      notif("gameStateChange", { id: 13, name: "playerTurnOrSwap" }),
      notif("swapPieces", { player_id: "22" }),
      disc("11", 4), // Ann now plays Yellow
    ]);
    expect(view).toMatchObject({ cols: 9, rows: 8, opening: "pie" });
    expect(view?.decision).toEqual({ after: 1, seat: 1, switched: true });
    expect(view?.seatColour).toEqual([1, 0]);
    expect(view?.moves[1]).toMatchObject({ colour: 1, player: 0 });
    const record = toConnect4Record(must(view));
    expect(record.decision?.switched).toBe(true);
    expect(ungradedMoves(must(view))).toBe(1);
  });

  it("infers a kept colour when the chooser just plays on", () => {
    const view = foldConnect4Events([
      gamedatas(),
      disc("11", 3),
      disc("11", 2),
      disc("11", 4),
      notif("gameStateChange", { id: 13, name: "playerTurnOrSwap" }),
      disc("22", 3),
    ]);
    expect(view?.opening).toBe("swap");
    expect(view?.decision).toEqual({ after: 3, seat: 1, switched: false });
    expect(view?.moves.map((m) => m.colour)).toEqual([0, 1, 0, 1]);
    expect(view?.moves[1].player).toBe(0); // the opener placed the Yellow disc
  });

  it("joins mid-game: guesses an order for the discs already down", () => {
    const board = [cell("11", 3, 0), cell("22", 3, 1), cell("11", 2, 0)];
    const view = foldConnect4Events([gamedatas({ board }), disc("22", 4)]);
    expect(view?.reconstructed).toBe(3);
    expect(view?.moves).toHaveLength(4);
    expect(view?.toMove).toBe(0);
    expect(view?.problems).toEqual([]);
  });

  it("says when a checkpoint can't come from a legal game", () => {
    expect(reconstructOrder([[1], [], []], 6)).toBeNull();
    expect(reconstructOrder([[0, 1], [0]], 6)).not.toBeNull();
  });

  it("ends on BGA's game end: a resignation, the winner by score", () => {
    const view = foldConnect4Events([
      gamedatas(),
      disc("11", 3),
      notif("updateScores", { player_id: "22", score: 0 }),
      notif("updateScores", { player_id: "11", score: 1 }),
      notif("gameStateChange", { name: "gameEnd" }),
    ]);
    expect(view).toMatchObject({ finished: true, reason: "resign", winner: 0 });
    expect(toConnect4Record(must(view)).resigned).toBe(1);
  });

  it("takes a resignation's winner from BGA's final ranks", () => {
    const view = foldConnect4Events([
      gamedatas(),
      disc("11", 3),
      notif("gameStateChange", { id: 99, name: "gameEnd" }),
      notif("tableInfosChanged", {
        status: "finished",
        options: { "101": { value: "1" } },
        result: {
          concede: "1",
          player: [
            { player_id: "22", gamerank: "1" },
            { player_id: "11", gamerank: "2" },
          ],
        },
      }),
    ]);
    expect(view).toMatchObject({ finished: true, reason: "resign", winner: 1 });
  });

  it("names the opening rule from the table's option", () => {
    const view = foldConnect4Events([
      gamedatas(),
      notif("tableInfosChanged", { options: { "101": { value: "3" } } }),
    ]);
    expect(view?.opening).toBe("swap");
  });

  it("lists what it didn't understand and refuses impossible discs", () => {
    const view = foldConnect4Events([
      gamedatas({ board_size: "67" }),
      notif("somethingNew", { foo: 1 }),
      disc("11", 9),
    ]);
    expect(view?.unknownTypes).toEqual(["somethingNew"]);
    expect(view?.problems[0]).toMatch(/Column 10/);
  });

  it("keeps the order it knows when a reload sends a new checkpoint", () => {
    const board = [cell("11", 0, 0), cell("22", 6, 0), cell("11", 0, 1)];
    const view = foldConnect4Events([
      gamedatas(),
      disc("11", 0),
      disc("22", 6),
      disc("11", 0),
      gamedatas({ board }),
    ]);
    expect(view?.moves.map((m) => m.column)).toEqual([0, 6, 0]);
    expect(view?.reconstructed).toBe(0);
    expect(view?.problems).toEqual([]);
  });

  it("takes a move list from the checkpoint when it has one", () => {
    const board = [cell("11", 5, 0), cell("22", 1, 0), cell("11", 1, 1)];
    const view = foldConnect4Events([
      gamedatas({ board, moves: [{ x: "6" }, { x: "2" }, { x: "2" }] }),
    ]);
    expect(view?.moves.map((m) => m.column)).toEqual([5, 1, 1]);
    expect(view?.reconstructed).toBe(0);
  });

  it("keeps BGA's clocks: snapshots on each state change, increments, the running seat", () => {
    const at = (ts: number, event: BgaBridgeEvent): BgaBridgeEvent => ({ ...event, ts });
    const turn = (active: string, total: Record<string, unknown>) =>
      notif("gameStateChange", {
        id: 10,
        name: "playerTurn",
        type: "activeplayer",
        active_player: active,
        reflexion: { total },
      });
    const view = must(
      foldConnect4Events([
        at(0, gamedatas({ playerorder: ["11", "22"] })),
        at(1000, turn("11", { "11": 36, "22": "90" })),
        at(5000, disc("11", 3)),
        // As captured: "nextPlayer" snapshots, the increment, then the next turn's snapshot.
        at(
          5000,
          notif("gameStateChange", {
            id: 11,
            type: "game",
            reflexion: { total: { "11": 31, "22": "90" } },
          }),
        ),
        at(5000, notif("updateReflexionTime", { player_id: "11", delta: 20, max: "90" })),
        at(5100, turn("22", { "11": "51", "22": "90" })),
      ]),
    );
    expect(view.clock).toEqual({ remaining: [51, 90], at: 5100, running: 1 });
    const clock = must(view.clock);
    expect(clockLeft(clock, 1, 15_100)).toBe(80);
    expect(clockLeft(clock, 0, 15_100)).toBe(51);
    expect(clockLeft(clock, 1, 500_000)).toBe(0);

    const capped = must(
      foldConnect4Events([
        at(0, gamedatas({ playerorder: ["11", "22"] })),
        at(1, turn("11", { "11": 85, "22": 90 })),
        at(2, notif("updateReflexionTime", { player_id: "11", delta: "10", max: "90" })),
        at(3, notif("gameStateChange", { id: 99, name: "gameEnd" })),
      ]),
    );
    expect(capped.clock).toMatchObject({ remaining: [90, 90], running: null });
    expect(capped.unknownTypes).toEqual([]);
  });
});

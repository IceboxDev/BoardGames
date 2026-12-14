import { describe, expect, it } from "vitest";
import { foldConnect4Events } from "./adapter";
import { activePlayerOf, openerOf, readTableInfo, tableCheckpoint } from "./table";

// `tableinfos` in the shape BGA answered (2026-12-13), trimmed and anonymised.
const tableinfos = {
  id: "900000001",
  status: "play",
  gameserver: "4",
  options: {
    "100": { name: "Board size", value: "89" },
    "101": { name: "Opening rule", value: "2" },
  },
  players: {
    "10000001": { id: "10000001", fullname: "Ann", table_order: "2", rank: 1366, decision: "1" },
    "10000002": { id: "10000002", fullname: "Bo", table_order: "1", rank: 1339, decision: "0" },
  },
};

describe("a BGA table from outside the game page", () => {
  it("reads tableinfos", () => {
    expect(readTableInfo(tableinfos)).toEqual({
      tableId: "900000001",
      status: "play",
      server: 4,
      players: [
        { id: "10000002", name: "Bo", rank: 1339, accepted: false, seated: true },
        { id: "10000001", name: "Ann", rank: 1366, accepted: true, seated: true },
      ],
      adminId: null,
      board: "89",
      opening: "pie",
      cancelled: false,
    });
    expect(readTableInfo({ ...tableinfos, reload_reason: "cancelGameStart" })?.cancelled).toBe(
      true,
    );
    // Finished: players keep only their awards, the names are in the result.
    const archived = readTableInfo({
      ...tableinfos,
      status: "finished",
      players: { "10000001": { awards: [] }, "10000002": { awards: [] } },
      result: {
        player: [
          { player_id: "10000001", name: "Ann", gamerank: "1" },
          { player_id: "10000002", name: "Bo", gamerank: "2" },
        ],
      },
    });
    expect(archived?.players.map((p) => p.name).sort()).toEqual(["Ann", "Bo"]);
    expect(readTableInfo({ foo: 1 })).toBeNull();
  });

  it("finds the opener and whose turn it is", () => {
    const notifs = [
      { type: "gameStateChange", args: { id: 1, type: "manager" } },
      { type: "gameStateChange", args: { id: 10, type: "activeplayer", active_player: 10000001 } },
    ];
    expect(openerOf(notifs)).toBe("10000001");
    expect(openerOf([{ type: "playDisc", args: { player_id: "10000002", x: "4" } }])).toBe(
      "10000002",
    );
    expect(openerOf([])).toBeNull();
    expect(activePlayerOf(notifs, null)).toBe("10000001");
    expect(activePlayerOf([{ type: "gameStateChange", args: { id: 99 } }], "10000001")).toBeNull();
  });

  it("builds a checkpoint the adapter folds from", () => {
    const table = readTableInfo(tableinfos);
    if (!table) throw new Error("unread");
    const view = foldConnect4Events([
      { kind: "gamedatas", payload: tableCheckpoint(table, "10000001") },
      {
        kind: "notif",
        payload: {
          data: { data: [{ type: "playDisc", uid: "a", args: { player_id: "10000001", x: "1" } }] },
        },
      },
    ]);
    expect(view).toMatchObject({
      tableId: "900000001",
      cols: 9,
      rows: 8,
      opening: "pie",
      players: [{ name: "Ann" }, { name: "Bo" }],
      firstPlayer: 0,
    });
    expect(view?.moves[0]).toMatchObject({ column: 0, colour: 0, player: 0 });
  });
});

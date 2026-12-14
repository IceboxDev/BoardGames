/**
 * A BGA Connect Four table seen from outside the game page — the way our
 * server plays it (`server/src/lib/bga/live.ts`): BGA's `tableinfos` says who
 * sits there, the options and the game server; the game's notifications come
 * from the socket and `notificationHistory`. The adapter wants a `gamedatas`
 * checkpoint first, so one is built here once Red is known — the opener: the
 * first player whose turn it is (`gameStateChange` to `playerTurn`), or who
 * drops the first disc.
 */

import { asRecord, num, type RawNotif } from "../../../bga/envelope";
import type { OpeningRule } from "../types";
import { openingOfBgaValue } from "./options";

export interface BgaTableInfo {
  tableId: string;
  status: string;
  /** The table's game server (`/<n>/connectfour/…`); 0 until the game starts. */
  server: number;
  /**
   * In seat order; `accepted` = said yes to the game start (BGA's `decision`
   * "1"); `seated` = at the table, not still only invited (`table_status`
   * "expected" / "invited") or gone ("refused").
   */
  players: { id: string; name: string; rank: number | null; accepted: boolean; seated: boolean }[];
  /** Who created the table (starts a real-time table that isn't matchmade). */
  adminId: string | null;
  /** BGA's board option value ("67", "89"…). */
  board: string;
  opening: OpeningRule;
  /** BGA called the start off (someone refused or didn't accept in time). */
  cancelled: boolean;
}

const NOT_SEATED = new Set(["expected", "invited", "refused"]);

/** BGA's `tableinfos` answer, read (null when it isn't one). */
export function readTableInfo(data: unknown): BgaTableInfo | null {
  const d = asRecord(data);
  if (d.id === undefined || typeof d.players !== "object" || d.players === null) return null;
  const options = asRecord(d.options);
  // A finished table's players carry only their awards: names live in its result.
  const resultNames = new Map<string, string>();
  const resultPlayers = asRecord(d.result).player;
  if (Array.isArray(resultPlayers)) {
    for (const p of resultPlayers) {
      const rec = asRecord(p);
      if (rec.player_id != null && typeof rec.name === "string") {
        resultNames.set(String(rec.player_id), rec.name);
      }
    }
  }
  const players = Object.entries(asRecord(d.players))
    .map(([id, p]) => {
      const rec = asRecord(p);
      const playerId = String(rec.id ?? id);
      return {
        id: playerId,
        name: String(rec.fullname ?? rec.name ?? resultNames.get(playerId) ?? playerId),
        rank: num(rec.rank) ?? null,
        accepted: String(rec.decision ?? "") === "1",
        seated: !NOT_SEATED.has(String(rec.table_status ?? "")),
        order: num(rec.table_order) ?? 0,
      };
    })
    .sort((a, b) => a.order - b.order)
    .map(({ order: _order, ...player }) => player);
  return {
    tableId: String(d.id),
    status: String(d.status ?? ""),
    server: num(d.gameserver) ?? 0,
    players,
    board: String(asRecord(options["100"]).value ?? "67"),
    opening: openingOfBgaValue(asRecord(options["101"]).value as string) ?? "none",
    adminId: d.admin_id != null ? String(d.admin_id) : null,
    cancelled: d.cancelled === "1" || d.reload_reason === "cancelGameStart",
  };
}

const PLAYER_TURN_STATE = 10;

/** The player who opens (holds Red), once the notifications show it. */
export function openerOf(notifs: readonly RawNotif[]): string | null {
  for (const n of notifs) {
    if (n.type === "gameStateChange" && num(n.args.id) === PLAYER_TURN_STATE) {
      const active = n.args.active_player;
      if (active !== undefined && active !== null) return String(active);
    }
    if (n.type === "playDisc" && n.args.player_id !== undefined) return String(n.args.player_id);
  }
  return null;
}

/** Whose move BGA is waiting for, from the latest state change (null when no one's). */
export function activePlayerOf(notifs: readonly RawNotif[], before: string | null): string | null {
  let active = before;
  for (const n of notifs) {
    if (n.type !== "gameStateChange") continue;
    const id = num(n.args.id);
    if (id === 99) active = null;
    else if (n.args.type === "activeplayer" || id === PLAYER_TURN_STATE || id === 13) {
      active = n.args.active_player != null ? String(n.args.active_player) : active;
    }
  }
  return active;
}

/** The `gamedatas` checkpoint the adapter starts from: who's who, and the board's size. */
export function tableCheckpoint(table: BgaTableInfo, redId: string): Record<string, unknown> {
  const order = [redId, ...table.players.map((p) => p.id).filter((id) => id !== redId)];
  return {
    table_id: table.tableId,
    board_size: table.board,
    opening: table.opening,
    playerorder: order,
    players: Object.fromEntries(
      table.players.map((p) => [
        p.id,
        { id: p.id, name: p.name, color: p.id === redId ? "ff0000" : "ffff00" },
      ]),
    ),
  };
}

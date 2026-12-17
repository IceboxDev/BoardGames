/**
 * Architect's wonder side (A / B). A side is picked before any card is seen, so
 * the choice can only depend on the table: this wonder, the player count and
 * Edifice. `SIDE_TABLE` holds what side B is worth over side A there, measured
 * by paired all-Architect self-play (`sw7 sidetable`, the same numbers as
 * cpp/seven-wonders/src/sides.gen.cpp). No entry → the dealt side.
 */
import type { GameState, WonderId } from "../../types";
import { WONDER_IDS } from "../../types";
import { SIDE_TABLE } from "./sides.gen";

export function tableSide(
  playerCount: number,
  edifice: boolean,
  wonderIndex: number,
  dealt: "A" | "B",
): "A" | "B" {
  const entry = SIDE_TABLE[`${playerCount}:${edifice ? 1 : 0}:${wonderIndex}`];
  if (!entry) return dealt;
  const [dWin, dMargin] = entry;
  if (dWin !== 0) return dWin > 0 ? "B" : "A";
  if (dMargin !== 0) return dMargin > 0 ? "B" : "A";
  return dealt;
}

/** The side Architect picks for `seat` (its dealt side is `players[seat].side`). */
export function architectSide(state: GameState, seat: number): "A" | "B" {
  const p = state.players[seat];
  return tableSide(
    state.playerCount,
    state.edifices !== undefined,
    // An expansion board has no entry (index -1): it keeps the dealt side.
    WONDER_IDS.indexOf(p.wonderId as WonderId),
    p.side,
  );
}

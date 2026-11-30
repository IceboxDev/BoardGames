import type { DurakPlayerView } from "@boardgames/core/games/durak/types";

/** What a seat's plate chip says it is doing this bout. */
export type SeatRole = "attacks" | "defends" | "throws" | "passed" | "out" | "durak";

/** Who does what this bout, as the plate's chip says it. */
export function seatRole(view: DurakPlayerView, seat: number): SeatRole | null {
  const p = view.players[seat];
  if (view.phase === "game-over") return view.durak === seat ? "durak" : p.isOut ? "out" : null;
  if (p.isOut) return "out";
  if (seat === view.defenderIndex) return "defends";
  if (view.phase !== "attack") {
    if (view.actors.includes(seat)) return "throws";
    if (view.passed.includes(seat)) return "passed";
  }
  return seat === view.attackerIndex ? "attacks" : null;
}

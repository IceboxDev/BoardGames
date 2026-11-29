import type { DurakPlayerView } from "@boardgames/core/games/durak/types";

/** What a seat's plate chip says it is doing this bout. */
export type SeatRole = "attacks" | "defends" | "throws" | "passed" | "out" | "durak";

/** Who does what this bout, as the plate's chip says it. */
export function seatRole(view: DurakPlayerView, seat: number): SeatRole | null {
  const p = view.players[seat];
  if (view.phase === "game-over") return view.durak === seat ? "durak" : p.isOut ? "out" : null;
  if (p.isOut) return "out";
  if (seat === view.defenderIndex) return "defends";
  if (view.phase === "throw" || view.phase === "pile-on") {
    if (seat === view.thrower) return "throws";
    if (view.passed.includes(seat)) return "passed";
  }
  return seat === view.attackerIndex ? "attacks" : null;
}

/** The seat whose move it is, or -1. */
export function activeSeat(view: DurakPlayerView): number {
  switch (view.phase) {
    case "attack":
      return view.attackerIndex;
    case "defend":
      return view.defenderIndex;
    case "throw":
    case "pile-on":
      return view.thrower ?? -1;
    default:
      return -1;
  }
}

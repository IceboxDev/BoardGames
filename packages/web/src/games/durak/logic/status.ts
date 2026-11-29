import type { DurakPlayerView } from "@boardgames/core/games/durak/types";
import { inSentence } from "./names";
import { roomOnTable } from "./selection";

/**
 * The felt's one live line: whose move it is and what it is. Uses the seat
 * labels ("You" for the viewer) so the sentence reads from the viewer's side.
 */
export function statusLine(view: DurakPlayerView, labels: readonly string[]): string {
  const name = (seat: number | null) => (seat === null ? "" : (labels[seat] ?? ""));
  const me = (seat: number | null) => seat === view.me;
  const att = view.attackerIndex;
  const def = view.defenderIndex;
  const open = view.table.filter((p) => p.defense === null).length;
  const room = roomOnTable(view);
  switch (view.phase) {
    case "attack":
      return me(att)
        ? `Your lead against ${name(def)}`
        : `${name(att)} leads against ${inSentence(name(def))}`;
    case "defend": {
      const what = `${open} card${open === 1 ? "" : "s"} to beat`;
      return me(def)
        ? `Beat ${what.replace(" to beat", "")} or take`
        : `${name(def)} defends · ${what}`;
    }
    case "throw":
      return me(view.thrower)
        ? `All beaten · throw in ${room > 1 ? `up to ${room}` : "one more"}, or done`
        : `All beaten · ${name(view.thrower)} may throw in`;
    case "pile-on":
      return me(view.thrower)
        ? `${name(def)} takes · add up to ${room} more, or let them`
        : me(def)
          ? `You take · ${name(view.thrower)} may add more`
          : `${name(def)} takes · ${name(view.thrower)} may add more`;
    default:
      if (view.durak === null) return "Everyone went out together — no durak";
      return me(view.durak) ? "You are the durak" : `${name(view.durak)} is the durak`;
  }
}

/** "Bout 4 · 3 of 6 cards" — the table's limit, always shown. */
export function boutLine(view: DurakPlayerView): string {
  if (view.phase === "game-over") return `${view.turnCount} bouts`;
  return `Bout ${view.turnCount + 1} · ${view.table.length} of ${view.boutLimit} cards`;
}

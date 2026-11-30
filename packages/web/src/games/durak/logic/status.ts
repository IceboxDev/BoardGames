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
  const myMove = view.actors.includes(view.me);
  // In priority order, the thrower whose say it is — named so a greyed hand reads as "wait".
  const first = view.thrower !== null && !me(view.thrower) ? view.thrower : null;
  const waitFor = first !== null && !me(def) ? ` · ${name(first)} first` : "";
  const upTo = room > 1 ? `up to ${room}` : "one more";
  switch (view.phase) {
    case "attack":
      return me(att)
        ? `Your lead against ${name(def)}`
        : `${name(att)} leads against ${inSentence(name(def))}`;
    case "defend": {
      const what = `${open} card${open === 1 ? "" : "s"} to beat`;
      if (me(def)) return `Beat ${what.replace(" to beat", "")} or take`;
      if (myMove) return `${name(def)} defends · ${what} · throw in ${upTo}`;
      return `${name(def)} defends · ${what}${waitFor}`;
    }
    case "throw":
      if (myMove) return `All beaten · throw in ${upTo}, or done`;
      if (first !== null) return `All beaten · ${name(first)} may throw in`;
      return "All beaten · any more?";
    case "pile-on":
      if (myMove) return `${name(def)} takes · add ${upTo}, or let them`;
      if (me(def))
        return first !== null ? `You take · ${name(first)} may add more` : "You take · any more?";
      return first !== null
        ? `${name(def)} takes · ${name(first)} may add more`
        : `${name(def)} takes · any more?`;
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

import type { Action, Card, DurakPlayerView } from "@boardgames/core/games/durak/types";

/** What the viewer is being asked to do right now. */
export type HandMode = "lead" | "throw" | "pile-on" | "defend" | "wait";

export function handMode(view: DurakPlayerView, legal: readonly Action[]): HandMode {
  if (legal.length === 0) return "wait";
  if (legal.some((a) => a.type === "take")) return "defend";
  if (view.phase === "attack") return "lead";
  // A thrower — while the defender still works (throw-ins open early), or once all is beaten.
  return view.phase === "pile-on" ? "pile-on" : "throw";
}

/** Cards the engine lists in at least one legal move. */
export function playableIds(legal: readonly Action[]): Set<number> {
  const ids = new Set<number>();
  for (const a of legal) {
    if (a.type === "attack" || a.type === "transfer") for (const id of a.cardIds) ids.add(id);
    if (a.type === "defend") ids.add(a.cardId);
  }
  return ids;
}

/** Cards that may pass the attack on (Perevodnoy). */
export function transferIds(legal: readonly Action[]): Set<number> {
  const ids = new Set<number>();
  for (const a of legal) if (a.type === "transfer") for (const id of a.cardIds) ids.add(id);
  return ids;
}

/** How many more attack cards the table holds. */
export function roomOnTable(view: DurakPlayerView): number {
  return Math.max(0, view.boutLimit - view.table.length);
}

/** How many cards a transfer may add: the next defender's hand caps it. */
export function transferRoom(view: DurakPlayerView): number {
  const n = view.players.length;
  for (let k = 1; k < n; k++) {
    const seat = (view.defenderIndex + k) % n;
    const p = view.players[seat];
    if (p.isOut) continue;
    const firstBout = view.config.firstBoutFive && view.turnCount === 0;
    const cap = firstBout ? 5 : view.config.attackLimit === "hand" ? p.handCount : 6;
    return Math.max(0, Math.min(cap, p.handCount) - view.table.length);
  }
  return 0;
}

/**
 * The selection after clicking `card`. Opening: cards of one rank (another
 * rank starts over). Throwing in: any listed card, up to the room left.
 * Defending: one card to place — or several of the attack's rank to transfer.
 */
export function toggleCard(
  view: DurakPlayerView,
  legal: readonly Action[],
  selected: readonly number[],
  card: Card,
): number[] {
  const mode = handMode(view, legal);
  if (!playableIds(legal).has(card.id)) return [...selected];
  const has = selected.includes(card.id);
  if (has) return selected.filter((id) => id !== card.id);
  const byId = new Map(view.hand.map((c) => [c.id, c]));
  switch (mode) {
    case "lead": {
      const rank = selected.length > 0 ? byId.get(selected[0])?.rank : undefined;
      if (rank !== undefined && rank !== card.rank) return [card.id];
      return selected.length >= view.boutLimit ? [...selected] : [...selected, card.id];
    }
    case "throw":
    case "pile-on":
      return selected.length >= roomOnTable(view) ? [...selected] : [...selected, card.id];
    case "defend": {
      const transfer = transferIds(legal);
      const allTransfer = [...selected, card.id].every((id) => transfer.has(id));
      if (allTransfer && selected.length > 0 && selected.length < transferRoom(view)) {
        return [...selected, card.id];
      }
      return [card.id];
    }
    default:
      return [];
  }
}

/** The attack / throw-in the selection makes, if it is one. */
export function attackFromSelection(
  view: DurakPlayerView,
  legal: readonly Action[],
  selected: readonly number[],
): Action | null {
  const mode = handMode(view, legal);
  if (selected.length === 0 || (mode !== "lead" && mode !== "throw" && mode !== "pile-on")) {
    return null;
  }
  const playable = playableIds(legal);
  if (!selected.every((id) => playable.has(id))) return null;
  if (mode === "lead") {
    const ranks = new Set(selected.map((id) => view.hand.find((c) => c.id === id)?.rank));
    if (ranks.size !== 1 || selected.length > view.boutLimit) return null;
  } else if (selected.length > roomOnTable(view)) return null;
  return { type: "attack", cardIds: [...selected].sort((a, b) => a - b) };
}

/** The transfer the selection makes, if it is one. */
export function transferFromSelection(
  view: DurakPlayerView,
  legal: readonly Action[],
  selected: readonly number[],
): Action | null {
  if (selected.length === 0) return null;
  const ids = transferIds(legal);
  if (!selected.every((id) => ids.has(id)) || selected.length > transferRoom(view)) return null;
  return { type: "transfer", cardIds: [...selected].sort((a, b) => a - b) };
}

/** The open attacks the one selected card beats (empty unless exactly one card is selected). */
export function defendTargets(legal: readonly Action[], selected: readonly number[]): number[] {
  if (selected.length !== 1) return [];
  return legal.flatMap((a) =>
    a.type === "defend" && a.cardId === selected[0] ? [a.attackIndex] : [],
  );
}

import type { DurakPlayerView, Rank, Suit } from "@boardgames/core/games/durak/types";

/** Where a card is, as far as the viewer can tell. */
export type CardWhere = "mine" | "table" | "beaten" | "held" | "stock" | "unseen";

export interface TrackedCard {
  where: CardWhere;
  /** For `held`: the seat everyone saw pick it up (or draw the trump). */
  seat?: number;
}

/** Every card of the deck from the viewer's side, keyed `<suit>-<rank>`. */
export function trackCards(view: DurakPlayerView): Map<string, TrackedCard> {
  const map = new Map<string, TrackedCard>();
  const key = (suit: Suit, rank: Rank) => `${suit}-${rank}`;
  if (view.drawPileCount > 0) {
    map.set(key(view.trumpCard.suit, view.trumpCard.rank), { where: "stock" });
  }
  for (const c of view.discardPile) map.set(key(c.suit, c.rank), { where: "beaten" });
  for (const p of view.table) {
    map.set(key(p.attack.suit, p.attack.rank), { where: "table" });
    if (p.defense) map.set(key(p.defense.suit, p.defense.rank), { where: "table" });
  }
  view.players.forEach((p, seat) => {
    if (seat === view.me) return;
    for (const c of p.known) map.set(key(c.suit, c.rank), { where: "held", seat });
  });
  for (const c of view.hand) map.set(key(c.suit, c.rank), { where: "mine" });
  return map;
}

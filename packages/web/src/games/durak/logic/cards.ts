import type { Card, Rank, Suit } from "@boardgames/core/games/durak/types";
import { RANK_LABELS, SUIT_SYMBOLS } from "@boardgames/core/games/durak/types";

const svgModules = import.meta.glob<string>("../../../assets/playing-cards/*.svg", {
  eager: true,
  import: "default",
});

const RANK_FILE_NAMES: Record<Rank, string> = {
  6: "6",
  7: "7",
  8: "8",
  9: "9",
  10: "10",
  11: "jack",
  12: "queen",
  13: "king",
  14: "ace",
};

export function cardSvg(rank: Rank, suit: Suit): string {
  return svgModules[`../../../assets/playing-cards/${RANK_FILE_NAMES[rank]}_of_${suit}.svg`] ?? "";
}

const RANK_WORDS: Record<Rank, string> = {
  6: "Six",
  7: "Seven",
  8: "Eight",
  9: "Nine",
  10: "Ten",
  11: "Jack",
  12: "Queen",
  13: "King",
  14: "Ace",
};

/** "7♠" */
export function cardShort(card: Card): string {
  return `${RANK_LABELS[card.rank]}${SUIT_SYMBOLS[card.suit]}`;
}

/** "Seven of spades" */
export function cardSpoken(card: Card): string {
  return `${RANK_WORDS[card.rank]} of ${card.suit}`;
}

/** "7♠ 7♥" */
export function cardsShort(cards: readonly Card[]): string {
  return cards.map(cardShort).join(" ");
}

/** Plural rank word, "sevens". */
export function rankPlural(rank: Rank): string {
  const w = RANK_WORDS[rank].toLowerCase();
  return w === "six" ? "sixes" : `${w}s`;
}

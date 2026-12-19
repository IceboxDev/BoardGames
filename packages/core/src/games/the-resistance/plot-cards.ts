/**
 * The Plot Thickens: 15 cards of 9 kinds. Browser-safe.
 */

import { z } from "zod";
import { PLOT_DECK_5_6 } from "./rulings";

export const PLOT_CARD_IDS = [
  "overheard-conversation",
  "opinion-maker",
  "establish-confidence",
  "open-up",
  "no-confidence",
  "keeping-a-close-eye",
  "strong-leader",
  "in-the-spotlight",
  "take-responsibility",
] as const;

export const PlotCardIdSchema = z.enum(PLOT_CARD_IDS);
export type PlotCardId = z.infer<typeof PlotCardIdSchema>;

/** ★ used at once · 1 held until used · □ stays in play. */
export type PlotKind = "now" | "held" | "permanent";

export interface PlotCardInfo {
  readonly label: string;
  readonly kind: PlotKind;
  readonly count: number;
  readonly effect: string;
}

export const PLOT_CARDS: Record<PlotCardId, PlotCardInfo> = {
  "overheard-conversation": {
    label: "Overheard Conversation",
    kind: "now",
    count: 2,
    effect: "Look at the loyalty of one of your neighbours.",
  },
  "opinion-maker": {
    label: "Opinion Maker",
    kind: "permanent",
    count: 2,
    effect: "For the rest of the game you vote first, in the open.",
  },
  "establish-confidence": {
    label: "Establish Confidence",
    kind: "now",
    count: 1,
    effect: "The leader shows their loyalty to a player of their choice.",
  },
  "open-up": {
    label: "Open Up",
    kind: "now",
    count: 1,
    effect: "Show your loyalty to a player of your choice.",
  },
  "no-confidence": {
    label: "No Confidence",
    kind: "held",
    count: 3,
    effect: "Reject a team that was just approved. Counts as a failed vote.",
  },
  "keeping-a-close-eye": {
    label: "Keeping a Close Eye on You",
    kind: "held",
    count: 2,
    effect: "Look at one played mission card.",
  },
  "strong-leader": {
    label: "Strong Leader",
    kind: "held",
    count: 2,
    effect: "Take the lead before the leader acts.",
  },
  "in-the-spotlight": {
    label: "In the Spotlight",
    kind: "held",
    count: 1,
    effect: "Make one team member play their mission card face up.",
  },
  "take-responsibility": {
    label: "Take Responsibility",
    kind: "now",
    count: 1,
    effect: "Take a plot card from another player.",
  },
};

/** Cards each round's leader draws: 1 at 5–6, 2 at 7–8, 3 at 9–10. */
export function plotDrawCount(playerCount: number): number {
  return playerCount <= 6 ? 1 : playerCount <= 8 ? 2 : 3;
}

/** The deck for a table: all 15 at 7+, the ruled seven at 5–6 (`rulings.ts`). */
export function plotDeckFor(playerCount: number): PlotCardId[] {
  if (playerCount <= 6) return [...PLOT_DECK_5_6];
  return PLOT_CARD_IDS.flatMap((id) => Array<PlotCardId>(PLOT_CARDS[id].count).fill(id));
}

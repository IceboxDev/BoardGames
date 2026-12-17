import type {
  SevenWondersPlayerBoardView,
  SevenWondersPlayerView,
} from "@boardgames/core/games/7-wonders/machine";
import type { CardId, ExpansionFlags, Fleet } from "@boardgames/core/games/7-wonders/types";
import { cardIdName, isLeaderCardId, leaderNameOf } from "@boardgames/core/games/7-wonders/types";
import type { ScoreFlags } from "../card-utils";

const NONE: ExpansionFlags = { leaders: false, cities: false, armada: false };

/** Which of Leaders / Cities / Armada this game plays (all off in a base game). */
export function expansionFlagsOf(view: Pick<SevenWondersPlayerView, "expansion">): ExpansionFlags {
  return view.expansion?.expansions ?? NONE;
}

/** The score pad's flags for a view: Edifice plus the three. */
export function scoreFlagsOf(
  view: Pick<SevenWondersPlayerView, "expansion" | "edifices">,
): ScoreFlags {
  return { edifice: Boolean(view.edifices), ...expansionFlagsOf(view) };
}

/** A card id that may be a Leader (`leader:<name>`): its printed name either way. */
export function cardLabel(id: CardId): string {
  return isLeaderCardId(id) ? leaderNameOf(id) : cardIdName(id);
}

export const FLEET_LABEL: Record<Fleet, string> = {
  red: "Red Fleet",
  yellow: "Yellow Fleet",
  blue: "Blue Fleet",
  green: "Green Fleet",
};

/** What each Fleet's track brings, in a word (ARMADA.md). */
export const FLEET_ROLE: Record<Fleet, string> = {
  red: "naval strength",
  yellow: "commerce and taxes",
  blue: "points",
  green: "islands",
};

export const FLEET_HEX: Record<Fleet, string> = {
  red: "#dc4b4b",
  yellow: "#d9a520",
  blue: "#3b82f6",
  green: "#3fa860",
};

/** A city's Military Victory tokens (positive) and Defeat tokens (negative). */
export function victoryTokens(p: SevenWondersPlayerBoardView): number[] {
  return p.militaryTokens.filter((t) => t > 0);
}

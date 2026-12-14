/** The AI ladder's ids and words — browse-safe, shared by the manifest and the engine. */

export const AI_STRATEGY_IDS = ["blocker", "lookahead", "deep", "perfect"] as const;
export type AIStrategyId = (typeof AI_STRATEGY_IDS)[number];

export const AI_STRATEGY_LABELS: Record<AIStrategyId, string> = {
  blocker: "Sentry",
  lookahead: "Tactician",
  deep: "Deep Search",
  perfect: "Oracle",
};

export const AI_STRATEGY_DESCRIPTIONS: Record<AIStrategyId, string> = {
  blocker: "Takes a win when it sees one and blocks yours, but plans nothing.",
  lookahead: "Searches six moves ahead and builds threats.",
  deep: "A much deeper search that sets traps several moves out.",
  perfect:
    "Never misplays where the board can be solved — 6×5 and 7×6 from the first disc, the bigger boards in the endgame — and varies its play from game to game. Before that (and in PopOut) it plays the deepest search.",
};

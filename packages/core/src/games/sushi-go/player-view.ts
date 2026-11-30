import type { NashAnalysis } from "./ai/nash";
import type { ActionLogEntry, Card, GamePhase, GameState, RevealedCards } from "./types";

// ---------------------------------------------------------------------------
// Player view (hidden info stripped)
// ---------------------------------------------------------------------------

export interface SushiGoPlayerView {
  phase: GamePhase;
  round: number;
  turn: number;
  playerCount: number;
  hand: Card[];
  hasSelected: boolean;
  strategyId?: string;
  players: {
    index: number;
    handCount: number;
    hand?: Card[];
    hasSelected: boolean;
    tableau: Card[];
    wasabiBoostedNigiriIds: number[];
    unusedWasabi: number;
    puddings: number;
  }[];
  lastRevealed: RevealedCards[];
  roundScores: number[][];
  totalScores: number[];
  actionLog: ActionLogEntry[];
  nashAnalysis: NashAnalysis | null;
}

/** What `player` sees of a state; the machine adds its AI's id and last Nash solve. */
export function buildSushiGoPlayerView(
  gs: GameState,
  player: number,
  extras: { strategyId?: string; nashAnalysis: NashAnalysis | null } = { nashAnalysis: null },
): SushiGoPlayerView {
  // In 2-player games from turn 2+, both hands are known (perfect info after first swap)
  const showAllHands = gs.playerCount === 2 && gs.turn >= 2;
  return {
    phase: gs.phase,
    round: gs.round,
    turn: gs.turn,
    playerCount: gs.playerCount,
    hand: gs.players[player]?.hand ?? [],
    hasSelected: gs.selections[player] !== null,
    strategyId: extras.strategyId,
    players: gs.players.map((p, i) => ({
      index: i,
      handCount: p.hand.length,
      hand: showAllHands || i === player ? p.hand : undefined,
      hasSelected: gs.selections[i] !== null,
      tableau: p.tableau,
      wasabiBoostedNigiriIds: p.wasabiBoostedNigiriIds,
      unusedWasabi: p.unusedWasabi,
      puddings: p.puddings,
    })),
    lastRevealed: gs.lastRevealed,
    roundScores: gs.roundScores,
    totalScores: gs.totalScores,
    actionLog: gs.actionLog,
    nashAnalysis: extras.nashAnalysis,
  };
}

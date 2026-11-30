import { FULL_DECK } from "./ai/knowledge";
import { getActors } from "./rules";
import type { DurakPlayerView, GameState } from "./types";

/** What `player` sees (-1 = a spectator: no hand). Only other hands are hidden. */
export function buildPlayerView(gs: GameState, player: number): DurakPlayerView {
  return {
    config: gs.config,
    phase: gs.phase,
    me: player,
    hand: gs.players[player]?.hand ?? [],
    trumpCard: gs.trumpCard,
    trumpSuit: gs.trumpSuit,
    table: gs.table,
    drawPileCount: gs.drawPile.length,
    discardPile: gs.discardPile,
    players: gs.players.map((p, i) => ({
      index: p.index,
      type: p.type,
      handCount: p.hand.length,
      isOut: p.isOut,
      aiStrategy: p.aiStrategy,
      known: gs.known[i].map((id) => FULL_DECK[id]),
    })),
    attackerIndex: gs.attackerIndex,
    defenderIndex: gs.defenderIndex,
    boutLimit: gs.boutLimit,
    thrower: gs.thrower,
    passed: gs.passed,
    actors: getActors(gs),
    turnCount: gs.turnCount,
    outOrder: gs.outOrder,
    durak: gs.durak,
    lastBout: gs.lastBout,
    stats: gs.stats,
    handHistory: gs.handHistory,
    finalHands: gs.phase === "game-over" ? gs.players.map((p) => p.hand) : null,
    actionLog: gs.actionLog,
  };
}

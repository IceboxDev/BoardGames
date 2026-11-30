import { describe, expect, it } from "vitest";
import { createRng } from "../../lib/rng";
import { buildDeck } from "./deck";
import { applyAction, createInitialState, DEFAULT_CONFIG } from "./game-engine";
import { type DurakContext, nextAiMove } from "./machine";
import { reactionMs } from "./reaction";
import type { AIStrategyId, DurakConfig } from "./types";

const context = (strategies: (AIStrategyId | null)[], config: Partial<DurakConfig> = {}) => {
  const gameState = createInitialState(strategies.length, strategies, 11, {
    ...DEFAULT_CONFIG,
    ...config,
  });
  return { gameState, seed: 11, strategies, moves: [], seenBouts: 0 } as DurakContext;
};

describe("AI reaction time", () => {
  it("waits for a person whose move it is", () => {
    const ctx = context([null, null]);
    expect(nextAiMove(ctx)).toBeNull();
  });

  it("pauses a human-ish moment on its own turn, the same pause every replay", () => {
    const ctx = context(["shark", "shark", "shark"]);
    const a = nextAiMove(ctx);
    expect(a?.seat).toBe(ctx.gameState.attackerIndex);
    expect(a?.delay).toBeGreaterThanOrEqual(600);
    expect(a?.delay).toBeLessThanOrEqual(1300);
    expect(nextAiMove(ctx)).toEqual(a);
  });

  it("races slower and wider, quicker the stronger the AI", () => {
    const deck = buildDeck();
    const card = (rank: number, suit: string) =>
      deck.find((c) => c.rank === rank && c.suit === suit) ?? deck[0];
    const race = (strategy: AIStrategyId) => {
      const { gameState: gs } = context([null, null, strategy], {
        throwInOpens: "any-time",
        throwOrder: "fastest",
      });
      gs.attackerIndex = 0;
      gs.defenderIndex = 1;
      gs.players[0].hand = [card(7, "spades"), card(13, "diamonds")];
      gs.players[1].hand = [card(8, "spades"), card(9, "spades")];
      gs.players[2].hand = [card(7, "hearts"), card(12, "diamonds")];
      applyAction(gs, { type: "attack", cardIds: [card(7, "spades").id] }, 0);
      const rng = createRng(5);
      return Array.from({ length: 200 }, () => reactionMs(gs, 2, rng));
    };
    const rookie = race("heuristic-v1");
    const shark = race("shark");
    expect(Math.min(...rookie)).toBeGreaterThanOrEqual(1500);
    expect(Math.max(...rookie)).toBeLessThanOrEqual(3000);
    expect(Math.min(...shark)).toBeGreaterThanOrEqual(800);
    expect(Math.max(...shark)).toBeLessThanOrEqual(1800);
    expect(new Set(shark).size).toBeGreaterThan(50);
  });
});

import { applyPendingAction, applyReveal } from "../../game-engine";
import type { GameState, Selection, SevenWondersAction } from "../../types";
import { leaderCardId } from "../../types";

/**
 * The table right after `seat` makes `action`, as the engine itself would
 * leave it — the real `applyReveal` / `applyPendingAction`, so the heuristic
 * can never drift from the rules. Every other seat is given a stand-in pick
 * (selling its first card): a play's own consequences for `seat` (coins,
 * placement, instant coins, Edifice pawn, the war after a sixth pick) don't
 * depend on what the others pick, and their real picks are hidden anyway —
 * any choice they already made is ignored, never read. `action` must be one
 * `getLegalActions` offered (the reveal trusts its selections); `null` when
 * the engine throws all the same.
 */
export function projectPlay(
  state: GameState,
  seat: number,
  action: SevenWondersAction,
): GameState | null {
  try {
    if (state.phase === "pending") return applyPendingAction(state, seat, action);
    if (state.phase !== "selecting") return null;
    if (state.expansions) return projectExpansionPlay(state, seat, action);
    const selections: Selection[] = state.hands.map((hand, i) => {
      if (i === seat) return action;
      const stand = hand[0];
      if (stand === undefined) throw new Error(`seat ${i} has no card to stand in with`);
      return { type: "discard", cardId: stand };
    });
    return applyReveal({ ...state, selections, phase: "revealing" });
  } catch {
    return null;
  }
}

/**
 * `projectPlay` in a Leaders / Cities / Armada game: every other seat stands in
 * with a move that is always legal (selling its first card or Leader, keeping
 * the first Leader of a draft, paying nothing of a Coin loss), as if it had not
 * chosen yet.
 */
function projectExpansionPlay(
  state: GameState,
  seat: number,
  action: SevenWondersAction,
): GameState | null {
  const selections: Selection[] = state.selections.map((_, i) =>
    i === seat ? action : standIn(state, i),
  );
  return applyReveal({ ...state, selections, phase: "revealing" });
}

function standIn(state: GameState, seat: number): Selection {
  switch (state.step) {
    case "draft": {
      const leader = state.leaderDraft?.[seat]?.[0];
      if (leader === undefined) throw new Error(`seat ${seat} has no Leader to draft`);
      return { type: "draft-leader", leader };
    }
    case "recruit": {
      const leader = state.players[seat].leaderHand?.[0];
      return leader === undefined
        ? { type: "skip-pending" }
        : { type: "discard", cardId: leaderCardId(leader) };
    }
    case "coin-loss":
      return { type: "pay-loss", coins: 0 };
    default: {
      const card = state.hands[seat][0];
      if (card === undefined) throw new Error(`seat ${seat} has no card to stand in with`);
      return { type: "discard", cardId: card };
    }
  }
}

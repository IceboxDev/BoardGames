import { applyPendingAction, applyReveal } from "../../game-engine";
import type { GameState, Selection, SevenWondersAction } from "../../types";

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

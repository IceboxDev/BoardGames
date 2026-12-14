/**
 * The learned AI's move (Scholar): a port of `rlPolicyMove` at temperature 0
 * (cpp/seven-wonders/src/rl.cpp). At a card selection its actions are one per
 * (card type, play / wonder stage / sell) present in the legal moves; each is
 * played by one representative move — a free build, else the chain, else the
 * cheapest trade (fewest coins to neighbours; the first of equals in the
 * engine's order). It plays the action whose logit is highest (the first of
 * equals). Everything else — the wonder side, a Halikarnassos pick from the
 * discard, a pending skip — is Architect's.
 */
import { getLegalActions } from "../../rules";
import type { GameState, SevenWondersAction } from "../../types";
import { heuristicAction } from "../heuristic";
import { cardTypeIndex, learnedFeatures } from "./features";
import { forward, type PolicyNet } from "./net";

interface PolicyAction {
  index: number;
  action: SevenWondersAction;
  rank: number;
}

function payRank(action: SevenWondersAction): number {
  const inner = action.type === "play-seventh" ? action.action : action;
  if (inner.type === "discard") return 0;
  if (inner.type === "play-card") {
    if (inner.payment.kind === "free-build") return 0;
    if (inner.payment.kind === "chain") return 1;
    return 2 + inner.payment.left + inner.payment.right;
  }
  if (inner.type === "build-wonder") return 2 + inner.payment.left + inner.payment.right;
  return 0;
}

function policyIndex(action: SevenWondersAction): number {
  const inner = action.type === "play-seventh" ? action.action : action;
  if (inner.type === "play-card") return cardTypeIndex(inner.cardId) * 3;
  if (inner.type === "build-wonder") return cardTypeIndex(inner.cardId) * 3 + 1;
  if (inner.type === "discard") return cardTypeIndex(inner.cardId) * 3 + 2;
  return -1;
}

/** The policy's actions for `seat`: empty outside its own card selection. */
export function learnedActions(state: GameState, seat: number): PolicyAction[] {
  if (state.phase !== "selecting" || state.selections[seat] !== null) return [];
  const out: PolicyAction[] = [];
  for (const action of getLegalActions(state, seat)) {
    const index = policyIndex(action);
    if (index < 0) continue;
    const rank = payRank(action);
    const at = out.find((a) => a.index === index);
    if (!at) out.push({ index, action, rank });
    else if (rank < at.rank) {
      at.action = action;
      at.rank = rank;
    }
  }
  return out;
}

/** Scholar's move for `seat` with the given net (Architect's outside a card selection). */
export function learnedAction(
  state: GameState,
  seat: number,
  net: PolicyNet,
): SevenWondersAction | null {
  const acts = learnedActions(state, seat);
  if (acts.length === 0) return heuristicAction(state, seat);
  const logits = forward(net, learnedFeatures(state, seat));
  let best = 0;
  for (let k = 1; k < acts.length; k++)
    if (logits[acts[k].index] > logits[acts[best].index]) best = k;
  return acts[best].action;
}

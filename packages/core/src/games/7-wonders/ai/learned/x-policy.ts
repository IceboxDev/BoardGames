/**
 * Scholar in Leaders / Cities / Armada games: a port of `xPolicyActions` /
 * `xPolicyMove` at temperature 0 (cpp/seven-wonders/src/xpolicy.cpp; the action
 * layout is documented in include/sw/xpolicy.hpp). It decides every move of an
 * expansion game: the draft, Recruitment, Age cards, the Coin-loss choice and every
 * pending choice. Each kind of move has one index; at a decision the legal moves are
 * grouped by index and each group is played by its first move of least payment rank
 * (a free build, else the chain, else the fewest Coins paid to anyone). The net picks
 * the group with the highest logit (the first of equals).
 */
import { getLegalActions } from "../../rules";
import type { GameState, Payment, SevenWondersAction } from "../../types";
import { FLEETS, isLeaderCardId, leaderNameOf } from "../../types";
import { forward, loadLearnedXNet, type PolicyNet } from "./net";
import { islandIndex, leaderIndex, xCardType, xLearnedFeatures } from "./x-features";

export const XA = {
  card: 0,
  cardX: 438,
  leader: 876,
  draft: 1151,
  entomb: 1206,
  discard: 1261,
  skip: 1407,
  fleet: 1408,
  fleets: 1412,
  island: 1428,
  payLoss: 1455,
  victory: 1480,
} as const;

/** The policy index of a legal move (-1: none, e.g. a side choice). */
export function xPolicyIndex(action: SevenWondersAction): number {
  const a = action.type === "play-seventh" ? action.action : action;
  switch (a.type) {
    case "play-card": {
      const t = xCardType(a.cardId);
      return a.fleet !== undefined ? XA.cardX + t * 3 : XA.card + t * 3;
    }
    case "build-wonder":
      if (isLeaderCardId(a.cardId))
        return (
          XA.leader + leaderIndex(leaderNameOf(a.cardId)) * 5 + (a.fleet !== undefined ? 2 : 1)
        );
      return (a.fleet !== undefined ? XA.cardX : XA.card) + xCardType(a.cardId) * 3 + 1;
    case "discard":
      if (isLeaderCardId(a.cardId))
        return XA.leader + leaderIndex(leaderNameOf(a.cardId)) * 5 + (a.sellFor ? 4 : 3);
      return (a.sellFor ? XA.cardX : XA.card) + xCardType(a.cardId) * 3 + 2;
    case "recruit":
      return XA.leader + leaderIndex(a.leader) * 5;
    case "draft-leader":
      return XA.draft + leaderIndex(a.leader);
    case "entomb":
      return XA.entomb + leaderIndex(a.leader);
    case "pick-discard":
      return XA.discard + xCardType(a.cardId);
    case "skip-pending":
      return XA.skip;
    case "choose-fleet":
      return XA.fleet + FLEETS.indexOf(a.fleet);
    case "choose-fleets":
      return XA.fleets + a.fleets.reduce((m, f) => m | (1 << FLEETS.indexOf(f)), 0);
    case "pick-island":
      return XA.island + islandIndex(a.island);
    case "pay-loss":
      return XA.payLoss + Math.min(a.coins, 24);
    case "give-victory":
      return XA.victory + Math.min(a.value, 7);
    default:
      return -1;
  }
}

function payRank(action: SevenWondersAction): number {
  const a = action.type === "play-seventh" ? action.action : action;
  if (a.type !== "play-card" && a.type !== "build-wonder") return 0;
  const pay: Payment = a.payment;
  if (pay.kind === "free-build") return 0;
  if (pay.kind === "chain") return 1;
  return 2 + pay.left + pay.right + (pay.farLeft ?? 0) + (pay.farRight ?? 0) + (pay.bank ?? 0);
}

export interface XPolicyAction {
  index: number;
  action: SevenWondersAction;
  rank: number;
}

/** The policy's actions for `seat` at its current decision (empty when it has none). */
export function xLearnedActions(
  state: GameState,
  seat: number,
  legal: readonly SevenWondersAction[] = getLegalActions(state, seat),
): XPolicyAction[] {
  const out: XPolicyAction[] = [];
  for (const action of legal) {
    const index = xPolicyIndex(action);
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

/** Scholar's move for `seat` in an expansion game with an SWP3 net (null: no move). */
export function xLearnedAction(
  state: GameState,
  seat: number,
  net: PolicyNet,
): SevenWondersAction | null {
  const acts = xLearnedActions(state, seat);
  if (acts.length === 0) return getLegalActions(state, seat)[0] ?? null;
  if (acts.length === 1) return acts[0].action;
  const logits = forward(net, xLearnedFeatures(state, seat));
  let best = 0;
  for (let k = 1; k < acts.length; k++)
    if (logits[acts[k].index] > logits[acts[best].index]) best = k;
  return acts[best].action;
}

/**
 * Scholar's move in an expansion game for the live AI (`agent.ts`): the embedded SWP3 net's
 * choice, or null when no net is embedded yet or the decision has no policy action (a side
 * choice) — the seat then plays as Mason.
 */
export async function scholarXAction(
  state: GameState,
  seat: number,
): Promise<SevenWondersAction | null> {
  const net = await loadLearnedXNet().catch(() => null);
  if (!net) return null;
  const legal = getLegalActions(state, seat);
  const acts = xLearnedActions(state, seat, legal);
  if (acts.length === 0) return null;
  if (acts.length === 1) return acts[0].action;
  const logits = forward(net, xLearnedFeatures(state, seat));
  let best = 0;
  for (let k = 1; k < acts.length; k++)
    if (logits[acts[k].index] > logits[acts[best].index]) best = k;
  return acts[best].action;
}

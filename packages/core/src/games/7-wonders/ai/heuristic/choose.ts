import { getLegalActions } from "../../rules";
import { scoreFinal } from "../../scoring";
import type { CardId, GameState, SevenWondersAction } from "../../types";
import { leftOf, passDirection, rightOf, TURNS_PER_AGE } from "../../types";
import { evaluateSeat } from "./evaluate";
import { makePricer, type Pricer } from "./features";
import { projectPlay } from "./project";
import { architectSide } from "./sides";
import { type HeuristicWeights, WEIGHTS } from "./weights";

/** The card an action takes out of the hand (none for a skip or a side choice). */
function cardOf(action: SevenWondersAction): CardId | null {
  switch (action.type) {
    case "play-card":
    case "build-wonder":
    case "discard":
    case "pick-discard":
      return action.cardId;
    case "play-seventh":
      return action.action.cardId;
    default:
      return null;
  }
}

/** Coins an action hands to each neighbour. */
function tradeOf(action: SevenWondersAction): { left: number; right: number } {
  const inner = action.type === "play-seventh" ? action.action : action;
  if (inner.type === "discard") return { left: 0, right: 0 };
  if (inner.type !== "play-card" && inner.type !== "build-wonder") return { left: 0, right: 0 };
  return inner.payment.kind === "resources"
    ? { left: inner.payment.left, right: inner.payment.right }
    : { left: 0, right: 0 };
}

/** Value of `action` for `seat`: its position after the play, as the engine leaves it. */
function valueAfter(
  state: GameState,
  seat: number,
  action: SevenWondersAction,
  w: HeuristicWeights,
  pricer: Pricer,
): number {
  const next = projectPlay(state, seat, action);
  return next ? evaluateSeat(next, seat, w, pricer).total : Number.NEGATIVE_INFINITY;
}

/**
 * Hate-drafting: what each card in my hand is worth to the city I pass the
 * hand to, above the best other card it would find there. Only my hand and
 * that city's public board are read.
 */
function denialByCard(
  state: GameState,
  seat: number,
  w: HeuristicWeights,
  pricer: Pricer,
): Map<CardId, number> {
  const out = new Map<CardId, number>();
  const hand = state.hands[seat];
  if (state.phase !== "selecting" || state.turn >= TURNS_PER_AGE || hand.length < 2) return out;
  const n = state.playerCount;
  const next = passDirection(state.age) === "left" ? leftOf(seat, n) : rightOf(seat, n);
  // Their view of my hand, on their board as it stands.
  const theirs: GameState = {
    ...state,
    hands: state.hands.map((h, i) => (i === next ? [...hand] : h)),
    selections: state.selections.map(() => null),
  };
  const best = new Map<CardId, number>();
  for (const action of getLegalActions(theirs, next)) {
    const card = cardOf(action);
    if (!card) continue;
    const v = valueAfter(theirs, next, action, w, pricer);
    if (v > (best.get(card) ?? Number.NEGATIVE_INFINITY)) best.set(card, v);
  }
  const share = w.denial[n] ?? 0.3;
  for (const card of hand) {
    const mine = best.get(card) ?? Number.NEGATIVE_INFINITY;
    let other = Number.NEGATIVE_INFINITY;
    for (const [c, v] of best) if (c !== card && v > other) other = v;
    const loss = Number.isFinite(mine) && Number.isFinite(other) ? Math.max(0, mine - other) : 0;
    out.set(card, share * loss);
  }
  return out;
}

/**
 * Architect, the heuristic AI: every legal action is played through the real
 * engine and the seat's position after it is scored in VP-equivalents
 * (`evaluateSeat`), plus what taking a card denies the next city, minus what
 * paying a neighbour feeds them. The best scorer wins; ties go to the first
 * in the engine's own order, so the same position always gets the same move.
 */
export function heuristicAction(
  state: GameState,
  seat: number,
  weights: HeuristicWeights = WEIGHTS,
): SevenWondersAction | null {
  // Sides are picked before any card is seen: by the side table alone.
  if (state.phase === "choosing-sides") {
    if (state.sideChoices?.[seat] !== null) return null;
    return { type: "choose-side", side: architectSide(state, seat) };
  }
  const legal = getLegalActions(state, seat);
  if (legal.length <= 1) return legal[0] ?? null;
  const pricer = makePricer();
  const denial = denialByCard(state, seat, weights, pricer);

  // Feeding: coins to a leading neighbour hurt more than coins to a trailing one.
  const n = state.playerCount;
  const totals = scoreFinal(state).map((b) => b.total);
  const top = Math.max(...totals.filter((_, i) => i !== seat));
  const feedRate = (nb: number) =>
    (weights.feeding / 3) * (totals[nb] >= top ? 1 + weights.leaderBoost : 1);

  let bestAction: SevenWondersAction | null = null;
  let bestValue = Number.NEGATIVE_INFINITY;
  for (const action of legal) {
    let v = valueAfter(state, seat, action, weights, pricer);
    const card = cardOf(action);
    if (card) v += denial.get(card) ?? 0;
    const paid = tradeOf(action);
    v -= paid.left * feedRate(leftOf(seat, n)) + paid.right * feedRate(rightOf(seat, n));
    if (v > bestValue) {
      bestValue = v;
      bestAction = action;
    }
  }
  return bestAction ?? legal[0];
}

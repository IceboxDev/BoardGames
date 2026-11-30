import type { SevenWondersPlayerView } from "@boardgames/core/games/7-wonders/machine";
import {
  type Purchases,
  purchasesForSplit,
  tradeableChoices,
  tradeCostFor,
} from "@boardgames/core/games/7-wonders/payment";
import { leftOf, rightOf } from "@boardgames/core/games/7-wonders/types";
import { getWonderDef } from "@boardgames/core/games/7-wonders/wonders";
import { defOf } from "../card-utils";
import type { PaymentPick } from "./useDraftInteraction";

/**
 * What each way of paying in a payment pick buys from each neighbour, aligned
 * with `pick.options` (null for a free way, or one no assignment explains).
 * Everything it reads is public: your production, the neighbours' brown and
 * grey cards, your discounts.
 */
export function paymentPurchases(
  view: SevenWondersPlayerView,
  me: number,
  pick: Pick<PaymentPick, "cardId" | "intent" | "options">,
): (Purchases | null)[] {
  const player = view.players[me];
  if (!player) return pick.options.map(() => null);
  const n = view.playerCount;
  const cost =
    pick.intent === "play"
      ? defOf(pick.cardId).cost
      : getWonderDef(player.wonderId).sides[player.side].stages[player.stagesBuilt]?.cost;
  if (!cost) return pick.options.map(() => null);
  const left = tradeableChoices(view.players[leftOf(me, n)]);
  const right = tradeableChoices(view.players[rightOf(me, n)]);
  return pick.options.map((payment) =>
    payment.kind === "resources" && payment.left + payment.right > 0
      ? purchasesForSplit(
          player.production,
          left,
          right,
          (side, resource) => tradeCostFor(player, side, resource),
          cost,
          payment,
        )
      : null,
  );
}

import { DuetReplayLogSchema } from "@boardgames/core/games/codenames-duet/record";
import { useMemo } from "react";
import { EmptyState } from "../../../components/ui";
import { ReviewScreen } from "../../codenames/table";
import type { ReplayProps } from "../../types";
import { buildDuetReview, duetDetail, duetSeatNames } from "../logic";

export default function DuetReplay({ game, onBack, match }: ReplayProps) {
  const parsed = useMemo(() => DuetReplayLogSchema.safeParse(game), [game]);
  const model = useMemo(
    () =>
      parsed.success
        ? buildDuetReview({
            words: parsed.data.words,
            key: parsed.data.key,
            turns: parsed.data.turns,
            tokensTotal: parsed.data.tokensTotal,
            tiers: parsed.data.ai,
            names: duetSeatNames(
              parsed.data.ai.map((tier, seat) => {
                const s = match?.seats.find((x) => x.seat === seat);
                return { kind: tier ? "ai" : "human", name: s?.name ?? null };
              }),
            ),
          })
        : null,
    [parsed, match],
  );
  if (!parsed.success || !model) {
    return <EmptyState title="This replay can't be shown" description="Its format is unknown." />;
  }
  const { result } = parsed.data;
  return (
    <ReviewScreen
      title={result.won ? "Mission accomplished" : "Mission failed"}
      tone="neutral"
      detail={duetDetail(result)}
      {...(onBack ? { onBack } : {})}
      model={model}
    />
  );
}

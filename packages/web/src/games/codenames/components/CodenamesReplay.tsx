import { CodenamesReplayLogSchema } from "@boardgames/core/games/codenames/record";
import { useMemo } from "react";
import { EmptyState } from "../../../components/ui";
import type { ReplayProps } from "../../types";
import { teamName } from "../logic/labels";
import { buildClassicReview, classicDetail } from "../logic/review";
import { ReviewScreen } from "../table";

// A saved game, on the same debrief as the game-over screen, people named as
// in Duet's replay (from the match's seats).

export default function CodenamesReplay({ game, onBack, match }: ReplayProps) {
  const parsed = useMemo(() => CodenamesReplayLogSchema.safeParse(game), [game]);
  const model = useMemo(
    () =>
      parsed.success
        ? buildClassicReview({
            words: parsed.data.words,
            key: parsed.data.key,
            startingTeam: parsed.data.startingTeam,
            turns: parsed.data.turns,
            ai: parsed.data.ai,
            // People by name, AI seats by their role — as at the table.
            names: Array.from({ length: parsed.data.seatCount }, (_, seat) =>
              parsed.data.ai[seat]
                ? null
                : (match?.seats.find((x) => x.seat === seat)?.name ?? null),
            ),
          })
        : null,
    [parsed, match],
  );
  if (!parsed.success || !model) {
    return <EmptyState title="This replay can't be shown" description="Its format is unknown." />;
  }
  const { result, turns } = parsed.data;
  return (
    <ReviewScreen
      title={`${teamName(result.winner)} wins`}
      tone="neutral"
      detail={classicDetail(result, turns.length)}
      {...(onBack ? { onBack } : {})}
      model={model}
    />
  );
}

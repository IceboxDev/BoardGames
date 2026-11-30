import { replayViews } from "@boardgames/core/games/blood-on-the-clocktower/replay-views";
import { useMemo } from "react";
import { ViewReplay } from "../../../components/replay";
import type { ReplayProps } from "../../types";

/**
 * A finished online game, step by step through the live screens: every
 * action re-applied from the seed, shown as the viewer's seat saw it (the
 * Storyteller's Grimoire, or a player's own screen). It opens on the ending —
 * the whole Grimoire on the square, the town's story in the rail.
 */
export default function BotcReplay({ game, match, onBack }: ReplayProps) {
  const seat = match?.viewerSeat ?? 0;
  const views = useMemo(() => replayViews(game, seat, match?.playerCount), [game, seat, match]);
  return <ViewReplay views={views} seat={seat} match={match} onBack={onBack} />;
}

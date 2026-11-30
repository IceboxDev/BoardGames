import { replayViews } from "@boardgames/core/games/the-hunger/replay-views";
import { useMemo } from "react";
import { ViewReplay } from "../../../components/replay";
import type { ReplayProps } from "../../types";

/** A finished game, step by step, on the live board (see `replayViews`). */
export default function GameReplay({ game, match, onBack }: ReplayProps) {
  const seat = match?.viewerSeat ?? 0;
  const views = useMemo(
    () => replayViews(game, seat, match?.playerCount),
    [game, seat, match?.playerCount],
  );
  return <ViewReplay views={views} seat={seat} match={match} onBack={onBack} />;
}

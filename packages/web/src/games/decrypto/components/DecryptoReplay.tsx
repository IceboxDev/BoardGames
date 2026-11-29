import { DecryptoReplayLogSchema } from "@boardgames/core/games/decrypto/record";
import { useMemo } from "react";
import { EmptyState } from "../../../components/ui";
import type { ReplayProps } from "../../types";
import { replayNames, viewFromReplay } from "../logic/replay";
import GameOverScreen from "./GameOverScreen";

// A saved game, on the same debrief as the game-over screen: every round's
// tape, both reads and the AI's reasons.

export default function DecryptoReplay({ game, onBack, match }: ReplayProps) {
  const parsed = useMemo(() => DecryptoReplayLogSchema.safeParse(game), [game]);
  const view = useMemo(
    () => (parsed.success ? viewFromReplay(parsed.data, match) : null),
    [parsed, match],
  );
  if (!parsed.success || !view) {
    return <EmptyState title="This replay can't be shown" description="Its format is unknown." />;
  }
  return (
    <GameOverScreen
      view={view}
      playerNames={replayNames(parsed.data, match)}
      actions={onBack ? [{ label: "Back", variant: "secondary", onClick: onBack }] : []}
    />
  );
}

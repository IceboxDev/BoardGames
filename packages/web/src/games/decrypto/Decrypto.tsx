import type { DecryptoConfig } from "@boardgames/core/games/decrypto/manifest";
import type {
  DecryptoAction,
  DecryptoPlayerView,
  DecryptoResult,
} from "@boardgames/core/games/decrypto/types";
import type { SeatRequest } from "@boardgames/core/machines/seats";
import { BoardFallback } from "../../components/RouteFallback";
import { type SoloStart, useSessionFlow } from "../../hooks/useSessionFlow";
import type { GameComponentProps } from "../types";
import GameBoard from "./components/GameBoard";
import GameOverScreen from "./components/GameOverScreen";
import SetupScreen from "./components/SetupScreen";
import type { DecryptoSetupPrefs } from "./logic/preferences";

/**
 * Standard: you (White 1) with an AI teammate (its own level, or the
 * rivals') against an AI team. The 3-player variant seats a two-seat team
 * (0, 1) against an interceptor (seat 2): "interceptor" puts you in seat 2
 * against a two-AI team, "transmit" puts you and an AI partner in seats 0–1
 * against an AI interceptor.
 */
function toSoloStart({
  mode,
  rivals,
  teammate,
  timerEnabled,
  language,
}: DecryptoSetupPrefs): SoloStart {
  const rival: SeatRequest = { kind: "ai", strategy: rivals };
  const partner: SeatRequest = { kind: "ai", strategy: teammate ?? rivals };
  const config: DecryptoConfig = { timerEnabled, guessTimerEnabled: false, language };
  if (mode === "interceptor") return { seats: [rival, rival, { kind: "human" }], config };
  if (mode === "transmit") return { seats: [{ kind: "human" }, partner, rival], config };
  return { seats: [{ kind: "human" }, partner, rival, rival], config };
}

export default function Decrypto({ source }: GameComponentProps) {
  const flow = useSessionFlow<
    DecryptoPlayerView,
    DecryptoAction,
    DecryptoResult,
    DecryptoSetupPrefs
  >(source, { toSoloStart });

  if (flow.phase === "setup") {
    return <SetupScreen onStart={(setup) => flow.start(setup)} />;
  }
  if (!flow.view) return <BoardFallback />;

  // Room players by name; AI seats (and solo) are labelled by their tier / "You".
  const playerNames = flow.seats.map((s) =>
    source === "mp" && s.kind === "human" ? s.name : null,
  );
  if (flow.phase === "finished") {
    return <GameOverScreen view={flow.view} actions={flow.endActions} playerNames={playerNames} />;
  }

  return (
    <GameBoard
      view={flow.view}
      playerNames={playerNames}
      images={flow.seats.map((s) => s.image ?? null)}
      onAction={(action) => {
        // A new move answers any old refusal: the next one shows even if worded the same.
        flow.clearError();
        flow.sendAction(action);
      }}
      error={flow.error}
      onClearError={flow.clearError}
    />
  );
}

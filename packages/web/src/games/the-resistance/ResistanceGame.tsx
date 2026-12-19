import type {
  ResistanceClientAction,
  ResistancePlayerView,
  ResistanceResult,
} from "@boardgames/core/games/the-resistance/types";
import type { SeatRequest } from "@boardgames/core/machines/seats";
import { useCallback, useEffect, useState } from "react";
import { Route, Routes } from "react-router-dom";
import { BoardFallback } from "../../components/RouteFallback";
import type { GameSource } from "../../hooks/useGameShell";
import { type SoloStart, useSessionFlow } from "../../hooks/useSessionFlow";
import type { GameComponentProps } from "../types";
import { operativeUrl } from "./art";
import { GameOver } from "./components/GameOver";
import { type ResistanceSoloChoice, SoloSetup } from "./components/SoloSetup";
import SolverRoutes from "./components/solver/SolverRoutes";
import { SafehouseBoard } from "./components/table/SafehouseBoard";

/**
 * The Resistance: the Solver card opens the Solver (`/play/the-resistance/solo/*`),
 * Singleplayer the online game against AI operatives (`solo/bots`), rooms the
 * online game for 5–10 with AI operatives in empty seats.
 */
export default function ResistanceGame({ source }: GameComponentProps) {
  if (source !== "solo") return <OnlineGame source={source} />;
  return (
    <Routes>
      <Route path="bots/*" element={<OnlineGame source="solo" />} />
      <Route path="*" element={<SolverRoutes />} />
    </Routes>
  );
}

/** Singleplayer: you in a random seat, an AI operative of the chosen level in every other. */
function toSoloStart(choice: ResistanceSoloChoice): SoloStart {
  const you = Math.floor(Math.random() * choice.players);
  const seats = Array.from(
    { length: choice.players },
    (_, i): SeatRequest => (i === you ? { kind: "human" } : { kind: "ai", strategy: choice.tier }),
  );
  return { seats, config: choice.config };
}

function OnlineGame({ source }: { source: GameSource }) {
  const flow = useSessionFlow<
    ResistancePlayerView | null,
    ResistanceClientAction,
    ResistanceResult,
    ResistanceSoloChoice
  >(source, { toSoloStart });
  // A game watched to its end shows its last mission before the debrief opens;
  // one opened already finished goes straight to the debrief.
  const [finale, setFinale] = useState(false);
  useEffect(() => {
    if (flow.phase === "playing") setFinale(true);
    else if (flow.phase !== "finished") setFinale(false);
  }, [flow.phase]);
  const endFinale = useCallback(() => setFinale(false), []);

  if (flow.phase === "setup") return <SoloSetup onStart={flow.start} />;
  const view = flow.view;
  if (!view) return <BoardFallback />;
  // The names the game dealt (operatives' names, the person's first name) win over seat labels.
  const names = view.record.names ?? flow.seatNames;
  const pictures = names.map((name, seat) =>
    flow.seats[seat]?.kind === "human"
      ? (flow.seats[seat]?.image ?? undefined)
      : operativeUrl(name),
  );

  if (flow.phase === "finished" && !finale) {
    return (
      <GameOver
        record={view.record}
        seat={view.seat}
        role={view.role}
        notebooks={view.notebooks}
        result={flow.result}
        names={names}
        pictures={pictures}
        actions={flow.endActions}
      />
    );
  }

  return (
    <SafehouseBoard
      view={view}
      legal={flow.legalActions.filter((a) => a.type !== "hear-next" && a.type !== "say")}
      names={names}
      pictures={pictures}
      isAiThinking={flow.isAiThinking}
      error={flow.error}
      lookingBack={flow.lookingBack}
      onFinale={endFinale}
      onAction={(a) => {
        flow.clearError();
        flow.sendAction(a);
      }}
    />
  );
}

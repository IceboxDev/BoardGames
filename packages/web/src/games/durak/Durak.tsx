import { durakManifest } from "@boardgames/core/games/durak/manifest";
import type {
  Action,
  DurakConfig,
  DurakPlayerView,
  DurakResult,
} from "@boardgames/core/games/durak/types";
import { useState } from "react";
import { BoardFallback } from "../../components/RouteFallback";
import { PvAISetupScreen } from "../../components/setup";
import { againstAi, type SoloStart, useSessionFlow } from "../../hooks/useSessionFlow";
import type { GameComponentProps } from "../types";
import GameBoard from "./components/GameBoard";
import GameOverScreen from "./components/GameOverScreen";
import { durakOptionFields } from "./components/options";

interface DurakSetup {
  playerCount: number;
  strategy: string;
  config: DurakConfig;
}

const toSoloStart = ({ playerCount, strategy, config }: DurakSetup): SoloStart => ({
  seats: againstAi(playerCount, strategy),
  config,
});

export default function Durak({ source }: GameComponentProps) {
  const flow = useSessionFlow<DurakPlayerView, Action, DurakResult, DurakSetup>(source, {
    toSoloStart,
  });
  const [config, setConfig] = useState<DurakConfig>(() => durakManifest.config.parse({}));
  const images = flow.seats.map((s) => s.image);

  if (flow.phase === "setup") {
    return (
      <PvAISetupScreen
        title="Durak"
        manifest={durakManifest}
        onStart={(playerCount, strategy) => flow.start({ playerCount, strategy, config })}
        options={durakOptionFields({ value: config, onChange: setConfig })}
      />
    );
  }
  if (!flow.view) return <BoardFallback />;

  if (flow.phase === "finished") {
    return <GameOverScreen view={flow.view} names={flow.seatNames} actions={flow.endActions} />;
  }

  return (
    <GameBoard
      view={flow.view}
      legalActions={flow.legalActions}
      names={flow.seatNames}
      images={images}
      isAiThinking={flow.isAiThinking}
      onAction={flow.sendAction}
    />
  );
}

import { lazy } from "react";
import type { PlayableModule } from "../types";
import rulesUrl from "./assets/rules.pdf";

export default {
  replayComponent: lazy(() => import("./components/GameReplay")),
  component: lazy(() => import("./TheHunger")),
  extraMode: "coach",
  rulesUrl,
  lobbyConfigComponent: lazy(() => import("./HungerLobbyConfig")),
  tournamentResults: () => import("./tournament-results.generated"),
} satisfies PlayableModule;

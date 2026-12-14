import { lazy } from "react";
import type { PlayableModule } from "../types";
import rulesUrl from "./assets/rules.pdf";

export default {
  component: lazy(() => import("./Connect4")),
  extraMode: "companion",
  // The Companion card mirrors a Board Game Arena table (the BGA bridge).
  extraModePath: "bga",
  rulesUrl,
  lobbyConfigComponent: lazy(() => import("./Connect4LobbyConfig")),
  replayComponent: lazy(() => import("./components/GameReplay")),
  tournamentResults: () => import("./tournament-results.generated"),
  matchHistoryComponent: lazy(() => import("./components/Connect4MatchHistory")),
  bgaConnect: {
    label: "Connect to BGA",
    description: "Mirror a live Board Game Arena table on the analysis board",
    component: lazy(() => import("./bga/BgaScreen")),
  },
} satisfies PlayableModule;

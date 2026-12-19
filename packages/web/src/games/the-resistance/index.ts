import { lazy } from "react";
import type { PlayableModule } from "../types";
import rulesUrl from "./assets/rules.pdf";

// The Resistance: solo = the Solver (analysis of tabletop games entered by
// hand and of finished online matches), Singleplayer = the online game against
// AI operatives who talk, multiplayer = the online game in a room.
export default {
  component: lazy(() => import("./ResistanceGame")),
  extraMode: "singleplayer",
  extraModePath: "solo/bots",
  soloMode: "solver",
  rulesUrl,
  lobbyConfigComponent: lazy(() => import("./ResistanceLobbyConfig")),
  replayComponent: lazy(() => import("./components/ResistanceReplay")),
  tournamentResults: () => import("./tournament-results.generated"),
} satisfies PlayableModule;

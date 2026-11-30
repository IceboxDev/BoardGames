import { lazy } from "react";
import type { PlayableModule } from "../types";
import flightLogUrl from "./assets/flight-log.pdf";
import baseRulesUrl from "./assets/rules.pdf";

export default {
  component: lazy(() => import("./SkyTeam")),
  extraMode: "companion",
  // Sky Team ships two booklets — the base rules ("Landing Procedure") and
  // the advanced scenarios book ("Flight Log") — so the viewer renders a
  // tab bar instead of a single PDF.
  replayComponent: lazy(() => import("./components/GameReplay")),
  rulesUrl: [
    { label: "Rules", url: baseRulesUrl },
    { label: "Flight Log", url: flightLogUrl },
  ],
  // The host picks the scenario in the lobby (defaults to the manifest's).
  lobbyConfigComponent: lazy(() => import("./SkyTeamLobbyConfig")),
  // The destination gallery needs the full viewport — render the lobby
  // like the solo SetupScreen (controls strip on top, gallery below).
  lobbyLayout: "wide",
  tournamentResults: () => import("./tournament-results.generated"),
} satisfies PlayableModule;

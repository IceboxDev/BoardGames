import { lazy } from "react";
import type { PlayableModule } from "../types";
import rulesUrl from "./assets/rules.pdf";

export default {
  // `DecryptoRoutes`: the game at `solo`, the table Companion at `solo/companion`.
  component: lazy(() => import("./DecryptoRoutes")),
  extraMode: "companion",
  extraModePath: "solo/companion",
  rulesUrl,
  lobbyConfigComponent: lazy(() => import("./DecryptoLobbyConfig")),
  // Match history opens a saved game on the debrief itself.
  replayComponent: lazy(() => import("./components/DecryptoReplay")),
} satisfies PlayableModule;

import { lazy } from "react";
import type { PlayableModule } from "../types";
import rulesUrl from "./assets/rules.pdf";

export default {
  component: lazy(() => import("./Pandemic")),
  rulesUrl,
  replayComponent: lazy(() => import("./components/GameReplay")),
  lobbyConfigComponent: lazy(() => import("./PandemicLobbyConfig")),
} satisfies PlayableModule;

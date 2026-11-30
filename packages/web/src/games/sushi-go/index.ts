import { lazy } from "react";
import type { PlayableModule } from "../types";
import rulesUrl from "./assets/rules.pdf";

export default {
  component: lazy(() => import("./SushiGo")),
  extraMode: "companion",
  rulesUrl,
  replayComponent: lazy(() => import("./components/GameReplay")),
  tournamentResults: () => import("./tournament-results.generated"),
} satisfies PlayableModule;

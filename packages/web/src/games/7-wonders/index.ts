import { lazy } from "react";
import type { PlayableModule } from "../types";
import cardEffectsUrl from "./assets/card-effects.pdf";
import chainsUrl from "./assets/chains.pdf";
import baseRulesUrl from "./assets/rules.pdf";

export default {
  replayComponent: lazy(() => import("./components/GameReplay")),
  tournamentResults: () => import("./tournament-results.generated"),
  component: lazy(() => import("./SevenWonders")),
  // A room's options: wonder sides and every expansion, as the solo setup offers them.
  lobbyConfigComponent: lazy(() => import("./SevenWondersLobbyConfig")),
  // The rulebook plus the two reference sheets that ship with it.
  rulesUrl: [
    { label: "Rules", url: baseRulesUrl },
    { label: "Card Effects", url: cardEffectsUrl },
    { label: "Chains", url: chainsUrl },
  ],
  bgaConnect: { mirror: lazy(() => import("./bga/BgaScreen")) },
} satisfies PlayableModule;

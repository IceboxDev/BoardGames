import { lazy } from "react";
import type { PlayableModule } from "../types";
import rulesUrl from "./assets/rules.pdf";

export default {
  component: lazy(() => import("./Decrypto")),
  // The intercept drills open from the solo setup and the debrief.
  rulesUrl,
  lobbyConfigComponent: lazy(() => import("./DecryptoLobbyConfig")),
  // Match history opens a saved game on the debrief itself.
  replayComponent: lazy(() => import("./components/DecryptoReplay")),
} satisfies PlayableModule;

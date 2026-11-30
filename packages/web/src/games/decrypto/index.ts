import { lazy } from "react";
import type { PlayableModule } from "../types";
import rulesUrl from "./assets/rules.pdf";

export default {
  component: lazy(() => import("./Decrypto")),
  // The Trainer card opens the intercept drills (their own route in App.tsx).
  extraMode: "trainer",
  extraModePath: "solo/drills",
  rulesUrl,
  lobbyConfigComponent: lazy(() => import("./DecryptoLobbyConfig")),
  // Match history opens a saved game on the debrief itself.
  replayComponent: lazy(() => import("./components/DecryptoReplay")),
} satisfies PlayableModule;

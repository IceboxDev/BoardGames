import { lazy } from "react";
import type { PlayableModule } from "../types";
import rulesUrl from "./assets/rules.pdf";

export default {
  component: lazy(() => import("./Decrypto")),
  // Decrypto is on Board Game Arena: its extra card is the BGA Companion, as
  // for every BGA game but chess ("Coming soon" until a Decrypto bridge
  // exists). The intercept drills open from the solo setup and the debrief.
  extraMode: "companion",
  rulesUrl,
  lobbyConfigComponent: lazy(() => import("./DecryptoLobbyConfig")),
  // Match history opens a saved game on the debrief itself.
  replayComponent: lazy(() => import("./components/DecryptoReplay")),
} satisfies PlayableModule;

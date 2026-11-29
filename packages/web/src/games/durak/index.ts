import { type ComponentType, type LazyExoticComponent, lazy } from "react";
import type { LobbyConfigProps, PlayableModule, ReplayProps } from "../types";
import rulesUrl from "./assets/rules.pdf";

const replayComponent = lazy(() => import("./components/GameReplay")) as LazyExoticComponent<
  ComponentType<ReplayProps>
>;
const lobbyConfigComponent = lazy(
  () => import("./components/DurakLobbyConfig"),
) as LazyExoticComponent<ComponentType<LobbyConfigProps>>;

export default {
  component: lazy(() => import("./Durak")),
  extraMode: "companion",
  rulesUrl,
  replayComponent,
  lobbyConfigComponent,
  tournamentResults: () => import("./tournament-results.generated"),
} satisfies PlayableModule;

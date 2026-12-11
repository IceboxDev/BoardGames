import { codenamesManifest } from "@boardgames/core/games/codenames/manifest";
import { configOrDefaults } from "@boardgames/core/machines/manifest";
import type { LobbyConfigProps } from "../types";
import { HostPicks, OptionsControls } from "./table";

// Codenames' lobby options. Teams and spymasters are NOT chosen here: they
// follow the seats (the lobby shows them as the Red and Blue columns) — take a
// bot's seat, or the host swaps or shuffles. The options are the host's.

export default function CodenamesLobbyConfig({ value, onChange, isHost }: LobbyConfigProps) {
  if (!isHost) return <HostPicks what="the words and the timers" />;
  const config = configOrDefaults(codenamesManifest, value);
  return <OptionsControls value={config} onChange={onChange} />;
}

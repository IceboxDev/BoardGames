import { codenamesManifest } from "@boardgames/core/games/codenames/manifest";
import { configOrDefaults } from "@boardgames/core/machines/manifest";
import type { LobbyConfigProps } from "../types";
import { OptionsControls } from "./table";

// Codenames' lobby options. Teams and spymasters are NOT chosen here: they
// follow the seats (the lobby shows them as the Red and Blue columns) — take a
// bot's seat, or the host swaps or shuffles.

export default function CodenamesLobbyConfig({ value, onChange, isHost }: LobbyConfigProps) {
  const config = configOrDefaults(codenamesManifest, value);
  return <OptionsControls value={config} onChange={onChange} disabled={!isHost} />;
}

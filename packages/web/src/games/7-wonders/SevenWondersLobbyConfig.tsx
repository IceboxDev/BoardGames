import { sevenWondersManifest } from "@boardgames/core/games/7-wonders/manifest";
import { configOrDefaults } from "@boardgames/core/machines/manifest";
import { ControlGroup } from "../../components/setup/ControlGroup";
import { OptionControl } from "../../components/setup/SetupOptions";
import type { LobbyConfigProps } from "../types";
import { sevenWondersOptionFields, toConfig } from "./logic/options";

// A room's table options: the same fields as the solo setup (wonder sides and every
// expansion), in labelled groups. The server parses the host's value with the
// manifest's schema on Start; guests see the host's choice greyed out.

export default function SevenWondersLobbyConfig({
  value,
  onChange,
  isHost = true,
}: LobbyConfigProps) {
  const config = configOrDefaults(sevenWondersManifest, value);
  const fields = sevenWondersOptionFields({
    value: config,
    onChange: (next) => onChange(toConfig(next)),
    disabled: !isHost,
  });
  return (
    <div className="grid w-full max-w-3xl gap-3 sm:grid-cols-2">
      {fields.map((field) => (
        <div key={field.id} className={field.id === "sideMode" ? "sm:col-span-2" : undefined}>
          <ControlGroup label={String(field.label)}>
            <div className="flex flex-col gap-2">
              <OptionControl option={field} />
              {field.about && <p className="text-xs leading-snug text-fg-muted">{field.about}</p>}
            </div>
          </ControlGroup>
        </div>
      ))}
    </div>
  );
}

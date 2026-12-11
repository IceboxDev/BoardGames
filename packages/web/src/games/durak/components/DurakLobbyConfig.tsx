import { durakManifest } from "@boardgames/core/games/durak/manifest";
import { configOrDefaults } from "@boardgames/core/machines/manifest";
import { ControlGroup } from "../../../components/setup/ControlGroup";
import { OptionControl } from "../../../components/setup/SetupOptions";
import type { LobbyConfigProps } from "../../types";
import { durakOptionFields } from "./options";

/** The room lobby's options: the same fields in labelled groups. */
export default function DurakLobbyConfig({ value, onChange, isHost = true }: LobbyConfigProps) {
  const config = configOrDefaults(durakManifest, value);
  return (
    <div className="grid w-full gap-3 sm:grid-cols-2">
      {durakOptionFields({ value: config, onChange, disabled: !isHost }).map((field) => (
        <div key={field.id} className={field.span === "l" ? "sm:col-span-2" : undefined}>
          <ControlGroup label={String(field.label)}>
            <div className="flex flex-col gap-2">
              <OptionControl option={field} />
              {field.note && <p className="text-xs leading-snug text-fg-muted">{field.note}</p>}
            </div>
          </ControlGroup>
        </div>
      ))}
    </div>
  );
}

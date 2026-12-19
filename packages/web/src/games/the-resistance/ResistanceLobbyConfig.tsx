import type { ResistanceConfig } from "@boardgames/core/games/the-resistance/manifest";
import { OptionControl } from "../../components/setup";
import { FieldGroup } from "../../components/ui";
import type { LobbyConfigProps } from "../types";
import { readConfig as read, resistanceOptionFields, tableProblem } from "./logic/options";

export default function ResistanceLobbyConfig({
  value,
  onChange,
  isHost = true,
}: LobbyConfigProps) {
  const cfg = read(value);
  const set = (patch: Partial<ResistanceConfig>) => onChange(read({ ...cfg, ...patch }));
  // The lobby doesn't know the final table size; 10 seats can deal every line-up.
  const fields = resistanceOptionFields(cfg, set, 10, isHost);
  const problem = tableProblem(cfg, 10);
  return (
    <FieldGroup label="Table rules">
      <div className="flex flex-col gap-3">
        {fields.map((f) => (
          <div key={f.id} className="flex min-w-0 flex-col gap-1">
            <span className="text-xs font-semibold text-fg-secondary">{f.label}</span>
            <OptionControl option={f} />
          </div>
        ))}
        {problem && <p className="text-xs text-amber-300">{problem}</p>}
      </div>
    </FieldGroup>
  );
}

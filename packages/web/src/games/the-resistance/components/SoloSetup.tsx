import {
  type ResistanceConfig,
  resistanceManifest,
} from "@boardgames/core/games/the-resistance/manifest";
import { configOrDefaults } from "@boardgames/core/machines/manifest";
import { useState } from "react";
import { PvAISetupScreen } from "../../../components/setup";
import { useMediaQuery, WIDE_BOARD_QUERY } from "../../../hooks/useMediaQuery";
import { type ArtName, artUrl } from "../art";
import { resistanceOptionFields, tableProblem } from "../logic/options";

export interface ResistanceSoloChoice {
  players: number;
  tier: string;
  config: ResistanceConfig;
}

const KEY = "resistance:solo-setup";

/** On a wide screen the small options share the first row, so the panel is two rows and fits. */
const WIDE_ORDER = ["rules", "coach", "language", "modules", "characters"];

function load(): ResistanceConfig {
  try {
    return configOrDefaults(resistanceManifest, JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return configOrDefaults(resistanceManifest, {});
  }
}

/** Singleplayer: you and 4–9 AI operatives, the table's rules and modules. Remembers itself. */
export function SoloSetup({ onStart }: { onStart: (choice: ResistanceSoloChoice) => void }) {
  const [cfg, setCfg] = useState<ResistanceConfig>(load);
  const wide = useMediaQuery(WIDE_BOARD_QUERY);
  const set = (patch: Partial<ResistanceConfig>) => {
    const next = configOrDefaults(resistanceManifest, { ...cfg, ...patch });
    setCfg(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private mode: the setup just isn't remembered.
    }
  };
  return (
    <PvAISetupScreen
      title="The Resistance"
      manifest={resistanceManifest}
      strategyIcon={(id) => {
        const crest = artUrl(id.replace(/^res-/, "crest-") as ArtName);
        return crest && <img src={crest} alt="" className="size-7 shrink-0" />;
      }}
      defaultPlayerCount={7}
      blurb="You and AI operatives around one table. They talk, accuse and bluff; one of you is lying."
      options={({ playerCount }) => {
        const fields = resistanceOptionFields(cfg, set, playerCount);
        if (wide) fields.sort((a, b) => WIDE_ORDER.indexOf(a.id) - WIDE_ORDER.indexOf(b.id));
        const problem = tableProblem(cfg, playerCount);
        return problem
          ? fields.map((f) => (f.id === "modules" ? { ...f, summary: `⚠ ${problem}` } : f))
          : fields;
      }}
      onStart={(players, tier) => {
        if (tableProblem(cfg, players)) return;
        onStart({ players, tier, config: cfg });
      }}
    />
  );
}

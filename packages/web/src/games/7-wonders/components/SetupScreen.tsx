import { sevenWondersManifest } from "@boardgames/core/games/7-wonders/manifest";
import { useState } from "react";
import { optionChoice, PvAISetupScreen } from "../../../components/setup";

interface SetupScreenProps {
  onStart: (setup: { playerCount: number; strategy: string; edifice: boolean }) => void;
}

export default function SetupScreen({ onStart }: SetupScreenProps) {
  const [edifice, setEdifice] = useState(false);

  return (
    <PvAISetupScreen
      title="7 Wonders"
      manifest={sevenWondersManifest}
      onStart={(playerCount, strategy) => onStart({ playerCount, strategy, edifice })}
      options={[
        {
          id: "edifice",
          label: "Expansion",
          summary: edifice ? "Edifice" : "Base game",
          span: "l",
          about: "Whether to add the Edifice expansion to the base game.",
          note: "Co-fund communal projects while building your Wonder for shared rewards — or a penalty if they fail.",
          choice: optionChoice(
            edifice ? "edifice" : "base",
            [
              { value: "base", label: "Base game", hint: "Three ages of cards, no expansion." },
              {
                value: "edifice",
                label: "Edifice",
                hint: "Communal projects every city can fund for a shared reward — or a shared penalty.",
              },
            ],
            (v) => setEdifice(v === "edifice"),
          ),
        },
      ]}
    />
  );
}

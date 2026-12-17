import { sevenWondersManifest } from "@boardgames/core/games/7-wonders/manifest";
import { useState } from "react";
import { optionChoice, PvAISetupScreen, type SetupOption } from "../../../components/setup";

export interface SevenWondersSetup {
  playerCount: number;
  strategy: string;
  edifice: boolean;
  leaders: boolean;
  cities: boolean;
  armada: boolean;
}

interface SetupScreenProps {
  onStart: (setup: SevenWondersSetup) => void;
}

type Toggle = "leaders" | "cities" | "armada";

/** Each expansion's setup tile: what it adds, in a line. */
const EXPANSIONS: readonly { id: Toggle; label: string; about: string; on: string }[] = [
  {
    id: "leaders",
    label: "Leaders",
    about: "Whether to add the Leaders expansion.",
    on: "Draft four Leaders, then recruit one at the start of each Age for its coins.",
  },
  {
    id: "cities",
    label: "Cities",
    about: "Whether to add the Cities expansion.",
    on: "Black cards, coin losses paid in coins or Debt, Diplomacy — one more card each Age.",
  },
  {
    id: "armada",
    label: "Armada",
    about: "Whether to add the Armada expansion.",
    on: "A Shipyard of four Fleets, Naval Conflicts and Islands — one more card each Age.",
  },
];

export default function SetupScreen({ onStart }: SetupScreenProps) {
  const [edifice, setEdifice] = useState(false);
  const [on, setOn] = useState<Record<Toggle, boolean>>({
    leaders: false,
    cities: false,
    armada: false,
  });
  const options: SetupOption[] = [
    {
      id: "edifice",
      label: "Edifice",
      summary: edifice ? "On" : "Off",
      span: "s",
      about: "Whether to add the Edifice expansion to the base game.",
      note: "Co-fund communal projects while building your Wonder for shared rewards — or a penalty if they fail.",
      choice: optionChoice(
        edifice ? "edifice" : "base",
        [
          {
            value: "base",
            label: "Off",
            hint: "Three ages of cards, no expansion.",
          },
          {
            value: "edifice",
            label: "On",
            hint: "Communal projects every city can fund for a shared reward — or a shared penalty.",
          },
        ],
        (v) => setEdifice(v === "edifice"),
      ),
    },
    ...EXPANSIONS.map(
      (x): SetupOption => ({
        id: x.id,
        label: x.label,
        summary: on[x.id] ? "On" : "Off",
        span: "s",
        about: x.about,
        note: x.on,
        choice: optionChoice(
          on[x.id] ? "on" : "off",
          [
            { value: "off", label: "Off", hint: `No ${x.label}.` },
            { value: "on", label: "On", hint: x.on },
          ],
          (v) => setOn((prev) => ({ ...prev, [x.id]: v === "on" })),
        ),
      }),
    ),
  ];

  return (
    <PvAISetupScreen
      title="7 Wonders"
      manifest={sevenWondersManifest}
      onStart={(playerCount, strategy) =>
        onStart({
          playerCount,
          strategy,
          edifice,
          leaders: on.leaders,
          cities: on.cities,
          armada: on.armada,
        })
      }
      options={options}
    />
  );
}

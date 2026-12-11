import { theHungerManifest } from "@boardgames/core/games/the-hunger/manifest";
import type { Mode } from "@boardgames/core/games/the-hunger/types";
import { useState } from "react";
import {
  ControlGroup,
  OptionControl,
  optionChoice,
  PvAISetupScreen,
  type SetupOption,
} from "../../../components/setup";
import { Checkbox } from "../../../components/ui";

export interface SoloSetup {
  playerCount: number;
  strategy: string;
  mode: Mode;
  beginnerSafeMountains: boolean;
}

interface Props {
  onStart: (setup: SoloSetup) => void;
}

export default function SetupScreen({ onStart }: Props) {
  const [mode, setMode] = useState<Mode>("elder");
  const [safe, setSafe] = useState(false);
  return (
    <PvAISetupScreen
      title="The Hunger"
      manifest={theHungerManifest}
      defaultPlayerCount={3}
      eyebrow="Solo · one night until sunrise"
      startLabel="Start the hunt"
      onStart={(playerCount, strategy) =>
        onStart({ playerCount, strategy, mode, beginnerSafeMountains: safe })
      }
      options={modeFields({ mode, onMode: setMode, safe, onSafe: setSafe })}
    />
  );
}

type ModeProps = {
  mode: Mode;
  onMode: (mode: Mode) => void;
  safe: boolean;
  onSafe: (safe: boolean) => void;
};

/** Mode and the Beginners rule as option fields — the solo setup lays them out. */
export function modeFields({ mode, onMode, safe, onSafe }: ModeProps): SetupOption[] {
  return [
    {
      id: "mode",
      label: "Mode",
      summary: mode === "elder" ? "Elder" : "Rookie",
      span: "m",
      note:
        mode === "elder"
          ? "Board side B — end in the Castle or Cemetery."
          : "Board side A — the Mountains are safe too.",
      about:
        "Where a vampire must be at sunrise to survive, and which side of the board is played.",
      choice: optionChoice(
        mode,
        [
          {
            value: "elder",
            label: "Elder",
            hint: "Board side B — end in the Castle or Cemetery.",
          },
          {
            value: "rookie",
            label: "Rookie",
            hint: "Board side A — the Mountains are safe too.",
          },
        ],
        onMode,
      ),
    },
    {
      id: "safe",
      label: "Beginners",
      summary: mode !== "elder" ? "Always safe" : safe ? "Safe in Mountains" : "Not safe",
      span: "m",
      disabled: mode !== "elder",
      note: mode === "elder" ? null : "Rookie's Mountains are always safe.",
      about:
        "A house rule for learning Elder: every vampire ending in the Mountains survives sunrise instead of burning.",
      control: (
        <Checkbox
          checked={mode === "elder" && safe}
          disabled={mode !== "elder"}
          onChange={(e) => onSafe(e.target.checked)}
          label="Beginners are safe in the Mountains"
        />
      ),
    },
  ];
}

/** The same fields in one labelled group — the room lobby's layout (the rule only in Elder). */
export function ModeControls(props: ModeProps) {
  const [mode, safe] = modeFields(props);
  return (
    <ControlGroup label="Mode">
      <div className="flex flex-col gap-2">
        {mode && <OptionControl option={mode} />}
        {props.mode === "elder" && safe && <OptionControl option={safe} />}
      </div>
    </ControlGroup>
  );
}

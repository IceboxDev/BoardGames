import { goManifest } from "@boardgames/core/games/go/manifest";
import { useState } from "react";
import { optionChoice, PvAISetupScreen } from "../../../components/setup";
import { DEFAULT_OPTIONS, type GoOptionsValue } from "../logic/options";
import { goOptionFields } from "./GoOptions";

export type ColorChoice = "black" | "white" | "random";

export interface GoSoloSetup {
  readonly strategy: string;
  readonly color: ColorChoice;
  readonly options: GoOptionsValue;
}

export default function SetupScreen({ onStart }: { onStart: (setup: GoSoloSetup) => void }) {
  const [options, setOptions] = useState<GoOptionsValue>(DEFAULT_OPTIONS);
  const [color, setColor] = useState<ColorChoice>("black");
  return (
    <PvAISetupScreen
      title="Go"
      manifest={goManifest}
      eyebrow="Solo · against the AI"
      onStart={(_n, strategy) => onStart({ strategy, color, options })}
      options={[
        {
          id: "colour",
          label: "You play",
          summary: color === "black" ? "Black" : color === "white" ? "White" : "Random",
          span: "s",
          about: "Which colour you take. Black moves first unless there is a handicap.",
          choice: optionChoice<ColorChoice>(
            color,
            [
              { value: "black", label: "● Black" },
              { value: "white", label: "○ White" },
              { value: "random", label: "Random" },
            ],
            setColor,
          ),
        },
        ...goOptionFields({ value: options, onChange: setOptions }),
      ]}
    />
  );
}

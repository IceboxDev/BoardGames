import { sevenWondersManifest } from "@boardgames/core/games/7-wonders/manifest";
import { useState } from "react";
import { PvAISetupScreen } from "../../../components/setup";
import {
  DEFAULT_OPTIONS,
  type SevenWondersOptions,
  sevenWondersOptionFields,
} from "../logic/options";
import { readSetup, saveSetup } from "../logic/preferences";

export interface SevenWondersSetup {
  playerCount: number;
  strategy: string;
  options: SevenWondersOptions;
}

interface SetupScreenProps {
  onStart: (setup: SevenWondersSetup) => void;
}

const STRATEGIES = sevenWondersManifest.strategies.map((s) => s.id);

/** The first-game preset: the gentlest AI, the base game, every board on its Day side. */
const FIRST_GAME_AI = "tuned";
const FIRST_GAME_OPTIONS: SevenWondersOptions = { ...DEFAULT_OPTIONS, sideMode: "A" };

const sameOptions = (a: SevenWondersOptions, b: SevenWondersOptions) =>
  a.sideMode === b.sideMode &&
  a.edifice === b.edifice &&
  a.leaders === b.leaders &&
  a.cities === b.cities &&
  a.armada === b.armada;

export default function SetupScreen({ onStart }: SetupScreenProps) {
  // The last setup started on this device: a returning player starts where they left off.
  const [remembered] = useState(() => readSetup(STRATEGIES));
  const [options, setOptions] = useState<SevenWondersOptions>(
    () => remembered?.options ?? DEFAULT_OPTIONS,
  );
  const [strategy, setStrategy] = useState<string | undefined>(
    () => remembered?.strategy || undefined,
  );
  // The preset was applied, and nothing it set has changed since.
  const [presetApplied, setPresetApplied] = useState(false);
  const firstGame =
    presetApplied && strategy === FIRST_GAME_AI && sameOptions(options, FIRST_GAME_OPTIONS);

  return (
    <PvAISetupScreen
      title="7 Wonders"
      manifest={sevenWondersManifest}
      defaultPlayerCount={remembered?.playerCount}
      initialStrategy={remembered?.strategy || undefined}
      strategy={strategy}
      onStrategyChange={setStrategy}
      onStart={(playerCount, strategy) => {
        saveSetup({ playerCount, strategy, options });
        onStart({ playerCount, strategy, options });
      }}
      options={[
        ...sevenWondersOptionFields({ value: options, onChange: setOptions }),
        {
          id: "first-game",
          label: "First game?",
          summary: firstGame ? "Set" : "Set it up",
          span: "s",
          about:
            "One tap to the friendliest table: Mason as the AI, the base game with no expansions, and every Wonder on its Day side.",
          control: firstGame ? (
            <span className="text-sm text-fg-secondary">✓ Mason, base game, Day sides</span>
          ) : (
            // biome-ignore lint/correctness/noRestrictedElements: a text link, as Decrypto's preset
            <button
              type="button"
              className="text-left text-sm text-accent-400 underline-offset-2 hover:underline"
              onClick={() => {
                setStrategy(FIRST_GAME_AI);
                setOptions(FIRST_GAME_OPTIONS);
                setPresetApplied(true);
              }}
            >
              Use first-game settings →
            </button>
          ),
        },
      ]}
    />
  );
}

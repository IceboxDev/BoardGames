import {
  type BotcConfig,
  botcManifest,
  DEFAULT_BOT_TIER,
} from "@boardgames/core/games/blood-on-the-clocktower/manifest";
import { MAX_PLAYERS, MIN_PLAYERS } from "@boardgames/core/games/blood-on-the-clocktower/setup";
import { configOrDefaults } from "@boardgames/core/machines/manifest";
import { useState } from "react";
import {
  optionChoice,
  SetupBriefing,
  SetupChoiceCards,
  SetupFooter,
  SetupOptions,
  SetupSection,
} from "../../../components/setup";
import { ErrorAlert, Stepper } from "../../../components/ui";
import { botcOptionFields } from "../BotcLobbyConfig";
import { ArtImg } from "./components/Art";
import { RoleSplit } from "./components/RoleSplit";

/** What the Singleplayer screen starts: your seat, the town's size, the options. */
export interface BotsSetupChoice {
  /** Your room seat: 0 runs the game as the Storyteller, any other plays in the town. */
  readonly seat: number;
  /** Residents in the town (the Storyteller not counted). */
  readonly players: number;
  readonly config: BotcConfig;
  /** The bots' AI level (a manifest strategy id). */
  readonly tier: string;
}

/**
 * Singleplayer: the online game with every other seat an AI bot. Run it as
 * the Storyteller for a bot town, or play in the town under a bot
 * Storyteller. The AI level is the main choice, as on every solo setup; the
 * seat is an option. Bad Moon Rising bots are still the scripted stand-in.
 */
export function BotsSetup({
  onStart,
  error,
}: {
  onStart: (choice: BotsSetupChoice) => void;
  /** Why the server refused the last start. */
  error: string | null;
}) {
  const [role, setRole] = useState<"storyteller" | "player">("player");
  const [players, setPlayers] = useState(8);
  const [tier, setTier] = useState<string>(DEFAULT_BOT_TIER);
  const [config, setConfig] = useState<BotcConfig>(() => configOrDefaults(botcManifest, {}));

  const set = (patch: Partial<BotcConfig>) =>
    setConfig(configOrDefaults(botcManifest, { ...config, ...patch }));
  const start = () =>
    onStart({
      // A random chair in the town, so you aren't always first in the circle.
      seat: role === "storyteller" ? 0 : 1 + Math.floor(Math.random() * players),
      players,
      // Singleplayer has nobody to wait for but you: no countdowns, the day
      // moves on when you say you're ready.
      config: { ...config, timers: false },
      tier,
    });

  return (
    <SetupBriefing
      title="Blood on the Clocktower"
      eyebrow="Solo · every other seat an AI bot"
      blurb="The online game alone: play in a town of AI players under an AI Storyteller, or run the game for an AI town. They talk, bluff and vote. (Bad Moon Rising bots are simpler stand-ins for now.)"
      footer={<SetupFooter onStart={start} />}
    >
      <SetupSection label="AI level">
        <SetupChoiceCards
          label="AI level"
          choices={botcManifest.strategies.map((st) => ({
            id: st.id,
            label: (
              <span className="inline-flex items-center gap-2">
                {st.id.startsWith("botc-") && (
                  <ArtImg
                    name={`crest-${st.id.slice(5) as "novice" | "regular" | "veteran"}`}
                    className="size-7 shrink-0"
                  />
                )}
                {st.label}
              </span>
            ),
            description: st.description,
            tier: st.difficulty,
          }))}
          value={tier}
          onChange={setTier}
        />
      </SetupSection>
      <SetupSection label="Game">
        <SetupOptions
          options={[
            {
              id: "seat",
              label: "Your seat",
              summary: role === "storyteller" ? "The Storyteller" : "A player",
              span: "m",
              about:
                "Whether you play in the town under an AI Storyteller, or run the game for an AI town.",
              choice: optionChoice(
                role,
                [
                  {
                    value: "player",
                    label: "A player",
                    hint: "Get a secret character in a town of AI players and an AI Storyteller.",
                  },
                  {
                    value: "storyteller",
                    label: "The Storyteller",
                    hint: "Hold the Grimoire and run the nights and days for an AI town.",
                  },
                ],
                setRole,
              ),
            },
            {
              id: "players",
              label: "Players in the town",
              summary: `${players}`,
              span: "m",
              about:
                "How many residents sit in the circle; the split shows how many of each character type are dealt.",
              control: (
                <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
                  <Stepper
                    value={players}
                    min={MIN_PLAYERS}
                    max={MAX_PLAYERS}
                    onChange={setPlayers}
                    label="Players"
                    size="sm"
                    className="flex-row gap-3"
                    caption={role === "player" ? "including you" : "plus you as the Storyteller"}
                  />
                  <RoleSplit players={players} edition={config.edition} modifier={false} />
                </div>
              ),
            },
            // No vote clock to set: Singleplayer's clock hand waits for you.
            ...botcOptionFields(config, set).filter((o) => o.id !== "vote"),
          ]}
        />
      </SetupSection>
      {error && <ErrorAlert message={error} />}
    </SetupBriefing>
  );
}

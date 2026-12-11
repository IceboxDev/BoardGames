import { EDITION_NAME } from "@boardgames/core/games/blood-on-the-clocktower/characters";
import {
  type BotcConfig,
  botcManifest,
} from "@boardgames/core/games/blood-on-the-clocktower/manifest";
import { configOrDefaults } from "@boardgames/core/machines/manifest";
import { OptionControl, optionChoice, type SetupOption } from "../../components/setup";
import { CheckRow, FieldGroup } from "../../components/ui";
import type { LobbyConfigProps } from "../types";

// The online table's options. Seat 0 is the Storyteller (the lobby's seat
// names say so; swap seats to hand the Grimoire to someone else). The server
// parses this with the manifest's schema on Start.

const VOTE_SPEEDS = [
  { value: 1000, label: "Brisk", hint: "One second on each voter." },
  { value: 1500, label: "Normal", hint: "One and a half seconds on each voter." },
  { value: 2500, label: "Slow", hint: "Two and a half seconds on each voter." },
] as const;

/** The table's options as fields: the solo bots setup lays them out across its panel. */
export function botcOptionFields(
  cfg: BotcConfig,
  set: (patch: Partial<BotcConfig>) => void,
  isHost = true,
): SetupOption[] {
  const locked = !isHost;
  return [
    {
      id: "edition",
      label: "Script",
      summary: EDITION_NAME[cfg.edition],
      span: "m",
      about: "Which set of characters the town is dealt from.",
      choice: optionChoice(
        cfg.edition,
        [
          {
            value: "trouble-brewing",
            label: EDITION_NAME["trouble-brewing"],
            hint: "The starter script: plenty of information, one Demon, the Imp.",
          },
          {
            value: "bad-moon-rising",
            label: EDITION_NAME["bad-moon-rising"],
            hint: "Harder: more deaths, more protection and four possible Demons.",
          },
        ],
        (edition) => set({ edition }),
        locked,
      ),
    },
    {
      id: "demon",
      label: "Demon bluffs",
      summary: cfg.demonSkill === "new" ? "New Demon" : "Experienced",
      span: "s",
      about: "Which three not-in-play characters the Demon is shown to bluff as.",
      choice: optionChoice(
        cfg.demonSkill,
        [
          {
            value: "new",
            label: "New Demon",
            hint: "Safer bluffs with nothing to invent, like the Soldier or Monk.",
          },
          {
            value: "experienced",
            label: "Experienced",
            hint: "Bolder bluffs that need fresh made-up information every day.",
          },
        ],
        (demonSkill) => set({ demonSkill }),
        locked,
      ),
    },
    {
      id: "vote",
      label: "Vote clock",
      summary: VOTE_SPEEDS.find((s) => s.value === cfg.voteClockMs)?.label ?? "Custom",
      span: "s",
      about: "How long the clock hand rests on each player during a vote.",
      choice: optionChoice(
        cfg.voteClockMs as number,
        VOTE_SPEEDS.map((s) => ({ value: s.value as number, label: s.label, hint: s.hint })),
        (voteClockMs) => set({ voteClockMs }),
        locked,
      ),
    },
    {
      id: "language",
      label: "Bots speak",
      summary: cfg.language === "de" ? "Deutsch" : "English",
      span: "s",
      about: "The language the bots talk in. The screens and character names stay English.",
      choice: optionChoice(
        cfg.language,
        [
          { value: "en", label: "English" },
          { value: "de", label: "Deutsch" },
        ],
        (language) => set({ language }),
        locked,
      ),
    },
    {
      id: "talking",
      label: "Talking",
      summary:
        [cfg.whispers && "Whispers", cfg.publicChatAtNight && "Night chat"]
          .filter(Boolean)
          .join(" · ") || "Off",
      span: "l",
      about:
        "Whether players can whisper privately by day, and whether the town square stays open at night.",
      control: (
        // One column of `minmax(0, 1fr)`: a row's one-line description never
        // widens the grid past a phone sheet.
        <div className="grid w-full min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
          <CheckRow
            checked={cfg.whispers}
            disabled={!isHost}
            onChange={() => set({ whispers: !cfg.whispers })}
            title="Private whispers"
            description="Whisper each other by day; the Storyteller reads all."
          />
          <CheckRow
            checked={cfg.publicChatAtNight}
            disabled={!isHost}
            onChange={() => set({ publicChatAtNight: !cfg.publicChatAtNight })}
            title="Town chat at night"
            description="The square stays open while the town sleeps."
          />
        </div>
      ),
    },
  ];
}

export default function BotcLobbyConfig({ value, onChange, isHost = true }: LobbyConfigProps) {
  const cfg = configOrDefaults(botcManifest, value);
  const set = (patch: Partial<BotcConfig>) => onChange({ ...cfg, ...patch });
  return (
    <div className="flex flex-col gap-4">
      {botcOptionFields(cfg, set, isHost).map((field) => (
        <FieldGroup key={field.id} label={String(field.label)}>
          <OptionControl option={field} />
        </FieldGroup>
      ))}
    </div>
  );
}

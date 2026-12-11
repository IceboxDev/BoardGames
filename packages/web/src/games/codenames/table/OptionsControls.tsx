import { TIMER_OPTIONS } from "@boardgames/core/games/codenames/manifest";
import {
  LANGUAGE_LABELS,
  LANGUAGES,
  type Language,
} from "@boardgames/core/games/codenames/words/index";
import { OptionControl, optionChoice, type SetupOption } from "../../../components/setup";
import { MicroLabel } from "../../../components/ui";

// The table options both setup screens and both lobbies share: word set and
// the two optional timers. `tableOptionFields` is the one definition; the
// setup screens lay the fields out across the briefing's options panel, the
// lobbies stack them with `OptionsControls`.

export interface TableOptions {
  language: Language;
  clueTimerSec: number;
  guessTimerSec: number;
}

const TIMER_HINT: Record<number, string> = {
  60: "Brisk — for players who know each other well.",
  90: "A steady pace that keeps everyone moving.",
  120: "Room to think without stalling the table.",
  180: "Relaxed — time for big, careful clues.",
};

function timerLabel(sec: number): string {
  return sec === 0
    ? "No limit"
    : `${sec / 60 >= 1 && sec % 60 === 0 ? `${sec / 60} min` : `${sec}s`}`;
}

export function tableOptionFields(
  value: TableOptions,
  onChange: (next: TableOptions) => void,
  disabled = false,
): SetupOption[] {
  const timer = (
    field: "clueTimerSec" | "guessTimerSec",
    label: string,
    about: string,
  ): SetupOption => ({
    id: field,
    label,
    summary: timerLabel(value[field]),
    about,
    choice: optionChoice(
      value[field] as number,
      TIMER_OPTIONS.map((sec) => ({
        value: sec as number,
        label: timerLabel(sec),
        hint: sec === 0 ? "Take as long as you need." : TIMER_HINT[sec],
      })),
      (sec) => onChange({ ...value, [field]: sec }),
      disabled,
    ),
  });
  return [
    {
      id: "language",
      label: "Words",
      summary: LANGUAGE_LABELS[value.language],
      about: "The word list the 25 cards are dealt from. Clues must be in the same language.",
      choice: optionChoice(
        value.language,
        LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_LABELS[l] })),
        (language) => onChange({ ...value, language }),
        disabled,
      ),
    },
    timer(
      "clueTimerSec",
      "Clue timer",
      "How long a spymaster has to give a clue. When it runs out, the turn passes.",
    ),
    timer(
      "guessTimerSec",
      "Guess timer",
      "How long the operatives have for their guesses. When it runs out, the turn ends.",
    ),
  ];
}

export function OptionsControls({
  value,
  onChange,
  disabled = false,
}: {
  value: TableOptions;
  onChange: (next: TableOptions) => void;
  disabled?: boolean;
}) {
  const [words, ...timers] = tableOptionFields(value, onChange, disabled);
  return (
    <div className="flex flex-col items-center gap-3">
      {words && (
        <div className="flex flex-col items-center gap-1">
          <MicroLabel>{words.label}</MicroLabel>
          <OptionControl option={words} />
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        {timers.map((field) => (
          <div key={field.id} className="flex flex-col items-center gap-1">
            <MicroLabel>{field.label}</MicroLabel>
            <OptionControl option={field} />
          </div>
        ))}
      </div>
    </div>
  );
}

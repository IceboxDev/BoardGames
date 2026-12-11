import { maxHandicap } from "@boardgames/core/games/go/handicap";
import {
  ControlGroup,
  OptionControl,
  optionChoice,
  type SetupOption,
} from "../../../components/setup";
import {
  effectiveKomi,
  type GoOptionsValue,
  TIME_PRESETS,
  type TimePreset,
} from "../logic/options";

const KOMI_CHOICES = ["auto", "0.5", "5.5", "6.5", "7.5"] as const;

const TIME_HINT: Record<TimePreset, string> = {
  none: "No clock.",
  blitz: "Five minutes each, plus five seconds for every move.",
  rapid: "Ten minutes each, then five 30-second periods; a move inside a period resets it.",
  long: "Thirty minutes each, then five 60-second periods; a move inside a period resets it.",
};

interface Props {
  readonly value: GoOptionsValue;
  readonly onChange: (next: GoOptionsValue) => void;
}

/** Board size, handicap, komi and clock as option fields — the solo setup lays them out. */
export function goOptionFields({ value, onChange }: Props): SetupOption[] {
  const handicaps = [0, ...Array.from({ length: maxHandicap(value.size) - 1 }, (_, i) => i + 2)];
  const set = (patch: Partial<GoOptionsValue>) => {
    const next = { ...value, ...patch };
    // A smaller board may not take the handicap the bigger one did.
    onChange({ ...next, handicap: Math.min(next.handicap, maxHandicap(next.size)) });
  };
  return [
    {
      id: "board",
      label: "Board",
      summary: `${value.size}×${value.size}`,
      span: "s",
      about: "The number of lines across the board. Bigger boards make longer games.",
      choice: optionChoice<string>(
        String(value.size),
        [
          { value: "9", label: "9×9" },
          { value: "13", label: "13×13" },
          { value: "19", label: "19×19" },
        ],
        (v) => set({ size: Number(v) as GoOptionsValue["size"] }),
      ),
    },
    {
      id: "handicap",
      label: "Handicap",
      summary: value.handicap === 0 ? "Even" : `${value.handicap} stones`,
      span: "l",
      about:
        "Stones Black starts with on the star points; White then moves first and gets a point per stone at the count.",
      choice: optionChoice<string>(
        String(value.handicap),
        handicaps.map((h) => ({ value: String(h), label: h === 0 ? "Even" : String(h) })),
        (v) => set({ handicap: Number(v) }),
      ),
    },
    {
      id: "komi",
      label: "Komi",
      summary: value.komi === null ? `Auto · ${effectiveKomi(value)}` : String(value.komi),
      span: "m",
      about: "Points White gets at the count to make up for Black moving first.",
      choice: optionChoice<string>(
        value.komi === null ? "auto" : String(value.komi),
        KOMI_CHOICES.map((k) =>
          k === "auto"
            ? { value: k, label: "Auto", hint: "7.5 in an even game, 0.5 with a handicap." }
            : { value: k, label: k },
        ),
        (v) => set({ komi: v === "auto" ? null : Number(v) }),
      ),
    },
    {
      id: "clock",
      label: "Clock",
      summary: TIME_PRESETS[value.time].label,
      span: "l",
      about: "How much thinking time each side has. The AI plays on the clock too.",
      choice: optionChoice<TimePreset>(
        value.time,
        (Object.keys(TIME_PRESETS) as TimePreset[]).map((id) => ({
          value: id,
          label: TIME_PRESETS[id].label,
          hint: TIME_HINT[id],
        })),
        (time) => set({ time }),
      ),
    },
  ];
}

/** The same fields in labelled groups — the room lobby's layout. */
export default function GoOptions(props: Props) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {goOptionFields(props).map((field) => (
        <ControlGroup key={field.id} label={String(field.label)}>
          <OptionControl option={field} />
        </ControlGroup>
      ))}
    </div>
  );
}

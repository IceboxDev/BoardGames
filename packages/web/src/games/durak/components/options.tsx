import type { DurakConfig } from "@boardgames/core/games/durak/types";
import type { SetupOption } from "../../../components/setup/SetupOptions";
import { SegmentedControl } from "../../../components/ui";

interface Props {
  value: DurakConfig;
  onChange: (next: DurakConfig) => void;
  disabled?: boolean;
}

/** The table's options as fields — the solo setup lays them out across its panel, the lobby in groups. */
export function durakOptionFields({ value, onChange, disabled }: Props): SetupOption[] {
  const set = (patch: Partial<DurakConfig>) => onChange({ ...value, ...patch });
  const seg = <T extends string>(
    label: string,
    options: readonly { value: T; label: string }[],
    current: T,
    pick: (value: T) => void,
  ) => (
    <SegmentedControl<T>
      options={options}
      value={current}
      onChange={pick}
      disabled={disabled}
      size="sm"
      fullWidth
      aria-label={label}
    />
  );
  return [
    {
      id: "variant",
      label: "Rules",
      span: "l",
      control: seg(
        "Rules",
        [
          { value: "podkidnoy", label: "Podkidnoy" },
          { value: "perevodnoy", label: "Perevodnoy" },
        ],
        value.variant,
        (variant) => set({ variant }),
      ),
      note:
        value.variant === "perevodnoy"
          ? "Before beating anything, a defender may lay a card of the attack's rank and pass the whole attack on."
          : "Throw-in Durak: attackers add cards of any rank on the table.",
    },
    {
      id: "throw-in",
      label: "Who throws in",
      span: "m",
      control: seg(
        "Who throws in",
        [
          { value: "all", label: "Everyone" },
          { value: "neighbours", label: "Neighbours" },
        ],
        value.throwIn,
        (throwIn) => set({ throwIn }),
      ),
      note:
        value.throwIn === "neighbours"
          ? "Only the players either side of the defender."
          : "Every player but the defender, in turn.",
    },
    {
      id: "first-bout",
      label: "First bout",
      span: "s",
      control: seg(
        "First bout",
        [
          { value: "five", label: "5 cards" },
          { value: "six", label: "6 cards" },
        ],
        value.firstBoutFive ? "five" : "six",
        (v) => set({ firstBoutFive: v === "five" }),
      ),
    },
  ];
}

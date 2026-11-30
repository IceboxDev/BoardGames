import type { DurakConfig } from "@boardgames/core/games/durak/types";
import type { SetupOption } from "../../../components/setup/SetupOptions";
import { SegmentedControl } from "../../../components/ui";

const OPENS_SUMMARY: Record<DurakConfig["throwInOpens"], string> = {
  "first-beaten": "First beat",
  "any-time": "Any time",
  "all-beaten": "All beaten",
};

const OPENS_NOTE: Record<DurakConfig["throwInOpens"], string> = {
  "first-beaten": "Once the defender beats a card, even while others are open.",
  "any-time": "From the moment the attack is laid.",
  "all-beaten": "Only once every card on the table is beaten.",
};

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
      summary: value.variant === "perevodnoy" ? "Perevodnoy" : "Podkidnoy",
      span: "s",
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
      summary: value.throwIn === "neighbours" ? "Neighbours" : "Everyone",
      span: "s",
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
          : "Every player but the defender.",
    },
    {
      id: "first-bout",
      label: "First bout",
      summary: value.firstBoutFive ? "5 cards" : "6 cards",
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
    {
      id: "attack-limit",
      label: "Attack limit",
      summary: value.attackLimit === "hand" ? "Defender's hand" : "6 cards",
      span: "s",
      control: seg(
        "Attack limit",
        [
          { value: "six", label: "6 cards" },
          { value: "hand", label: "Their hand" },
        ],
        value.attackLimit,
        (attackLimit) => set({ attackLimit }),
      ),
      note:
        value.attackLimit === "hand"
          ? "As many cards as the defender holds."
          : "Six at most, and never more than the defender holds.",
    },
    {
      id: "throw-in-opens",
      label: "Throw in from",
      summary: OPENS_SUMMARY[value.throwInOpens],
      span: "s",
      control: seg(
        "Throw in from",
        [
          { value: "first-beaten", label: "1st beat" },
          { value: "any-time", label: "Anytime" },
          { value: "all-beaten", label: "All beat" },
        ],
        value.throwInOpens,
        (throwInOpens) => set({ throwInOpens }),
      ),
      note: OPENS_NOTE[value.throwInOpens],
    },
    {
      id: "throw-order",
      label: "Who goes first",
      summary: value.throwOrder === "fastest" ? "Quickest" : "In turn",
      span: "s",
      control: seg(
        "Who goes first",
        [
          { value: "priority", label: "In turn" },
          { value: "fastest", label: "Quickest" },
        ],
        value.throwOrder,
        (throwOrder) => set({ throwOrder }),
      ),
      note:
        value.throwOrder === "fastest"
          ? "Whoever lays a card first gets it in — the AIs react like people do."
          : "The lead attacker first, then round from the defender's left.",
    },
    {
      id: "after-take",
      label: "After a take",
      summary: value.afterTake === "closed" ? "Too late" : "Add more",
      span: "s",
      control: seg(
        "After a take",
        [
          { value: "pile-on", label: "Add more" },
          { value: "closed", label: "Too late" },
        ],
        value.afterTake,
        (afterTake) => set({ afterTake }),
      ),
      note:
        value.afterTake === "closed"
          ? "Once the defender takes, nothing more goes in."
          : "The attackers may still add cards the defender must take.",
    },
  ];
}

import type { DurakConfig } from "@boardgames/core/games/durak/types";
import { optionChoice } from "../../../components/setup/option-logic";
import type { SetupOption } from "../../../components/setup/SetupOptions";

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
export function durakOptionFields({ value, onChange, disabled = false }: Props): SetupOption[] {
  const set = (patch: Partial<DurakConfig>) => onChange({ ...value, ...patch });
  return [
    {
      id: "variant",
      label: "Rules",
      summary: value.variant === "perevodnoy" ? "Perevodnoy" : "Podkidnoy",
      span: "s",
      about:
        "Which Durak is played: plain throw-in, or the version where a defender can pass the attack on.",
      choice: optionChoice(
        value.variant,
        [
          {
            value: "podkidnoy",
            label: "Podkidnoy",
            hint: "Throw-in Durak: attackers add cards of any rank already on the table.",
          },
          {
            value: "perevodnoy",
            label: "Perevodnoy",
            hint: "Before beating anything, the defender may lay a card of the attack's rank and pass the whole attack on.",
          },
        ],
        (variant) => set({ variant }),
        disabled,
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
      about: "Which players besides the lead attacker may add cards to an attack.",
      choice: optionChoice(
        value.throwIn,
        [
          { value: "all", label: "Everyone", hint: "Every player but the defender." },
          {
            value: "neighbours",
            label: "Neighbours",
            hint: "Only the players either side of the defender.",
          },
        ],
        (throwIn) => set({ throwIn }),
        disabled,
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
      about: "How many cards the game's very first attack may hold.",
      choice: optionChoice(
        value.firstBoutFive ? "five" : "six",
        [
          { value: "five", label: "5 cards", hint: "The first bout holds at most five cards." },
          {
            value: "six",
            label: "6 cards",
            hint: "The first bout follows the usual attack limit.",
          },
        ],
        (v) => set({ firstBoutFive: v === "five" }),
        disabled,
      ),
    },
    {
      id: "attack-limit",
      label: "Attack limit",
      summary: value.attackLimit === "hand" ? "Defender's hand" : "6 cards",
      span: "s",
      about: "How many cards one attack may hold before the defender has beaten or taken them.",
      choice: optionChoice(
        value.attackLimit,
        [
          {
            value: "six",
            label: "6 cards",
            hint: "Six at most, and never more than the defender holds.",
          },
          { value: "hand", label: "Their hand", hint: "As many cards as the defender holds." },
        ],
        (attackLimit) => set({ attackLimit }),
        disabled,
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
      about: "When the other attackers may start adding cards to the attack.",
      choice: optionChoice(
        value.throwInOpens,
        [
          { value: "first-beaten", label: "1st beat", hint: OPENS_NOTE["first-beaten"] },
          { value: "any-time", label: "Anytime", hint: OPENS_NOTE["any-time"] },
          { value: "all-beaten", label: "All beat", hint: OPENS_NOTE["all-beaten"] },
        ],
        (throwInOpens) => set({ throwInOpens }),
        disabled,
      ),
      note: OPENS_NOTE[value.throwInOpens],
    },
    {
      id: "throw-order",
      label: "Who goes first",
      summary: value.throwOrder === "fastest" ? "Quickest" : "In turn",
      span: "s",
      about: "Who gets their card in when several players want to throw in at once.",
      choice: optionChoice(
        value.throwOrder,
        [
          {
            value: "priority",
            label: "In turn",
            hint: "The lead attacker first, then round from the defender's left.",
          },
          {
            value: "fastest",
            label: "Quickest",
            hint: "Whoever lays a card first gets it in — the AIs react like people do.",
          },
        ],
        (throwOrder) => set({ throwOrder }),
        disabled,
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
      about: "Whether attackers may still add cards once the defender decides to take.",
      choice: optionChoice(
        value.afterTake,
        [
          {
            value: "pile-on",
            label: "Add more",
            hint: "The attackers may still add cards the defender must take.",
          },
          {
            value: "closed",
            label: "Too late",
            hint: "Once the defender takes, nothing more goes in.",
          },
        ],
        (afterTake) => set({ afterTake }),
        disabled,
      ),
      note:
        value.afterTake === "closed"
          ? "Once the defender takes, nothing more goes in."
          : "The attackers may still add cards the defender must take.",
    },
  ];
}

import type { SevenWondersConfig } from "@boardgames/core/games/7-wonders/manifest";
import { optionChoice, type SetupOption } from "../../../components/setup";

// The table's options, defined once: the solo setup lays them out across its panel
// and a room's lobby renders the same fields (`SevenWondersLobbyConfig`), so a room
// can play every expansion the solo game can.

export type SevenWondersOptions = Pick<
  SevenWondersConfig,
  "sideMode" | "edifice" | "leaders" | "cities" | "armada"
>;

/** The base game, sides chosen at the table: the manifest's defaults. */
export const DEFAULT_OPTIONS: SevenWondersOptions = {
  sideMode: "choose",
  edifice: false,
  leaders: false,
  cities: false,
  armada: false,
};

type Expansion = "edifice" | "leaders" | "cities" | "armada";

/** Each expansion's tile: what it is, and what it adds when on. */
const EXPANSIONS: readonly { id: Expansion; label: string; about: string; on: string }[] = [
  {
    id: "edifice",
    label: "Edifice",
    about:
      "A communal project each Age. Building a Wonder stage can also fund it; when it's done, every city that helped earns its reward.",
    on: "Co-fund communal projects while building your Wonder for shared rewards — or a penalty if they fail.",
  },
  {
    id: "leaders",
    label: "Leaders",
    about:
      "Before Age I each city drafts four Leaders; at the start of every Age it may recruit one (paid in coins) for points, discounts or science.",
    on: "Draft four Leaders, then recruit one at the start of each Age for its coins.",
  },
  {
    id: "cities",
    label: "Cities",
    about:
      "Black City cards join every Age: some make the others lose coins (pay, or take −1 VP Debt for each coin you can't or won't pay), some grant Diplomacy to sit out a war.",
    on: "Black cards, coin losses paid in coins or Debt, Diplomacy — one more card each Age.",
  },
  {
    id: "armada",
    label: "Armada",
    about:
      "Every city gets a Shipyard of four Fleets. Building a card of a Fleet's colour can move that ship ahead for its printed cost: naval wars, trade, points and Islands to explore.",
    on: "A Shipyard of four Fleets, Naval Conflicts and Islands — one more card each Age.",
  },
];

const SIDE_ITEMS = [
  {
    value: "choose",
    label: "Choose",
    hint: "Each city turns its board to Day or Night after seeing it.",
  },
  { value: "A", label: "All Day", hint: "The simpler side: the usual pick for a first game." },
  { value: "B", label: "All Night", hint: "The other side: different stages and costs." },
  { value: "random", label: "Random", hint: "Each board is dealt Day or Night at random." },
] as const;

/** The options as setup fields, for the solo panel and the room lobby alike. */
export function sevenWondersOptionFields({
  value,
  onChange,
  disabled = false,
}: {
  value: SevenWondersOptions;
  onChange: (next: SevenWondersOptions) => void;
  disabled?: boolean;
}): SetupOption[] {
  const side = SIDE_ITEMS.find((i) => i.value === value.sideMode) ?? SIDE_ITEMS[0];
  return [
    {
      id: "sideMode",
      label: "Wonder sides",
      summary: side.label,
      span: "m",
      about: "Which side of its Wonder board each city plays: Day (A) or Night (B).",
      note: side.hint,
      choice: optionChoice(
        value.sideMode,
        SIDE_ITEMS,
        (sideMode) => onChange({ ...value, sideMode }),
        disabled,
      ),
    },
    ...EXPANSIONS.map(
      (x): SetupOption => ({
        id: x.id,
        label: x.label,
        summary: value[x.id] ? "On" : "Off",
        span: "s",
        about: x.about,
        note: x.on,
        choice: optionChoice(
          value[x.id] ? "on" : "off",
          [
            { value: "off", label: "Off", hint: `No ${x.label}.` },
            { value: "on", label: "On", hint: x.on },
          ],
          (v) => onChange({ ...value, [x.id]: v === "on" }),
          disabled,
        ),
      }),
    ),
  ];
}

/**
 * The config a start sends: the expansion flags travel only when on, so a base start
 * stays byte-for-byte what it was.
 */
export function toConfig(o: SevenWondersOptions): Partial<SevenWondersConfig> {
  return {
    sideMode: o.sideMode,
    edifice: o.edifice,
    ...(o.leaders && { leaders: true }),
    ...(o.cities && { cities: true }),
    ...(o.armada && { armada: true }),
  };
}

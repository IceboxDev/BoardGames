import {
  BEST_OF,
  type BestOf,
  BOARD_SIZES,
  type BoardSize,
  type Connect4Config,
  FIRST_PLAYER_CHOICES,
  OPENING_RULES,
} from "@boardgames/core/games/connect-4/manifest";
import type { OpeningRule } from "@boardgames/core/games/connect-4/types";
import { ControlGroup } from "../../../components/setup/ControlGroup";
import { optionChoice } from "../../../components/setup/option-logic";
import { OptionControl, type SetupOption } from "../../../components/setup/SetupOptions";

interface Props {
  value: Connect4Config;
  onChange: (next: Connect4Config) => void;
  disabled?: boolean;
  /** Seat words for "who opens": solo says You / AI, a room Red / Yellow. */
  openerLabels: { seat0: string; seat1: string };
}

/** Width × height; the big boards also carry BGA's name (rows × columns) as a hint. */
const BOARD_LABELS: Record<BoardSize, { label: string; hint?: string }> = {
  "7x6": { label: "7×6 classic", hint: "BGA 6×7" },
  "6x5": { label: "6×5", hint: "Small and sharp" },
  "8x7": { label: "8×7" },
  "9x8": { label: "9×8", hint: "BGA 8×9" },
  "8x9": { label: "8×9", hint: "BGA 9×8" },
  "9x9": { label: "9×9", hint: "BGA 9×9" },
  "10x10": { label: "10×10", hint: "BGA 10×10" },
};

const OPENING_LABELS: Record<OpeningRule, { label: string; hint: string }> = {
  none: { label: "None", hint: "Red opens and keeps Red." },
  pie: {
    label: "Pie rule",
    hint: "After Red's first disc, the other player may take Red for themselves.",
  },
  swap: {
    label: "Swap rule",
    hint: "The opener places Red, Yellow, Red; then the other player picks a colour.",
  },
};

/** What a board size means for the solver's help. */
function boardNote(board: BoardSize): string | null {
  // 6×5 and 7×6 have opening books: exact from the first disc.
  if (board === "7x6" || board === "6x5") return null;
  // Past 64 bits (`(rows + 1) × cols`) the exact solver only takes over in the endgame.
  const [cols, rows] = board.split("x").map(Number);
  return (rows + 1) * cols > 64
    ? "Too big to solve from the start: hints and grades are the search's estimate until the endgame."
    : "Too big to solve from the start: hints are the AI's best guess until the middle game.";
}
const BEST_OF_LABELS: Record<BestOf, string> = { 1: "Single game", 3: "Best of 3", 5: "Best of 5" };

/** The table's options as fields: the solo setup lays them out across its panel. */
export function connect4OptionFields({
  value,
  onChange,
  disabled,
  openerLabels,
}: Props): SetupOption[] {
  const set = (patch: Partial<Connect4Config>) => onChange({ ...value, ...patch });
  const openerWords = { ...openerLabels, random: "Random" };
  return [
    {
      id: "board",
      label: "Board",
      summary: BOARD_LABELS[value.board].label,
      about:
        "The grid's width × height. Four in a row wins on every size; Board Game Arena names its sizes rows × columns.",
      choice: optionChoice(
        value.board,
        BOARD_SIZES.map((b) => ({ value: b, ...BOARD_LABELS[b] })),
        (board) => set({ board }),
        disabled,
      ),
      note: boardNote(value.board),
    },
    {
      id: "opening",
      label: "Opening rule",
      summary: OPENING_LABELS[value.opening].label,
      about:
        "Red, moving first, has the edge. An opening rule lets the second player take Red's colour after the first disc (pie) or after a three-disc opening (swap), so the opener has to keep it even.",
      choice: optionChoice(
        value.opening,
        OPENING_RULES.map((r) => ({ value: r, ...OPENING_LABELS[r] })),
        (opening) => set({ opening }),
        disabled,
      ),
      note: value.opening === "none" ? null : OPENING_LABELS[value.opening].hint,
    },
    {
      id: "match",
      label: "Match",
      summary: BEST_OF_LABELS[value.bestOf],
      about:
        "How long the match is: one game, or a series of three or five that ends once the leader can't be caught.",
      choice: optionChoice<number>(
        value.bestOf,
        BEST_OF.map((n) => ({ value: n, label: BEST_OF_LABELS[n] })),
        (bestOf) => set({ bestOf: bestOf as BestOf }),
        disabled,
      ),
      note: value.bestOf > 1 ? "The opener alternates from game to game." : null,
    },
    {
      id: "opener",
      label: value.bestOf > 1 ? "Opens game 1" : "Opens the game",
      summary: openerWords[value.firstPlayer],
      about: "Who drops the first disc. In a series the opener then alternates every game.",
      choice: optionChoice(
        value.firstPlayer,
        FIRST_PLAYER_CHOICES.map((c) => ({ value: c, label: openerWords[c] })),
        (firstPlayer) => set({ firstPlayer }),
        disabled,
      ),
    },
    {
      id: "rules",
      label: "Rules",
      summary: value.popOut ? "PopOut" : "Classic",
      about: "Classic Connect 4, or the PopOut variant where you may also remove a disc.",
      choice: optionChoice(
        value.popOut ? "popout" : "classic",
        [
          { value: "classic", label: "Classic", hint: "Drop a disc each turn." },
          {
            value: "popout",
            label: "PopOut",
            hint: "Drop a disc, or pop one of your own out of the bottom row.",
          },
        ],
        (rules) => set({ popOut: rules === "popout" }),
        disabled,
      ),
      note: value.popOut
        ? "On your turn, drop a disc or pop one of your own out of the bottom row. A threefold repeat is a draw."
        : null,
    },
    {
      id: "assists",
      label: "Assists",
      summary: value.assists ? "Hints & analysis" : "Off",
      span: "full",
      about: "Whether the solver helps during and after the game.",
      choice: optionChoice(
        value.assists ? "on" : "off",
        [
          { value: "on", label: "Hints & analysis" },
          { value: "off", label: "Off" },
        ],
        (assists) => set({ assists: assists === "on" }),
        disabled,
      ),
      note: value.assists
        ? `A hint button, the solver's evaluation bar${value.popOut ? "" : ", and every move graded after the game"}.`
        : "No hints, no evaluation — just the game.",
    },
  ];
}

/** The same fields in labelled groups — the room lobby's layout. */
export function ConfigControls(props: Props) {
  return (
    <div className="grid w-full max-w-3xl gap-3 sm:grid-cols-2">
      {connect4OptionFields(props).map((field) => (
        <div key={field.id} className={field.span === "full" ? "sm:col-span-2" : undefined}>
          <ControlGroup label={String(field.label)}>
            <div className="flex flex-col gap-2">
              <OptionControl option={field} />
              {field.note && <p className="text-xs leading-snug text-fg-muted">{field.note}</p>}
            </div>
          </ControlGroup>
        </div>
      ))}
    </div>
  );
}

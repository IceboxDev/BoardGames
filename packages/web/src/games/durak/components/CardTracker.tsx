import type { DurakPlayerView } from "@boardgames/core/games/durak/types";
import {
  ALL_RANKS,
  ALL_SUITS,
  RANK_LABELS,
  SUIT_COLORS,
  SUIT_SYMBOLS,
} from "@boardgames/core/games/durak/types";
import { MicroLabel } from "../../../components/ui/Label";
import { cn } from "../../../lib/cn";
import { type CardWhere, trackCards } from "../logic/track";

const CELL: Record<CardWhere, string> = {
  mine: "bg-accent-500/25 text-fg-strong ring-1 ring-accent-500/60",
  table: "bg-amber-400/20 text-amber-200",
  beaten: "bg-fill-soft/40 text-fg-disabled line-through decoration-1",
  held: "bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/50",
  stock: "text-amber-300 ring-1 ring-amber-400/60",
  unseen: "bg-fill-soft text-fg-secondary",
};

/**
 * The card counter's crib: all 36 cards by suit, trump last, each marked
 * where it is — yours, on the table, beaten off, seen going into someone's
 * hand, or still unseen. Everything here was public; it saves remembering.
 */
export default function CardTracker({
  view,
  labels,
}: {
  view: DurakPlayerView;
  labels: readonly string[];
}) {
  const tracked = trackCards(view);
  const suits = [...ALL_SUITS.filter((s) => s !== view.trumpSuit), view.trumpSuit];
  const unseen = 36 - tracked.size;
  const trumpsLeft = ALL_RANKS.filter((r) => {
    const t = tracked.get(`${view.trumpSuit}-${r}`);
    return !t || t.where === "held" || t.where === "table" || t.where === "stock";
  }).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-card-md bg-fill px-2 py-1.5">
          <div className="text-lg font-bold tabular-nums text-fg-strong">{unseen}</div>
          <MicroLabel>unseen</MicroLabel>
        </div>
        <div className="rounded-card-md bg-fill px-2 py-1.5">
          <div className="text-lg font-bold tabular-nums text-amber-300">{trumpsLeft}</div>
          <MicroLabel>trumps out there</MicroLabel>
        </div>
      </div>

      <table className="w-full border-separate border-spacing-0.5 text-center text-xs">
        <thead>
          <tr>
            <th aria-label="suit" />
            {ALL_RANKS.map((r) => (
              <th key={r} className="font-medium text-fg-muted">
                {RANK_LABELS[r]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {suits.map((suit) => (
            <tr
              key={suit}
              className={cn(suit === view.trumpSuit && "outline outline-1 outline-amber-400/50")}
            >
              <th
                scope="row"
                className={cn(
                  "pr-1 text-base leading-none",
                  SUIT_COLORS[suit] === "red" ? "text-rose-400" : "text-fg-primary",
                )}
                title={suit === view.trumpSuit ? `${suit} (trump)` : suit}
              >
                {SUIT_SYMBOLS[suit]}
              </th>
              {ALL_RANKS.map((rank) => {
                const t = tracked.get(`${suit}-${rank}`) ?? { where: "unseen" as const };
                const who = t.where === "held" && t.seat !== undefined ? labels[t.seat] : null;
                return (
                  <td
                    key={rank}
                    title={`${RANK_LABELS[rank]}${SUIT_SYMBOLS[suit]}: ${who ? `held by ${who}` : t.where}`}
                    className={cn("rounded-ui-md py-1 tabular-nums", CELL[t.where])}
                  >
                    {who ? who.slice(0, 1) : RANK_LABELS[rank]}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-2xs text-fg-muted">
        {(
          [
            ["mine", "In your hand"],
            ["table", "On the table"],
            ["held", "Seen picked up"],
            ["beaten", "Beaten off"],
            ["stock", "Trump under the stock"],
          ] as const
        ).map(([where, text]) => (
          <li key={where} className="flex items-center gap-1.5">
            <span className={cn("inline-block h-3 w-3 rounded-ui-md", CELL[where])} />
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}

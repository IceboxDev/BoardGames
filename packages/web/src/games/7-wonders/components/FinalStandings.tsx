import type { SevenWondersPlayerView } from "@boardgames/core/games/7-wonders/machine";
import { Button } from "../../../components/ui";
import { cn } from "../../../lib/cn";
import SevenIcon from "./SevenIcon";
import WonderMedallion from "./WonderMedallion";

/**
 * The game is over and the hand is gone: the slot it held shows the final
 * order instead of sitting empty — every city's points, most first (level
 * on points, more coins ahead, as the rules break ties). On a phone, which
 * has no action row, the way to the full results sits here too.
 */
export default function FinalStandings({
  view,
  myIndex,
  names,
  onShowResults,
}: {
  view: SevenWondersPlayerView;
  myIndex: number;
  names: readonly string[];
  /** Phones only: the results button (wide screens keep it in the action row). */
  onShowResults?: () => void;
}) {
  const order = view.players
    .map((p, seat) => ({ p, seat }))
    .sort((a, b) => b.p.score.total - a.p.score.total || b.p.coins - a.p.coins);
  return (
    <div className="flex h-full w-full max-w-md flex-col justify-center gap-2">
      <ol aria-label="Final standings" className="flex min-h-0 flex-col gap-1 overflow-y-auto">
        {order.map(({ p, seat }, k) => (
          <li
            key={seat}
            className={cn(
              "flex items-center gap-2 rounded-card-md bg-surface-900/80 py-1 pl-2 pr-3 ring-1",
              seat === myIndex ? "ring-accent-400/50" : "ring-line",
            )}
          >
            <span className="w-4 text-right text-xs font-bold tabular-nums text-fg-muted">
              {k + 1}
            </span>
            <WonderMedallion
              wonderId={p.wonderId}
              side={p.side}
              stagesBuilt={p.stagesBuilt}
              className="h-6 w-6"
            />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg-strong">
              {names[seat]}
            </span>
            <span className="flex items-center gap-1 text-sm font-bold tabular-nums text-fg-strong">
              <SevenIcon name="laurel" className="h-4 w-4" />
              {p.score.total}
            </span>
          </li>
        ))}
      </ol>
      {onShowResults && (
        <Button variant="primary" size="md" block onClick={onShowResults} className="shrink-0">
          Final results
        </Button>
      )}
    </div>
  );
}

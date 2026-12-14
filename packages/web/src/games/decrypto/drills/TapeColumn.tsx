import { Surface } from "../../../components/ui";
import { cn } from "../../../lib/cn";
import type { Drill } from "./model";

/** One keyword's column of a drill's tape: its digit, the keyword or ????, every earlier clue. */
export function TapeColumn({
  digit,
  lines,
  keyword,
  hot,
}: {
  digit: number;
  lines: Drill["tape"][number];
  keyword: string | null;
  hot: boolean;
}) {
  return (
    <Surface
      variant="tile"
      padding="sm"
      className={cn("flex min-w-0 flex-col gap-1.5", hot && "border-accent-400/60")}
    >
      <div className="flex items-baseline gap-2">
        <span className="font-semibold text-fg-strong text-lg tabular-nums">#{digit}</span>
        {keyword ? (
          <span className="drill-type min-w-0 font-bold text-accent-200 text-sm uppercase">
            {keyword}
          </span>
        ) : (
          <span className="drill-type text-fg-disabled text-sm">????</span>
        )}
      </div>
      {lines.length === 0 ? (
        <p className="text-fg-disabled text-xs italic">No clue yet</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {lines.map((l) => (
            <li key={`${l.round}-${l.clue}`} className="flex gap-2 text-sm leading-snug">
              <span className="shrink-0 pt-px text-2xs text-fg-muted tabular-nums">R{l.round}</span>
              <span className="drill-type min-w-0 text-fg-primary">{l.clue}</span>
            </li>
          ))}
        </ul>
      )}
    </Surface>
  );
}

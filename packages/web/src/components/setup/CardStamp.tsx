import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

/**
 * The corner ribbon on a briefing card: "Chosen" on the picked card, "Coming
 * soon" (muted) on a mode that isn't built yet. The card must be
 * `relative overflow-hidden` (SelectableCard's stripe chrome is).
 *
 * One geometry for every label: a fixed-width band at 45°, its centre on the
 * corner's diagonal, long enough that the card's edges cut both ends and
 * placed so the longest label ("Coming soon") sits fully inside the card. A
 * band sized to its text (the old `px-*` ribbon) slid a longer label off the
 * card's top edge.
 */
export function CardStamp({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return (
    <span
      className={cn(
        "absolute top-8.5 -right-6 w-32 rotate-45 py-0.5 text-center text-3xs leading-none font-bold whitespace-nowrap uppercase tracking-label",
        muted ? "bg-surface-600 text-fg-primary" : "bg-accent-500 text-on-accent",
      )}
    >
      {children}
    </span>
  );
}

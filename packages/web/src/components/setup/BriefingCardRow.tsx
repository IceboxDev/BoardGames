import { Children, type CSSProperties, type ReactNode } from "react";

/**
 * A row of briefing action cards (open a room, back to your solo game…):
 * one column per card, as `SetupChoiceCards` lays out its choices, so the
 * row always spans the briefing's full width — one card is as wide as the
 * strips under it, two split it in half — and never leaves an empty slot.
 * On a phone the cards stack.
 */
export function BriefingCardRow({ children }: { children: ReactNode }) {
  const style = { "--setup-cols": Children.toArray(children).length } as CSSProperties;
  return (
    <div
      style={style}
      className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[repeat(var(--setup-cols),minmax(0,1fr))] sm:gap-3"
    >
      {children}
    </div>
  );
}

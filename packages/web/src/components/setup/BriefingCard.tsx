import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { SelectableCard } from "../ui/SelectableCard";
import { CardStamp } from "./CardStamp";

// ── One briefing card ───────────────────────────────────────────────────
//
// The card every briefing row is made of: a game's ways to play on its main
// screen (ModeSelect) and its AI levels, difficulties or seats on its setup
// screen (SetupChoiceCards). One geometry and one vocabulary for all of
// them, so moving between the two screens never moves a card edge:
//
//   file line   "Mode 01" / "Level 02" / "Seat 01" — from `kind`, never typed
//   name        one line, truncated
//   description three reserved lines on a laptop (two on a phone), whether
//               the text is one line, three or absent
//   meta line   fixed height
//
// A card is either a toggle (`selected` true/false: the AI pick, stamped
// "Chosen") or a link (`selected` undefined: a mode). On a phone a toggle that
// isn't chosen folds its description away; a link always shows it. An
// `unavailable` card is a real disabled button stamped "Coming soon".
//
// This is the only user of SelectableCard's `stripe` variant
// (scripts/lint-styles.mjs keeps it that way).

/** What the card picks; names its file line. */
export type BriefingCardKind = "mode" | "level" | "seat";

const FILE_WORD: Record<BriefingCardKind, string> = {
  mode: "Mode",
  level: "Level",
  seat: "Seat",
};

export interface BriefingCardProps {
  kind: BriefingCardKind;
  /** Position in its row, from 0. */
  index: number;
  name: ReactNode;
  description?: ReactNode;
  /** The last line: a tier, a mode's tag, an epidemic count. Muted unless the caller colours it. */
  meta?: ReactNode;
  /** Stripe colour (any CSS colour). */
  accentColor?: string;
  /** Toggle state; omit for a navigation card. */
  selected?: boolean;
  /** Not built yet: disabled, stamped "Coming soon". */
  unavailable?: boolean;
  onClick?: () => void;
  /** Five or more cards in the row: smaller type. */
  dense?: boolean;
}

const NOOP = () => {};

export function BriefingCard({
  kind,
  index,
  name,
  description,
  meta,
  accentColor,
  selected,
  unavailable = false,
  onClick,
  dense = false,
}: BriefingCardProps) {
  const folds = selected === false;
  return (
    <SelectableCard
      variant="stripe"
      accentColor={accentColor}
      padding="sm"
      selected={selected}
      onClick={onClick ?? NOOP}
      disabled={unavailable}
      className="min-w-0 text-left"
    >
      {/* The name leads the DOM (and the accessible name); the file line sits
          above it on screen. */}
      <span className="contents">
        <span
          className={cn(
            "order-2 mt-0.5 block truncate font-bold tracking-tight text-fg-strong",
            dense ? "text-sm sm:text-base" : "text-base sm:text-lg",
          )}
        >
          {name}
        </span>
        <span className="order-1 text-3xs uppercase tracking-label text-fg-muted">
          {FILE_WORD[kind]} {String(index + 1).padStart(2, "0")}
        </span>
        <span
          className={cn(
            "order-3 mt-1 leading-snug text-fg-secondary",
            dense
              ? "line-clamp-3 min-h-lines-3 text-xs"
              : "line-clamp-2 min-h-lines-2 text-sm sm:line-clamp-3 sm:min-h-lines-3",
            folds && "max-sm:hidden",
          )}
        >
          {description}
        </span>
        <span className="order-4 mt-2 flex h-4 items-center gap-1.5 text-3xs font-semibold uppercase tracking-label text-fg-muted">
          {meta}
        </span>
        {unavailable ? (
          <CardStamp muted>Coming soon</CardStamp>
        ) : (
          selected && (
            // Repeats aria-pressed, so hidden from assistive tech.
            <span aria-hidden="true" className="contents">
              <CardStamp>Chosen</CardStamp>
            </span>
          )
        )}
      </span>
    </SelectableCard>
  );
}

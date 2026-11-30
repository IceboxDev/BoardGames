import type { CSSProperties, ReactNode } from "react";
import { BriefingCard, type BriefingCardKind } from "./BriefingCard";
import { type DifficultyTier, rungColor } from "./ladder";

// ── One row of choice cards ─────────────────────────────────────────────
//
// The briefing's main choice — the AI level, or a co-op game's difficulty —
// as one row of equal cards, however many there are (the row divides the
// width evenly; a phone shows them as small tiles, three to a row). Each card: a small file line, the
// name, a description clamped to three lines (the height is reserved, so
// every card in the row is the same size whichever is chosen), and a tier
// line in the tier's colour. The chosen card carries a corner stamp.
//
// Each card is a `BriefingCard`, the same card the game's main screen lists
// its modes with, so the two rows have one geometry.

export interface SetupChoice {
  id: string;
  label: ReactNode;
  description?: ReactNode;
  /** Names the tier on the card's last line (the colour comes from the card's position). */
  tier?: DifficultyTier;
  /** Replaces the tier line (e.g. Pandemic's epidemic count). */
  meta?: ReactNode;
  /** Stripe colour for a seat card (Sky Team's sides); level cards take their rung's colour. */
  accentColor?: string;
}

export interface SetupChoiceCardsProps {
  /** Accessible name of the group ("AI level"). */
  label: string;
  choices: readonly SetupChoice[];
  value: string;
  onChange: (id: string) => void;
  /** What the cards pick: "level" (AI levels, difficulties) or "seat". */
  kind?: Extract<BriefingCardKind, "level" | "seat">;
}

export function SetupChoiceCards({
  label,
  choices,
  value,
  onChange,
  kind = "level",
}: SetupChoiceCardsProps) {
  const dense = choices.length > 4;
  const style = {
    "--setup-cols": choices.length,
    "--setup-cols-phone": Math.min(choices.length, 3),
  } as CSSProperties;
  return (
    <fieldset
      aria-label={label}
      style={style}
      className="m-0 grid min-w-0 grid-cols-[repeat(var(--setup-cols-phone),minmax(0,1fr))] gap-2 border-0 p-0 sm:grid-cols-[repeat(var(--setup-cols),minmax(0,1fr))] sm:gap-3"
    >
      {choices.map((choice, index) => {
        const selected = choice.id === value;
        const color = kind === "level" ? rungColor(index) : choice.accentColor;
        return (
          <BriefingCard
            key={choice.id}
            kind={kind}
            index={index}
            name={choice.label}
            description={choice.description}
            meta={choice.meta ?? (choice.tier && <span style={{ color }}>{choice.tier}</span>)}
            accentColor={color}
            selected={selected}
            onClick={() => onChange(choice.id)}
            dense={dense}
          />
        );
      })}
    </fieldset>
  );
}

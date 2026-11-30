import type { CardColor, CardId } from "@boardgames/core/games/7-wonders/types";
import { cardIdName } from "@boardgames/core/games/7-wonders/types";
import { useState } from "react";
import { CardPreview } from "../../../../components/card-fan";
import { cn } from "../../../../lib/cn";
import { COLOR_HEX, COLOR_LABEL, defOf, TABLEAU_ORDER } from "../../card-utils";
import { EFFECT_BAND, EFFECT_BAND_ASPECT, spriteCell, spriteStyle } from "../../logic/card-art";
import CardArt from "../CardArt";

interface Props {
  tableau: readonly CardId[];
  /** Cards built in the last reveal — they glow until the next one. */
  fresh?: ReadonlySet<CardId>;
  /** The selected hand card, shown translucent where it would go. */
  ghost?: CardId | null;
  className?: string;
}

/**
 * A city's built cards on a phone. Seven colour columns can't fit 360px
 * without a sideways scroll inside the board's own scroll, so here every
 * card is a tile of its printed band and its name, in colour order (the
 * colour runs as the band itself), three to a row — nothing scrolls sideways
 * and a whole late-game city is a few rows. A tap shows the full card.
 */
export default function TableauTiles({ tableau, fresh, ghost, className }: Props) {
  const [preview, setPreview] = useState<CardId | null>(null);
  const items: { id: CardId; ghost: boolean }[] = tableau.map((id) => ({ id, ghost: false }));
  if (ghost) items.push({ id: ghost, ghost: true });
  const rank = (c: CardColor) => TABLEAU_ORDER.indexOf(c);
  // Stable sort: colour order, build order within a colour, the ghost last of its colour.
  const sorted = items
    .map((item, k) => ({ ...item, k }))
    .sort((a, b) => rank(defOf(a.id).color) - rank(defOf(b.id).color) || a.k - b.k);
  const counts = TABLEAU_ORDER.map((c) => ({
    c,
    n: tableau.filter((id) => defOf(id).color === c).length,
  })).filter(({ n }) => n > 0);

  return (
    <section
      aria-label={`${tableau.length} cards built`}
      className={cn("flex flex-col gap-2", className)}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-3xs font-semibold uppercase tracking-label text-fg-muted">
          {tableau.length} built
        </span>
        {counts.map(({ c, n }) => (
          <span
            key={c}
            className="flex items-center gap-1 text-2xs font-semibold tabular-nums text-fg-secondary"
            title={COLOR_LABEL[c]}
          >
            <span
              className="h-2 w-2 rounded-full ring-1 ring-black/40"
              style={{ backgroundColor: COLOR_HEX[c] }}
            />
            {n}
          </span>
        ))}
      </header>
      {sorted.length === 0 ? (
        <p className="text-xs text-fg-muted">No cards built yet.</p>
      ) : (
        <ul className="grid grid-cols-3 gap-1.5">
          {sorted.map(({ id, ghost: isGhost }) => {
            const name = cardIdName(id);
            const cell = spriteCell(name);
            const glow = !isGhost && (fresh?.has(id) ?? false);
            return (
              <li key={isGhost ? `ghost-${id}` : id} className="min-w-0">
                {/* biome-ignore lint/correctness/noRestrictedElements: the tile is the control itself; Button's chrome would hide the art */}
                <button
                  type="button"
                  onClick={() => setPreview(id)}
                  aria-label={`${name}, ${COLOR_LABEL[defOf(id).color]}${isGhost ? " — would go here" : ""}`}
                  className={cn(
                    "flex w-full flex-col overflow-hidden rounded-card-md bg-surface-900 text-left shadow ring-1 ring-black/50",
                    glow && "ring-2 ring-amber-300 shadow-glow-amber",
                    isGhost &&
                      "opacity-60 outline-2 outline-offset-1 outline-amber-300/80 outline-dashed saturate-50",
                  )}
                >
                  <span
                    aria-hidden
                    className="block w-full"
                    style={{
                      aspectRatio: `${EFFECT_BAND_ASPECT}`,
                      ...(cell !== undefined
                        ? spriteStyle(cell, EFFECT_BAND_ASPECT, EFFECT_BAND)
                        : { backgroundColor: COLOR_HEX[defOf(id).color] }),
                    }}
                  />
                  <span className="truncate px-1 py-0.5 text-3xs font-semibold text-fg-primary">
                    {name}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <CardPreview onClose={() => setPreview(null)}>
        {preview ? <CardArt cardId={preview} variant="showcase" /> : null}
      </CardPreview>
    </section>
  );
}

import type { ExpansionCardColor } from "@boardgames/core/games/7-wonders/expansions/types";
import type { CardId } from "@boardgames/core/games/7-wonders/types";
import { cardIdName } from "@boardgames/core/games/7-wonders/types";
import { useState } from "react";
import { CardPreview } from "../../../../components/card-fan";
import { cn } from "../../../../lib/cn";
import { COLOR_HEX, COLOR_LABEL, colorOf, TABLEAU_ORDER_CITIES } from "../../card-utils";
import {
  HEAD_BAND,
  HEAD_BAND_ASPECT,
  scrollInsets,
  spriteCell,
  spriteStyle,
} from "../../logic/card-art";
import { expansionCardArt, sheetStyle } from "../../logic/expansion-art";
import CardArt, { ScrollName } from "../CardArt";

const TILE_SCROLL = scrollInsets(HEAD_BAND);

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
 * card is a tile of its top — the name on its scroll and the band below —
 * in colour order (the colour runs as the band itself), three to a row — nothing scrolls sideways
 * and a whole late-game city is a few rows. A tap shows the full card.
 */
export default function TableauTiles({ tableau, fresh, ghost, className }: Props) {
  const [preview, setPreview] = useState<CardId | null>(null);
  const items: { id: CardId; ghost: boolean }[] = tableau.map((id) => ({ id, ghost: false }));
  if (ghost) items.push({ id: ghost, ghost: true });
  const rank = (c: ExpansionCardColor) => TABLEAU_ORDER_CITIES.indexOf(c);
  // Stable sort: colour order, build order within a colour, the ghost last of its colour.
  const sorted = items
    .map((item, k) => ({ ...item, k }))
    .sort((a, b) => rank(colorOf(a.id)) - rank(colorOf(b.id)) || a.k - b.k);
  const counts = TABLEAU_ORDER_CITIES.map((c) => ({
    c,
    n: tableau.filter((id) => colorOf(id) === c).length,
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
            // Cities / Armada cards: their printed head, name included.
            const printed = expansionCardArt(name);
            const cell = printed ? undefined : spriteCell(name);
            const glow = !isGhost && (fresh?.has(id) ?? false);
            return (
              <li key={isGhost ? `ghost-${id}` : id} className="min-w-0">
                {/* biome-ignore lint/correctness/noRestrictedElements: the tile is the control itself; Button's chrome would hide the art */}
                <button
                  type="button"
                  onClick={() => setPreview(id)}
                  aria-label={`${name}, ${COLOR_LABEL[colorOf(id)]}${isGhost ? " — would go here" : ""}`}
                  className={cn(
                    "block w-full overflow-hidden rounded-card-md bg-surface-900 text-left shadow ring-1 ring-black/50",
                    glow && "ring-2 ring-amber-300 shadow-glow-amber",
                    isGhost &&
                      "opacity-60 outline-2 outline-offset-1 outline-amber-300/80 outline-dashed saturate-50",
                  )}
                >
                  <span
                    aria-hidden
                    className="relative block w-full"
                    style={{
                      aspectRatio: `${HEAD_BAND_ASPECT}`,
                      containerType: "inline-size",
                      ...(printed
                        ? sheetStyle(printed, HEAD_BAND_ASPECT, HEAD_BAND)
                        : cell !== undefined
                          ? spriteStyle(cell, HEAD_BAND_ASPECT, HEAD_BAND)
                          : { backgroundColor: COLOR_HEX[colorOf(id)] }),
                    }}
                  >
                    {printed ? null : cell !== undefined ? (
                      <ScrollName name={name} insets={TILE_SCROLL} />
                    ) : (
                      <span className="absolute inset-x-1 top-1 truncate text-3xs font-semibold text-white">
                        {name}
                      </span>
                    )}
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

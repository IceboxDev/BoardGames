import type { Card, Suit } from "@boardgames/core/games/durak/types";
import { SUIT_SYMBOLS } from "@boardgames/core/games/durak/types";
import { rectAround } from "../../../../components/card-table";
import { cn } from "../../../../lib/cn";
import { CHALK, CHALK_SOFT, SLOT_STROKE } from "../../colors";
import { cardSpoken } from "../../logic/cards";
import { CardBack, CardFace } from "../Card";
import type { DurakTableLayout } from "./geometry";

/** How many backs a pile draws for `count` cards: thin piles exactly, thick ones capped. */
function layers(count: number): number {
  return count <= 0 ? 0 : Math.min(count, count <= 4 ? count : 4 + Math.floor((count - 4) / 6));
}

/**
 * The stock: a squared stack of backs with the face-up trump under it,
 * turned sideways and peeking out below — the last card anyone draws. When
 * the stock is gone only its suit is left, chalked on the cloth.
 */
export function Stock({
  layout,
  count,
  trump,
}: {
  layout: DurakTableLayout;
  count: number;
  trump: Card;
}) {
  const rect = rectAround(layout.stock, layout.card);
  const n = layers(Math.max(0, count - 1));
  const trumpShown = count > 0;
  return (
    <div
      className="absolute"
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
      role="img"
      aria-label={
        trumpShown
          ? `Stock: ${count} card${count === 1 ? "" : "s"}, ${cardSpoken(trump)} is trump`
          : `Stock empty, ${trump.suit} are trump`
      }
    >
      {trumpShown ? (
        <CardFace
          card={trump}
          className="absolute left-0 top-0 h-full w-full ring-2 ring-amber-300/70 shadow-glow-amber"
          style={{
            transform: `translate(${Math.round(layout.card.h * layout.trumpPeek.dx)}px, ${Math.round(layout.card.h * layout.trumpPeek.dy)}px) rotate(-90deg)`,
          }}
          ariaLabel={`${cardSpoken(trump)}, trump`}
        />
      ) : (
        <TrumpMark layout={layout} suit={trump.suit} />
      )}
      {Array.from({ length: n }, (_, i) => (
        <CardBack
          // biome-ignore lint/suspicious/noArrayIndexKey: identical face-down cards
          key={i}
          className="absolute left-0 top-0 h-full w-full"
          style={{ transform: `translate(${-i * 1.5}px, ${-i * 2}px)` }}
        />
      ))}
      {count > 0 && (
        <PileCount layout={layout} count={count} label="in stock" above={layout.trumpPeek.dy > 0} />
      )}
    </div>
  );
}

/** The trump suit chalked where the stock was. */
function TrumpMark({ layout, suit }: { layout: DurakTableLayout; suit: Suit }) {
  const red = suit === "hearts" || suit === "diamonds";
  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center rounded-card-md border-2 border-dashed"
      style={{ borderColor: SLOT_STROKE }}
    >
      <span
        className="leading-none"
        style={{ fontSize: layout.card.w * 0.7, color: red ? "#e9a3a3" : CHALK, opacity: 0.85 }}
      >
        {SUIT_SYMBOLS[suit]}
      </span>
      <span
        className={cn("uppercase tracking-label", layout.text.sub)}
        style={{ color: CHALK_SOFT }}
      >
        trump
      </span>
    </div>
  );
}

/** Beaten-off cards: a loose face-down heap, slightly askew. */
export function BeatenPile({ layout, count }: { layout: DurakTableLayout; count: number }) {
  const rect = rectAround(layout.beaten, layout.card);
  const n = layers(count);
  return (
    <div
      className="absolute"
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
      role="img"
      aria-label={`${count} card${count === 1 ? "" : "s"} beaten off`}
    >
      {n === 0 ? (
        <div
          className="absolute inset-0 flex items-center justify-center rounded-card-md border-2 border-dashed text-center"
          style={{ borderColor: SLOT_STROKE }}
        >
          <span
            className={cn("uppercase tracking-label", layout.text.sub)}
            style={{ color: CHALK_SOFT }}
          >
            beaten
          </span>
        </div>
      ) : (
        Array.from({ length: n }, (_, i) => (
          <CardBack
            // biome-ignore lint/suspicious/noArrayIndexKey: identical face-down cards
            key={i}
            className="absolute left-0 top-0 h-full w-full"
            style={{
              transform: `rotate(${((i * 37) % 23) - 11}deg) translate(${(i % 3) - 1}px, ${-i}px)`,
            }}
          />
        ))
      )}
      {count > 0 && <PileCount layout={layout} count={count} label="beaten" />}
    </div>
  );
}

function PileCount({
  layout,
  count,
  label,
  above = false,
}: {
  layout: DurakTableLayout;
  count: number;
  label: string;
  /** Above the pile (the stock's trump peeks out below it). */
  above?: boolean;
}) {
  return (
    <span
      className={cn(
        "absolute left-1/2 -translate-x-1/2 whitespace-nowrap tabular-nums",
        above ? "bottom-full mb-3" : "top-full mt-3",
        layout.text.sub,
      )}
      style={{ color: CHALK_SOFT }}
    >
      <span className="font-bold" style={{ color: CHALK }}>
        {count}
      </span>{" "}
      {label}
    </span>
  );
}

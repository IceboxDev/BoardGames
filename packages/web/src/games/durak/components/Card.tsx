import type { Card as CardData, Suit } from "@boardgames/core/games/durak/types";
import { SUIT_SYMBOLS } from "@boardgames/core/games/durak/types";
import type { CSSProperties } from "react";
import { cardChrome } from "../../../components/card-fan/card-chrome";
import { cn } from "../../../lib/cn";
import cardBackUrl from "../assets/card-back.webp";
import { cardSpoken, cardSvg } from "../logic/cards";

interface FaceProps {
  card: CardData;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

/** A card's face: the printed card on white stock. Sized by the caller. */
export function CardFace({ card, className, style, ariaLabel }: FaceProps) {
  return (
    <div
      role="img"
      aria-label={ariaLabel ?? cardSpoken(card)}
      className={cn("relative overflow-hidden rounded-card-md bg-white shadow-lg", className)}
      style={style}
    >
      <img
        src={cardSvg(card.rank, card.suit)}
        alt=""
        className="absolute inset-y-0 left-[4%] h-full w-[92%] object-fill"
        draggable={false}
      />
    </div>
  );
}

/** A card's back. Sized by the caller. */
export function CardBack({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <img
      src={cardBackUrl}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={cn("rounded-card-md object-cover shadow-md", className)}
      style={style}
    />
  );
}

interface HandCardProps {
  card: CardData;
  trumpSuit: Suit;
  selected?: boolean;
  glowing?: boolean;
  dimmed?: boolean;
}

/** A card in the hand fan: the face plus the fan's selection chrome and a trump pip. */
export default function HandCard({ card, trumpSuit, selected, glowing, dimmed }: HandCardProps) {
  const isTrump = card.suit === trumpSuit;
  return (
    <div
      className={cardChrome({
        size: "w-full aspect-card",
        selected: !!selected,
        glowClass: glowing ? "ring-2 ring-emerald-400/80 shadow-glow-emerald" : "",
        disabled: !!dimmed,
        hover: "none",
        className: "bg-white px-[4%]",
      })}
    >
      <img
        src={cardSvg(card.rank, card.suit)}
        alt={cardSpoken(card)}
        className="h-full w-full object-fill"
        draggable={false}
      />
      {isTrump && (
        <span
          title="Trump"
          className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-2xs font-bold leading-none text-amber-950 shadow"
        >
          {SUIT_SYMBOLS[card.suit]}
        </span>
      )}
    </div>
  );
}

import { sortHand } from "@boardgames/core/games/durak/deck";
import type { Card as CardData, Suit } from "@boardgames/core/games/durak/types";
import { CardFan } from "../../../components/card-fan";
import HandCard from "./Card";

interface PlayerHandProps {
  hand: CardData[];
  trumpSuit: Suit;
  /** Cards that take part in some legal move now. */
  playable: ReadonlySet<number>;
  selected: readonly number[];
  onClick: (card: CardData) => void;
  /** A card dropped on the table: the drop target under the pointer decides. */
  onDrop: (card: CardData, point: { x: number; y: number }) => void;
  disabled: boolean;
}

/** The viewer's hand, sorted by suit with trumps last; several cards can be picked at once. */
export default function PlayerHand({
  hand,
  trumpSuit,
  playable,
  selected,
  onClick,
  onDrop,
  disabled,
}: PlayerHandProps) {
  const sorted = sortHand(hand, trumpSuit);
  return (
    <CardFan
      cards={sorted}
      getCardId={(c) => c.id}
      renderCard={(card, { isHovered }) => (
        <HandCard
          card={card}
          trumpSuit={trumpSuit}
          selected={selected.includes(card.id)}
          glowing={!disabled && playable.has(card.id) && !selected.includes(card.id) && isHovered}
          dimmed={!disabled && playable.size > 0 && !playable.has(card.id)}
        />
      )}
      renderPreview={(card) => <HandCard card={card} trumpSuit={trumpSuit} />}
      onCardClick={(card) => {
        if (!disabled) onClick(card);
      }}
      onCardDragEnd={(card, point) => {
        if (!disabled && playable.has(card.id)) onDrop(card, point);
      }}
      isPlayable={(card) => playable.has(card.id)}
      disabled={disabled}
    />
  );
}

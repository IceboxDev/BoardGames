import { useMemo } from "react";
import type { FanCardLayout } from "./types";

const CARD_WIDTH = 160;
const CARD_HEIGHT = 240;
const OVERLAP_FACTOR = 0.45;
const ARC_FACTOR = 2;
const HOVER_LIFT = 50;
const HOVER_SCALE = 1.08;
const SPREAD_AMOUNT = 40;
const BOTTOM_CROP = 24;
/** The smallest a card may shrink to before the fan overlaps further instead. */
const MIN_SCALE = 0.4;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export interface FanLayoutResult {
  cards: FanCardTransform[];
  fanWidth: number;
  /** How much every card is scaled down to fit the slot (1 = full size). */
  cardScale: number;
}

export interface FanCardTransform extends FanCardLayout {
  scale: number;
  hoverX: number;
}

export function computeFanLayout(
  cardCount: number,
  hoveredIndex: number | null,
  maxRotation: number,
  containerWidth: number,
  fitCards = 7,
): FanLayoutResult {
  const cardScale = fanCardScale(containerWidth, maxRotation, fitCards);
  if (cardCount === 0) return { cards: [], fanWidth: 0, cardScale };

  // A narrow slot (a phone) first shrinks the cards, keeping the fan's
  // overlap, so each card keeps the same share of its face showing; only
  // past MIN_SCALE does the fan overlap more. The size is set for a hand of
  // `fitCards` (the game's full hand), never the cards held now, so a card
  // keeps its size — and the fan its height — as the hand shrinks.
  // The end cards lean out by their height × sin(their angle): that counts
  // against the width too, or the fan runs off both screen edges.
  const lean = leanOf(cardCount, maxRotation);
  const cardWidth = CARD_WIDTH * cardScale;
  const spacing = cardWidth * OVERLAP_FACTOR;
  const idealWidth = (cardCount - 1) * spacing + cardWidth;
  const availableWidth = Math.max(containerWidth - 2 * lean * cardScale, cardWidth);
  const actualSpacing =
    idealWidth > availableWidth && cardCount > 1
      ? (availableWidth - cardWidth) / (cardCount - 1)
      : spacing;
  const fanWidth = (cardCount - 1) * actualSpacing + cardWidth;

  const halfCount = cardCount > 1 ? (cardCount - 1) / 2 : 1;
  const angleStep = clamp(maxRotation / halfCount, 0.5, 5);

  const cards: FanCardTransform[] = [];

  for (let i = 0; i < cardCount; i++) {
    const t = i - (cardCount - 1) / 2;

    const rotation = t * angleStep;
    const arcY = t * t * ARC_FACTOR;
    const x = i * actualSpacing;
    const baseZ = i;

    let hoverX = 0;
    let liftY = 0;
    let scale = 1;
    let zIndex = baseZ;

    if (hoveredIndex !== null) {
      if (i === hoveredIndex) {
        liftY = HOVER_LIFT * cardScale;
        scale = HOVER_SCALE;
        zIndex = 50;
      } else {
        const distance = Math.abs(i - hoveredIndex);
        const direction = Math.sign(i - hoveredIndex);
        hoverX = direction * ((SPREAD_AMOUNT * cardScale) / distance);
      }
    }

    cards.push({
      x,
      y: (arcY + BOTTOM_CROP) * cardScale - liftY,
      rotation,
      zIndex,
      scale,
      hoverX,
    });
  }

  return { cards, fanWidth, cardScale };
}

/** How far a fan's end card leans out past its slot (full-size px). */
function leanOf(cardCount: number, maxRotation: number): number {
  const halfSpan = cardCount > 1 ? (cardCount - 1) / 2 : 0;
  const edgeAngle = clamp(maxRotation / Math.max(halfSpan, 1), 0.5, 5) * halfSpan;
  return CARD_HEIGHT * Math.sin((edgeAngle * Math.PI) / 180);
}

/** The card scale that fits a fan of `fitCards` across `containerWidth`. */
export function fanCardScale(containerWidth: number, maxRotation: number, fitCards: number) {
  const ideal =
    (fitCards - 1) * CARD_WIDTH * OVERLAP_FACTOR + CARD_WIDTH + 2 * leanOf(fitCards, maxRotation);
  return clamp(containerWidth / ideal, MIN_SCALE, 1);
}

export function useFanLayout(
  cardCount: number,
  hoveredIndex: number | null,
  maxRotation: number,
  containerWidth: number,
  fitCards = 7,
): FanLayoutResult {
  return useMemo(
    () => computeFanLayout(cardCount, hoveredIndex, maxRotation, containerWidth, fitCards),
    [cardCount, hoveredIndex, maxRotation, containerWidth, fitCards],
  );
}

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import CardPreview from "./CardPreview";
import type { CardFanProps } from "./types";
import { useFanLayout } from "./use-fan-layout";
import { PREVIEW_DELAY_MS, useHoverPreview } from "./use-hover-preview";

/** How far above the fan (px) a card must be let go to count as played. */
const PLAY_LIFT = 24;
const SPRING = { type: "spring" as const, stiffness: 300, damping: 25 };

export default function CardFan<T>({
  cards,
  getCardId,
  renderCard,
  renderPreview,
  onCardClick,
  onCardDragEnd,
  onCardPlay,
  disabled = false,
  maxRotation = 15,
  previewDelay = PREVIEW_DELAY_MS,
  fitCards = 7,
}: CardFanProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(600);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const {
    preview: previewCard,
    arm: armPreview,
    cancel: clearPreviewTimer,
    close: dismissPreview,
  } = useHoverPreview<T>(previewDelay);
  const didDragRef = useRef(false);

  // Measured before the first paint, so a phone never shows a full-size fan first.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setContainerWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => {
      setContainerWidth(entry.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const {
    cards: layout,
    fanWidth,
    cardScale,
  } = useFanLayout(cards.length, hoveredIndex, maxRotation, containerWidth, fitCards);

  const handlePointerEnter = useCallback(
    (index: number, pointerType: string) => {
      if (disabled || draggingIndex !== null) return;
      setHoveredIndex(index);
      clearPreviewTimer();
      // A finger arms the preview only by pressing (and holding) a card: a
      // touch "enter" with no press — a card laid out under the spot just
      // tapped — must never open one on its own.
      if (renderPreview && pointerType !== "touch") armPreview(cards[index]);
    },
    [disabled, draggingIndex, clearPreviewTimer, armPreview, renderPreview, cards],
  );

  const handlePointerLeave = useCallback(() => {
    setHoveredIndex(null);
    clearPreviewTimer();
  }, [clearPreviewTimer]);

  const closePreview = useCallback(() => {
    dismissPreview();
    setHoveredIndex(null);
  }, [dismissPreview]);

  const handlePointerDown = useCallback(
    (index: number, pointerType: string) => {
      didDragRef.current = false;
      if (renderPreview && pointerType === "touch" && !disabled) armPreview(cards[index]);
    },
    [renderPreview, disabled, armPreview, cards],
  );

  const handleDragStart = useCallback(
    (index: number) => {
      setDraggingIndex(index);
      dismissPreview();
    },
    [dismissPreview],
  );

  const handleDrag = useCallback(() => {
    didDragRef.current = true;
  }, []);

  const handleDragEnd = useCallback(
    (index: number, point: { x: number; y: number }) => {
      setDraggingIndex(null);
      if (!didDragRef.current) return;
      onCardDragEnd?.(cards[index], point);
      // Let go clearly above the fan (framer's point is page coordinates).
      const top = containerRef.current?.getBoundingClientRect().top;
      if (onCardPlay && top !== undefined && point.y - window.scrollY < top - PLAY_LIFT) {
        onCardPlay(cards[index]);
      }
    },
    [onCardDragEnd, onCardPlay, cards],
  );

  const handleClick = useCallback(
    (index: number) => {
      if (disabled || didDragRef.current) return;
      onCardClick?.(cards[index]);
    },
    [disabled, onCardClick, cards],
  );

  return (
    <>
      <div
        ref={containerRef}
        className="relative w-full"
        style={{ clipPath: "inset(-200px -200px 0px -200px)" }}
      >
        {/* As tall as the (scaled) cards: on a phone the slot shrinks to the hand. */}
        <div className="relative mx-auto" style={{ width: fanWidth, height: 240 * cardScale }}>
          <AnimatePresence mode="popLayout">
            {cards.map((card, i) => {
              const pos = layout[i];
              if (!pos) return null;
              const id = getCardId(card);
              const isHovered = hoveredIndex === i;
              const isDragging = draggingIndex === i;

              return (
                <motion.div
                  key={id}
                  className="absolute bottom-0 cursor-grab active:cursor-grabbing"
                  style={{
                    // Laid out at full width (every game draws its face for 160px) and
                    // scaled as a whole, so a phone's fan is the same fan, smaller.
                    left: pos.x - (160 * (1 - cardScale)) / 2,
                    width: 160,
                    transformOrigin: "bottom center",
                    willChange: "transform",
                  }}
                  animate={{
                    x: pos.hoverX,
                    y: pos.y,
                    rotate: pos.rotation,
                    scale: pos.scale * cardScale,
                    zIndex: pos.zIndex,
                  }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={SPRING}
                  onPointerDown={(e) => handlePointerDown(i, e.pointerType)}
                  onPointerEnter={(e) => handlePointerEnter(i, e.pointerType)}
                  onPointerLeave={handlePointerLeave}
                  onPointerUp={(e) => {
                    if (e.pointerType === "touch") clearPreviewTimer();
                  }}
                  onClick={() => handleClick(i)}
                  drag={!disabled}
                  dragSnapToOrigin
                  dragMomentum={false}
                  whileDrag={{ scale: 1.1 * cardScale, zIndex: 100, rotate: 0 }}
                  onDragStart={() => handleDragStart(i)}
                  onDrag={handleDrag}
                  onDragEnd={(_, info) => handleDragEnd(i, info.point)}
                >
                  {renderCard(card, { isHovered, isDragging })}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </div>

      {renderPreview && (
        <CardPreview onClose={closePreview}>
          {previewCard ? renderPreview(previewCard) : null}
        </CardPreview>
      )}
    </>
  );
}

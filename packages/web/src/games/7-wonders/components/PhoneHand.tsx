import type { CardId } from "@boardgames/core/games/7-wonders/types";
import { cardIdName } from "@boardgames/core/games/7-wonders/types";
import { motion, useReducedMotion } from "framer-motion";
import { type RefObject, useEffect, useRef, useState } from "react";
import { cn } from "../../../lib/cn";
import { COLOR_LABEL, defOf } from "../card-utils";
import { type BuildPrice, priceTitle } from "../logic/affordability";
import { EFFECT_BAND, EFFECT_BAND_ASPECT, spriteCell, spriteStyle } from "../logic/card-art";
import type { DraftInteraction } from "../logic/useDraftInteraction";
import SevenIcon from "./SevenIcon";

/** The outline each price draws round a tile — the fan's colours. */
const PRICE_RING: Record<BuildPrice["kind"], string> = {
  free: "ring-emerald-400",
  chain: "ring-emerald-400",
  olympia: "ring-emerald-400",
  coins: "ring-amber-400",
  none: "ring-rose-500",
};

/**
 * The hand on a phone. The desktop fan overlaps seven 160px cards into
 * strips a finger can barely hit and an eye can't read; here every card is
 * a tile of its printed band, two to a row in four rows that fill the
 * whole fixed slot the fan had, edge to edge — the tiles take their shape
 * from the slot, and the band is cropped to fit them. Each tile names the card, outlines
 * it in its price colour and shows the price; a tap opens the card sheet
 * (the whole card and what it can do). Waiting on the others, a tap still
 * opens it to read.
 */
export default function PhoneHand({
  ix,
  onOpen,
}: {
  ix: DraftInteraction;
  onOpen: (id: CardId) => void;
}) {
  const reduced = useReducedMotion();
  // Your pick is due and nothing is picked up yet: the hand breathes.
  const due = ix.selectable && ix.selected === null;
  const ref = useRef<HTMLUListElement>(null);
  const aspect = useTileAspect(ref);
  return (
    // Always four rows (a full hand is seven), so
    // a tile keeps its size and place as the hand shrinks turn by turn.
    <div className="relative h-full w-full">
      {due && (
        <motion.span
          aria-hidden
          data-testid="hand-due"
          className="pointer-events-none absolute -inset-1 rounded-card-lg ring-2 ring-amber-300/70"
          animate={reduced ? undefined : { opacity: [0.25, 1, 0.25] }}
          transition={reduced ? undefined : { duration: 1.6, repeat: Number.POSITIVE_INFINITY }}
        />
      )}
      <ul
        ref={ref}
        aria-label="Your hand"
        className="grid h-full w-full grid-cols-2 grid-rows-4 gap-1"
      >
        {ix.hand.map((id) => (
          <li key={id} className="min-h-0">
            <HandTile ix={ix} cardId={id} onOpen={onOpen} aspect={aspect} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One tile's width : height in the grid, measured (the slot's shape decides it). */
function useTileAspect(ref: RefObject<HTMLUListElement | null>): number {
  const [aspect, setAspect] = useState(EFFECT_BAND_ASPECT);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const gap = Number.parseFloat(getComputedStyle(el).rowGap) || 0;
      const w = (el.clientWidth - gap) / 2;
      const h = (el.clientHeight - gap * 3) / 4;
      if (w > 0 && h > 0) setAspect(Math.round((w / h) * 100) / 100);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return aspect;
}

function HandTile({
  ix,
  cardId,
  onOpen,
  aspect,
}: {
  ix: DraftInteraction;
  cardId: CardId;
  onOpen: (id: CardId) => void;
  aspect: number;
}) {
  const name = cardIdName(cardId);
  const def = defOf(cardId);
  const cell = spriteCell(name);
  const opts = ix.options.get(cardId);
  const price = ix.selectable && opts ? opts.price : null;
  const chosen = ix.chosen === cardId;
  const selected = ix.selected === cardId;
  const idle = !ix.selectable && !chosen;
  return (
    // biome-ignore lint/correctness/noRestrictedElements: a card tile is the control itself; Button's chrome would hide the art
    <button
      type="button"
      onClick={() => onOpen(cardId)}
      aria-label={`${name}, ${COLOR_LABEL[def.color]}${price ? ` — ${priceTitle(price)}` : ""}`}
      aria-pressed={ix.selectable ? selected : undefined}
      className={cn(
        "relative block h-full w-full overflow-hidden rounded-card-md bg-surface-900 shadow-md ring-2 ring-black/50 transition-[transform,opacity] duration-150 active:scale-[0.97]",
        price && PRICE_RING[price.kind],
        selected && "ring-amber-200 shadow-glow-amber",
        idle && "opacity-55 saturate-50",
        ix.chosen !== null && !chosen && "opacity-40 saturate-50",
      )}
      style={cell !== undefined ? spriteStyle(cell, aspect, EFFECT_BAND) : undefined}
    >
      <span className="absolute bottom-0.5 left-0.5 right-8 w-fit truncate rounded-ui-md bg-surface-950/85 px-1.5 py-px text-left text-2xs font-semibold leading-4 text-fg-strong shadow">
        {name}
      </span>
      {price && <TilePrice price={price} />}
      {chosen && (
        <span className="absolute inset-0 flex items-center justify-center bg-surface-950/40">
          <span className="-rotate-6 rounded-ui-md border-2 border-emerald-300 bg-surface-950/85 px-2 py-0.5 font-fantasy text-2xs font-bold uppercase tracking-label text-emerald-200">
            Chosen
          </span>
        </span>
      )}
    </button>
  );
}

/** The price in the tile's corner: coins, free (and why), or a cross. */
function TilePrice({ price }: { price: BuildPrice }) {
  const base =
    "absolute left-0.5 top-0.5 flex items-center gap-0.5 rounded-full bg-surface-950/90 px-1.5 py-px text-2xs font-bold leading-4 tabular-nums shadow ring-1";
  if (price.kind === "coins") {
    return (
      <span className={cn(base, "text-amber-200 ring-amber-400/70")}>
        <SevenIcon name="coin" className="h-3.5 w-3.5" />
        {price.coins}
      </span>
    );
  }
  if (price.kind === "none") {
    return (
      <span className={cn(base, "text-rose-200 ring-rose-500/70")} aria-hidden>
        ✕
      </span>
    );
  }
  return (
    <span className={cn(base, "text-emerald-200 ring-emerald-400/70")}>
      {price.kind === "chain" && <SevenIcon name="chain" className="h-3.5 w-3.5" />}
      Free
    </span>
  );
}

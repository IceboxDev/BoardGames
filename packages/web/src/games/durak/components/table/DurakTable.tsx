import type { Card, DurakPlayerView } from "@boardgames/core/games/durak/types";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import { useMemo } from "react";
import {
  CARD_FLIGHT,
  CARD_SWEEP,
  GREEN_FELT,
  INSTANT,
  type Point,
  rectAround,
  relativeSeat,
  ScaledTable,
  TableFelt,
  useTableReducedMotion,
} from "../../../../components/card-table";
import { cn } from "../../../../lib/cn";
import { CHALK, CHALK_SOFT, ROLE_COLORS, SLOT_STROKE, SLOT_STROKE_CLOSED } from "../../colors";
import { cardSpoken } from "../../logic/cards";
import { seatRole } from "../../logic/roles";
import { boutLine, statusLine } from "../../logic/status";
import { CardFace } from "../Card";
import {
  boutLayout,
  DURAK_LAYOUTS,
  type DurakTableLayout,
  seatPlates,
  type TableOrientation,
  useTableOrientation,
} from "./geometry";
import { BeatenPile, Stock } from "./Piles";
import SeatPlate from "./SeatPlate";

interface Props {
  view: DurakPlayerView;
  /** Short seat names, "You" for the viewer. */
  labels: readonly string[];
  images: readonly (string | null)[];
  /** Open attack cards the selected card beats — clickable. */
  targets?: readonly number[];
  onTarget?: (attackIndex: number) => void;
  /** Name of the player a transfer would pass the attack to, when the selection can. */
  transferTo?: string | null;
  onTransfer?: () => void;
  fit?: "box" | "width";
  orientation?: TableOrientation;
  className?: string;
  /** Looking back at an earlier position: cards jump into place, nothing flies or sweeps. */
  still?: boolean;
}

interface Placed {
  card: Card;
  slot: number;
  cover: boolean;
  from: Point;
}

/**
 * The card room's table: green baize on a walnut rim. Seats round the oval
 * (the viewer at the bottom), the stock and trump on the left, the beaten-off
 * pile on the right, and the bout in six fixed pair slots between them —
 * slots past this bout's limit are barely chalked. A card flies in from the
 * plate of whoever played it; when the bout ends the cards sweep to the
 * beaten pile, or into the defender's plate when they take.
 */
export default function DurakTable({
  view,
  labels,
  images,
  targets = [],
  onTarget,
  transferTo = null,
  onTransfer,
  fit = "box",
  orientation,
  className,
  still = false,
}: Props) {
  const layout = DURAK_LAYOUTS[useTableOrientation(orientation)];
  const reducedMotion = useTableReducedMotion();
  const reduce = reducedMotion || still;
  const n = view.players.length;
  const plates = useMemo(() => seatPlates(layout, n), [layout, n]);
  const plateOf = (seat: number) => plates[relativeSeat(seat, view.me, n)] ?? layout.centre;
  // A bout past six cards (the defender's-hand limit) gets smaller slots, fixed for the bout.
  const bout = useMemo(
    () => boutLayout(layout, Math.max(view.boutLimit, view.table.length)),
    [layout, view.boutLimit, view.table.length],
  );
  const outPlace = (seat: number) => {
    const i = view.outOrder.indexOf(seat);
    return i === -1 ? null : i + 1;
  };

  const placed: Placed[] = view.table.flatMap((pair, slot) => {
    const out: Placed[] = [{ card: pair.attack, slot, cover: false, from: plateOf(pair.by) }];
    if (pair.defense) {
      out.push({ card: pair.defense, slot, cover: true, from: plateOf(view.defenderIndex) });
    }
    return out;
  });

  // Where cards leaving the cloth go: the defender's plate if they took, else the pile.
  const exitTo: Point =
    view.table.length === 0 && view.lastBout?.taken
      ? plateOf(view.lastBout.defender)
      : layout.beaten;
  const transferSlot =
    transferTo !== null && view.table.length < bout.slots.length ? view.table.length : null;

  return (
    <div className={cn("flex min-h-0 flex-col", fit === "box" && "flex-1", className)}>
      {layout.status === null && (
        <div className="flex shrink-0 flex-col items-center px-2 pb-1 text-center">
          <p aria-live="polite" className="text-sm font-semibold leading-tight text-fg-strong">
            {statusLine(view, labels)}
          </p>
          <p className="text-2xs tabular-nums text-fg-muted">{boutLine(view)}</p>
        </div>
      )}
      <ScaledTable canvas={layout.canvas} fit={fit} testId="durak-table">
        <TableFelt layout={layout} palette={GREEN_FELT} />
        {/* The cloth as a drop target: a card let go over it is played. */}
        <div
          data-drop="table"
          aria-hidden="true"
          className="absolute rounded-full"
          style={{
            left: layout.centre.x - layout.felt.rx,
            top: layout.centre.y - layout.felt.ry,
            width: layout.felt.rx * 2,
            height: layout.felt.ry * 2,
          }}
        />

        {layout.status !== null && (
          <div
            className="absolute flex flex-col items-center gap-1 text-center"
            style={{
              left: layout.status.x - layout.statusWidth / 2,
              top: layout.status.y - 40,
              width: layout.statusWidth,
              color: CHALK,
            }}
          >
            <p aria-live="polite" className={cn("leading-tight", layout.text.status)}>
              {statusLine(view, labels)}
            </p>
            <p className={cn("tabular-nums", layout.text.sub)} style={{ color: CHALK_SOFT }}>
              {boutLine(view)}
            </p>
          </div>
        )}

        <Stock layout={layout} count={view.drawPileCount} trump={view.trumpCard} />
        <BeatenPile layout={layout} count={view.discardPile.length} />

        {bout.slots.map((at, i) => (
          <SlotOutline
            // biome-ignore lint/suspicious/noArrayIndexKey: the slots are fixed places
            key={i}
            layout={bout}
            at={at}
            open={i < view.boutLimit || i < view.table.length}
            transfer={i === transferSlot ? transferTo : null}
            onTransfer={onTransfer}
          />
        ))}

        <AnimatePresence custom={exitTo}>
          {placed.map((p) => (
            <TableCard
              key={p.card.id}
              layout={bout}
              placed={p}
              reduce={reduce}
              exitTo={exitTo}
              target={!p.cover && targets.includes(p.slot) && view.table[p.slot]?.defense === null}
              onTarget={onTarget}
            />
          ))}
        </AnimatePresence>

        {view.players.map((p) => (
          <SeatPlate
            key={p.index}
            layout={layout}
            at={plateOf(p.index)}
            label={labels[p.index] ?? ""}
            image={images[p.index] ?? null}
            isAi={p.type === "ai"}
            handCount={p.index === view.me ? view.hand.length : p.handCount}
            known={p.known}
            role={seatRole(view, p.index)}
            outPlace={outPlace(p.index)}
            isMe={p.index === view.me}
            isActive={view.actors.includes(p.index)}
            // Several AIs may be weighing a move at once (a race to throw in).
            isThinking={
              p.type === "ai" && view.phase !== "game-over" && view.actors.includes(p.index)
            }
            reduce={reduce}
          />
        ))}
      </ScaledTable>
    </div>
  );
}

function SlotOutline({
  layout,
  at,
  open,
  transfer,
  onTransfer,
}: {
  layout: DurakTableLayout;
  at: Point;
  open: boolean;
  transfer: string | null;
  onTransfer?: () => void;
}) {
  const rect = rectAround(at, layout.card);
  const style = { left: rect.x, top: rect.y, width: rect.w, height: rect.h };
  if (transfer !== null) {
    return (
      // biome-ignore lint/correctness/noRestrictedElements: a slot on the cloth is a game piece
      <button
        type="button"
        data-drop="transfer"
        onClick={onTransfer}
        className={cn(
          "absolute flex flex-col items-center justify-center gap-1 rounded-card-md border-4 border-dashed px-2 text-center font-semibold leading-tight transition-colors hover:bg-amber-300/15",
          layout.text.sub,
        )}
        style={{ ...style, borderColor: ROLE_COLORS.throws.bg, color: CHALK }}
      >
        <span aria-hidden="true">⇢</span>
        <span>Pass on to {transfer}</span>
      </button>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="absolute rounded-card-md border-2 border-dashed"
      style={{ ...style, borderColor: open ? SLOT_STROKE : SLOT_STROKE_CLOSED }}
    />
  );
}

function TableCard({
  layout,
  placed,
  reduce,
  exitTo,
  target,
  onTarget,
}: {
  layout: DurakTableLayout;
  placed: Placed;
  reduce: boolean;
  exitTo: Point;
  target: boolean;
  onTarget?: (attackIndex: number) => void;
}) {
  const at = layout.slots[placed.slot] ?? layout.centre;
  const dx = placed.cover ? layout.cover.dx : 0;
  const dy = placed.cover ? layout.cover.dy : 0;
  const rotate = placed.cover ? layout.cover.rotate : 0;
  const rect = rectAround({ x: at.x + dx, y: at.y + dy }, layout.card);
  const centre = { x: at.x + dx, y: at.y + dy };
  const label = cardSpoken(placed.card);
  const variants: Variants = {
    enter: reduce
      ? { opacity: 1, x: 0, y: 0, scale: 1, rotate }
      : {
          opacity: 0,
          x: placed.from.x - centre.x,
          y: placed.from.y - centre.y,
          scale: 0.5,
          rotate: rotate - 12,
        },
    land: { opacity: 1, x: 0, y: 0, scale: 1, rotate, transition: reduce ? INSTANT : CARD_FLIGHT },
    leave: (to: Point) =>
      reduce
        ? { opacity: 0, transition: INSTANT }
        : {
            opacity: 0,
            x: to.x - centre.x,
            y: to.y - centre.y,
            scale: 0.45,
            rotate: rotate + 15,
            transition: CARD_SWEEP,
          },
  };

  return (
    <motion.div
      data-drop={placed.cover ? undefined : `beat-${placed.slot}`}
      className={cn("absolute", placed.cover ? "z-raised-2" : "z-raised")}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
      custom={exitTo}
      variants={variants}
      initial="enter"
      animate="land"
      exit="leave"
    >
      {target && onTarget ? (
        // biome-ignore lint/correctness/noRestrictedElements: a card on the cloth is a game piece
        <button
          type="button"
          onClick={() => onTarget(placed.slot)}
          aria-label={`Beat the ${label}`}
          className="block h-full w-full cursor-pointer rounded-card-md ring-4 ring-emerald-400 shadow-glow-emerald transition-transform hover:-translate-y-1"
        >
          <CardFace card={placed.card} className="h-full w-full" />
        </button>
      ) : (
        <CardFace card={placed.card} className="h-full w-full" />
      )}
    </motion.div>
  );
}

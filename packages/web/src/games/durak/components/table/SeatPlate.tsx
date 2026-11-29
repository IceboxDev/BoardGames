import { type Card, SUIT_COLORS } from "@boardgames/core/games/durak/types";
import { AnimatePresence, motion } from "framer-motion";
import { type Point, rectAround } from "../../../../components/card-table";
import { Avatar } from "../../../../components/ui/Avatar";
import { cn } from "../../../../lib/cn";
import {
  PLATE_EDGE,
  PLATE_INK,
  PLATE_INK_SOFT,
  PLATE_PAPER,
  PLATE_RED,
  ROLE_COLORS,
} from "../../colors";
import { cardShort, cardsShort } from "../../logic/cards";
import type { SeatRole } from "../../logic/roles";
import { CardBack } from "../Card";
import type { DurakTableLayout } from "./geometry";

const ROLE_WORDS: Record<SeatRole, string> = {
  attacks: "attacks",
  defends: "defends",
  throws: "throws in",
  passed: "done",
  out: "out",
  durak: "durak",
};

interface Props {
  layout: DurakTableLayout;
  at: Point;
  label: string;
  image: string | null;
  isAi: boolean;
  handCount: number;
  /** Cards everyone knows this seat holds. */
  known: readonly Card[];
  role: SeatRole | null;
  /** 1-based place among those who went out. */
  outPlace: number | null;
  isMe: boolean;
  isActive: boolean;
  isThinking: boolean;
  reduce: boolean;
}

const ordinal = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

/**
 * A seat's paper nameplate outside the rim: who sits here, how many cards
 * they hold (a fan of backs and the count) and the cards everyone saw them
 * pick up. The role chip hangs off the top edge and pops when it changes;
 * the seat whose move it is wears the accent ring.
 */
export default function SeatPlate({
  layout,
  at,
  label,
  image,
  isAi,
  handCount,
  known,
  role,
  outPlace,
  isMe,
  isActive,
  isThinking,
  reduce,
}: Props) {
  const rect = rectAround(at, layout.plate);
  const fan = Math.min(handCount, layout.fanMax);
  const shownKnown = known.slice(0, layout.knownMax);
  const backStyle = { width: layout.miniBack.w, height: layout.miniBack.h };
  const chip = role ? ROLE_COLORS[role] : null;
  const chipText =
    role === "out" && outPlace ? `out · ${ordinal(outPlace)}` : role ? ROLE_WORDS[role] : "";
  const avatar = Math.round(layout.plate.h * 0.46);

  return (
    <div
      data-seat-plate=""
      data-active={isActive ? "" : undefined}
      className={cn(
        "absolute z-lift flex flex-col justify-between rounded-card-lg border px-3 py-2 shadow-xl transition-shadow",
        isActive && "ring-4 ring-accent-500 shadow-glow-accent",
        role === "out" && "opacity-80",
      )}
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.w,
        height: rect.h,
        background: PLATE_PAPER,
        borderColor: PLATE_EDGE,
        color: PLATE_INK,
      }}
    >
      <AnimatePresence initial={false}>
        {chip && (
          <motion.span
            key={chipText}
            initial={reduce ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { scale: 0, opacity: 0 }}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 20 }}
            className={cn(
              "absolute right-3 top-0 -translate-y-1/2 rounded-full px-3 py-0.5 uppercase leading-tight tracking-pill shadow",
              layout.text.chip,
            )}
            style={{ background: chip.bg, color: chip.ink }}
          >
            {chipText}
          </motion.span>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 items-center gap-2">
        {isAi ? (
          <span
            role="img"
            aria-label="AI player"
            className={cn(
              "flex shrink-0 items-center justify-center rounded-full",
              layout.text.avatar,
            )}
            style={{ background: PLATE_INK, color: "#f6efdc" }}
          >
            {/* Three Sharks read "Shark 1/2/3"; a narrow plate truncates the
                name, so the badge carries the number. */}
            {/ (\d+)$/.exec(label)?.[1] ?? "♠"}
          </span>
        ) : (
          <Avatar
            name={label}
            image={image}
            size="sm"
            className={cn("shrink-0", layout.text.avatar)}
          />
        )}
        <span
          className={cn(
            "min-w-0 flex-1 truncate leading-tight",
            layout.text.name,
            isMe && "font-bold",
          )}
          style={{ maxWidth: layout.plate.w - avatar - 24 }}
        >
          {label}
        </span>
        {isThinking && (
          <span
            role="status"
            aria-label="thinking"
            className="h-3 w-3 shrink-0 animate-pulse rounded-full bg-accent-500"
          />
        )}
      </div>

      <div className={cn("flex items-end justify-between gap-2", layout.text.meta)}>
        <div className="flex items-end gap-2" role="img" aria-label={`${handCount} cards in hand`}>
          <div className="flex items-end" aria-hidden="true">
            {Array.from({ length: fan }, (_, i) => (
              <CardBack
                // biome-ignore lint/suspicious/noArrayIndexKey: identical face-down cards
                key={i}
                className="shrink-0 rounded-card-md shadow-sm"
                style={{
                  ...backStyle,
                  marginLeft: i === 0 ? 0 : -Math.round(layout.miniBack.w * 0.62),
                }}
              />
            ))}
          </div>
          <span className={cn("tabular-nums", layout.text.count)}>{handCount}</span>
        </div>
        {shownKnown.length > 0 && (
          <div
            className="flex items-end gap-1"
            title={`Everyone saw ${isMe ? "you" : label} pick up: ${cardsShort(known)}`}
          >
            <span
              className="uppercase tracking-label"
              style={{ color: PLATE_INK_SOFT, fontSize: "0.7em" }}
            >
              holds
            </span>
            <span className="flex items-baseline gap-1 font-semibold tabular-nums">
              {shownKnown.map((card) => (
                <span
                  key={card.id}
                  style={{ color: SUIT_COLORS[card.suit] === "red" ? PLATE_RED : PLATE_INK }}
                >
                  {cardShort(card)}
                </span>
              ))}
            </span>
            {known.length > shownKnown.length && (
              <span style={{ color: PLATE_INK_SOFT }}>+{known.length - shownKnown.length}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

import type { BotcView } from "@boardgames/core/games/blood-on-the-clocktower/online/view";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { cn } from "../../../../lib/cn";
import { type ArtName, artUrl } from "../../art";
import { type Announcement, announcementOf } from "../day-parts";
import { Emblem } from "./Art";

/** How long an announcement stays up — shorter once a vote is on, whose panel it covers. */
const SHOW_MS = 2800;
const VOTE_SHOW_MS = 1800;

/** The painted scene behind each kind of announcement (the end: the winners' scene). */
const SCENE: Record<Announcement["tone"], ArtName> = {
  night: "scene-night",
  day: "scene-day",
  vote: "scene-vote",
  grave: "scene-grave",
  end: "scene-good",
};

const TONE: Record<Announcement["tone"], string> = {
  night: "border-purple-300/40 bg-purple-950/90",
  day: "border-amber-300/40 bg-surface-900/90",
  vote: "border-sky-300/40 bg-surface-900/90",
  grave: "border-rose-400/40 bg-surface-950/90",
  end: "border-amber-300/50 bg-surface-950/90",
};

/**
 * A card across the square whenever the game enters a new part — "Night 2",
 * "Day 2: Ada died in the night", "Ada nominates Basil", the count — held
 * long enough to read, then gone. It never takes a click.
 */
export function PhaseBanner({ view }: { view: BotcView }) {
  const next = announcementOf(view);
  const [shown, setShown] = useState<Announcement | null>(null);
  const key = next?.key ?? null;

  // A new key raises the card; the timer belongs to that key alone. The
  // announcement is read through `key`, so a re-render with the same key
  // (a chat line) neither restarts nor lowers it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the announcement's key only
  useEffect(() => {
    if (!next) return;
    setShown(next);
    const id = setTimeout(
      () => setShown(null),
      next.key.startsWith("voting:") || next.key.startsWith("defence:") ? VOTE_SHOW_MS : SHOW_MS,
    );
    return () => clearTimeout(id);
  }, [key]);

  const scene = shown
    ? artUrl(
        shown.tone === "end" && view.phase.kind === "ended" && view.phase.winner === "evil"
          ? "scene-evil"
          : SCENE[shown.tone],
      )
    : undefined;
  const frame = artUrl("frame-banner");

  return (
    <div className="pointer-events-none absolute inset-0 z-raised flex items-center justify-center p-4">
      <AnimatePresence>
        {shown && (
          <motion.div
            key={shown.key}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, scale: 0.92, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -8 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className={cn(
              "relative w-full max-w-xl overflow-hidden rounded-card-2xl shadow-2xl",
              !scene && cn("border backdrop-blur", TONE[shown.tone]),
            )}
          >
            {scene && (
              <>
                <img
                  src={scene}
                  alt=""
                  draggable={false}
                  className="absolute inset-0 size-full object-cover"
                />
                <span className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(8,6,10,0.78)_0%,rgba(8,6,10,0.55)_55%,rgba(8,6,10,0.25)_100%)]" />
              </>
            )}
            {frame && (
              <img
                src={frame}
                alt=""
                draggable={false}
                className="pointer-events-none absolute inset-0 z-lift size-full"
              />
            )}
            <span className="relative z-lift flex aspect-[3/1] min-h-40 flex-col items-center justify-center gap-1 px-14 py-6 text-center">
              <Emblem
                emoji={shown.icon}
                className="size-16 text-5xl drop-shadow-[0_4px_8px_rgba(0,0,0,0.7)]"
              />
              <span className="font-serif text-3xl font-black text-fg-strong drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                {shown.title}
              </span>
              <span className="text-base text-fg-primary drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                {shown.detail}
              </span>
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

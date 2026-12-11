// The type layer every Wrapped scene shares: the rulebook eyebrow, the
// headline, the body, the rank flag, and the one entrance they all use (a
// short rise, staggered top to bottom, then still). Pieces move; type
// doesn't — it arrives and stays put. Reduced motion keeps the layout and
// fades.

import type { WrappedRank, WrappedStory } from "@boardgames/core/protocol";
import { animate, motion, useReducedMotion } from "framer-motion";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { resolveGame } from "../../../lib/games-by-slug.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { WRAPPED_TYPE } from "../wrapped-theme.ts";
import { EASE, formatValue } from "./rules.ts";

export function Rise({
  children,
  delay = 0,
  className,
  as = "div",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  /** `li` when the risen element is itself a list item. */
  as?: "div" | "li";
}) {
  const reduced = useReducedMotion();
  const props = {
    className,
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduced ? 0.2 : 0.55, delay: reduced ? 0 : delay, ease: EASE },
  };
  return as === "li" ? (
    <motion.li {...props}>{children}</motion.li>
  ) : (
    <motion.div {...props}>{children}</motion.div>
  );
}

/** A number that counts up to its value (after `delay` seconds). */
export function CountUp({
  value,
  decimals = 0,
  delay = 0,
  duration,
}: {
  value: number;
  decimals?: number;
  delay?: number;
  duration?: number;
}) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced) {
      setShown(value);
      return;
    }
    const controls = animate(0, value, {
      delay,
      duration: duration ?? Math.min(1.8, 0.6 + Math.log10(Math.abs(value) + 1) * 0.45),
      ease: EASE,
      onUpdate: setShown,
    });
    return () => controls.stop();
  }, [value, reduced, delay, duration]);
  return <span className="tabular-nums">{formatValue(shown, decimals)}</span>;
}

export function Eyebrow({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <div className="text-xs font-semibold uppercase tracking-eyebrow text-[color:var(--wr-gold-hi)] sm:text-sm">
      {children}
    </div>
  );
}

export function Headline({
  children,
  size = "lg",
}: {
  children: ReactNode;
  size?: "md" | "lg" | "xl";
}) {
  const type = {
    md: WRAPPED_TYPE.headlineMd,
    lg: WRAPPED_TYPE.headline,
    xl: WRAPPED_TYPE.headlineXl,
  };
  return <h2 className={type[size]}>{children}</h2>;
}

export function Body({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p className="max-w-prose text-base text-fg-secondary text-pretty short:text-sm sm:text-lg">
      {children}
    </p>
  );
}

/** The rank, as a small gilt pennant on one line: only ever there when it flatters. */
export function RankFlag({ rank }: { rank?: WrappedRank }) {
  if (!rank) return null;
  return (
    <span className="inline-flex max-w-full items-baseline gap-1.5 whitespace-nowrap rounded-full bg-[color:var(--wr-gold)]/15 px-2.5 py-0.5 text-xs font-semibold text-fg-primary ring-1 ring-[color:var(--wr-gold)]/50 ring-inset sm:text-sm">
      <span className="font-headline text-sm font-bold text-[color:var(--wr-gold-hi)] sm:text-base">
        #{rank.place}
      </span>
      <span className="text-fg-muted">of {rank.of}</span>
      {rank.behind && <span className="truncate text-fg-secondary">· behind {rank.behind}</span>}
    </span>
  );
}

/** The body line core writes for a rank ("3rd in the group for nights, out of 22."). */
const RANK_LINE =
  /^(\d+(st|nd|rd|th) in the group for .+, out of \d+|Nobody in the group had more .+)\.$/;

/**
 * Says the rank once: when the body is only the rank in words, the pill takes
 * its place (it also says who's ahead) — except first place, whose sentence
 * ("Nobody in the group had more…") says it better than "#1".
 */
function sayRankOnce(body: ReactNode, rank?: WrappedRank) {
  if (!rank || typeof body !== "string" || !RANK_LINE.test(body)) return { body, rank };
  return rank.place === 1 ? { body, rank: undefined } : { body: undefined, rank };
}

export function GameArt({
  slug,
  story,
  className,
}: {
  slug: string;
  story: WrappedStory;
  className?: string;
}) {
  const game = resolveGame(slug);
  const title = story.games[slug]?.title ?? game?.title ?? slug;
  if (!game) {
    return (
      <div
        className={`wr-box flex items-center justify-center rounded-card-md p-3 text-center font-headline text-lg text-[color:var(--wr-gold-hi)] ${className ?? ""}`}
      >
        {title}
      </div>
    );
  }
  return (
    <img
      src={game.thumbnail}
      alt={title}
      className={`object-cover ${className ?? ""}`}
      draggable={false}
    />
  );
}

export function Person({
  userId,
  story,
  size = "xl",
  className,
}: {
  userId: string;
  story: WrappedStory;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const p = story.players[userId];
  return (
    <Avatar name={p?.name ?? "?"} image={p?.image ?? null} size={size} ring className={className} />
  );
}

/**
 * A scene's layout: the eyebrow, the pieces on the table (`stage`), then the
 * headline, body and rank under them. The stage has a fixed height per
 * breakpoint, so the type below never jumps while pieces move.
 */
export function Scene({
  eyebrow,
  stage,
  headline,
  body,
  rank,
  after,
  size = "lg",
  stageClassName = "h-56 xs2:h-64 sm:h-80 short:h-44",
  delay = 0.55,
}: {
  eyebrow?: ReactNode;
  stage: ReactNode;
  headline?: ReactNode;
  body?: ReactNode;
  rank?: WrappedRank;
  /** Anything under the body (a guess result, a value line). */
  after?: ReactNode;
  size?: "md" | "lg" | "xl";
  stageClassName?: string;
  /** When the type arrives, s — after the pieces have made their move. */
  delay?: number;
}) {
  const said = sayRankOnce(body, rank);
  return (
    <div className="mx-auto flex h-full w-full max-w-xl flex-col justify-center gap-4 px-6 py-16 short:gap-3 short:py-12 sm:gap-5 sm:px-8">
      <Rise>
        <Eyebrow>{eyebrow}</Eyebrow>
      </Rise>
      <div className={`relative w-full shrink-0 ${stageClassName}`}>{stage}</div>
      {headline && (
        <Rise delay={delay}>
          <Headline size={size}>{headline}</Headline>
        </Rise>
      )}
      {(said.body || said.rank || after) && (
        <Rise delay={delay + 0.12} className="flex flex-col items-start gap-3">
          <Body>{said.body}</Body>
          {after}
          <RankFlag rank={said.rank} />
        </Rise>
      )}
    </div>
  );
}

/**
 * A scene built to a fixed size (the box, the envelope), drawn at that size
 * and scaled down as a whole when the screen is smaller, so a short phone sees
 * the same composition instead of a cropped or scrolling one. Never scales up.
 *
 * `focus` frames only part of the scene (its rows in px, top to bottom) — what
 * is on show before the piece opens — so that part is drawn as large as fits;
 * dropping it pulls back smoothly to the whole scene. Anything outside the
 * frame is clipped top and bottom (never at the sides: a tilted piece's corners
 * reach past its layout box).
 */
export function Fit({
  width,
  focus,
  children,
  className = "",
  innerClassName = "",
}: {
  /** The width the scene is designed at, px. */
  width: number;
  focus?: { top: number; bottom: number };
  children: ReactNode;
  className?: string;
  innerClassName?: string;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ scale: 1, shift: 0 });
  const top = focus?.top;
  const bottom = focus?.bottom;
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const measure = () => {
      const h = i.offsetHeight;
      // A frame only matters when the whole scene doesn't fit as it is.
      const whole = o.clientWidth >= i.offsetWidth && o.clientHeight >= h;
      const t = whole ? 0 : (top ?? 0);
      const b = whole ? h : (bottom ?? h);
      const k = Math.min(1, o.clientWidth / i.offsetWidth, o.clientHeight / (b - t));
      const scale = Number.isFinite(k) && k > 0 ? k : 1;
      // Scaled about its centre, the frame's middle is moved onto the screen's.
      setView({ scale, shift: (h / 2 - (t + b) / 2) * scale });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, [top, bottom]);
  const moved = view.scale < 1 || view.shift !== 0;
  return (
    <div
      ref={outer}
      className={`relative flex items-center justify-center overflow-x-visible overflow-y-clip ${className}`}
    >
      <div
        ref={inner}
        className={`shrink-0 ${innerClassName}`}
        style={{
          width,
          transform: moved ? `translateY(${view.shift}px) scale(${view.scale})` : undefined,
          transition: "transform 700ms cubic-bezier(0.23, 1, 0.32, 1)",
        }}
      >
        {children}
      </div>
    </div>
  );
}

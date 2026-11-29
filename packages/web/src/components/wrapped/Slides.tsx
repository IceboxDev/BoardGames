// One component per Wrapped slide kind. Slides are self-describing (their own
// copy and numbers, frozen at build), so these only lay them out and move
// them: every entrance is a short rise-and-fade staggered top to bottom, and
// reduced motion keeps the layout with no movement.

import type { WrappedItem, WrappedSlide, WrappedStory } from "@boardgames/core/protocol";
import { animate, motion, useReducedMotion } from "framer-motion";
import { type ReactNode, useEffect, useId, useState } from "react";
import { resolveGame } from "../../lib/games-by-slug.ts";
import { Avatar } from "../ui/Avatar.tsx";
import { Surface } from "../ui/Surface.tsx";
import { verdictOf } from "./story-parts.ts";
import { archetypeEmblem, posterBackdrop } from "./wrapped-art.ts";
import { WASH, WRAPPED_TYPE } from "./wrapped-theme.ts";

type SlideProps<K extends WrappedSlide["kind"]> = {
  slide: Extract<WrappedSlide, { kind: K }>;
  story: WrappedStory;
};

// ── Motion ─────────────────────────────────────────────────────────────

const EASE = [0.22, 1, 0.36, 1] as const;

function Rise({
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

/** A number that counts up to its value. */
export function CountUp({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced) {
      setShown(value);
      return;
    }
    const controls = animate(0, value, {
      duration: Math.min(1.8, 0.6 + Math.log10(Math.abs(value) + 1) * 0.45),
      ease: EASE,
      onUpdate: setShown,
    });
    return () => controls.stop();
  }, [value, reduced]);
  return (
    <span className="tabular-nums">
      {shown.toLocaleString("en-GB", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
    </span>
  );
}

// ── Shared pieces ──────────────────────────────────────────────────────

function Eyebrow({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <div className="text-xs font-semibold uppercase tracking-eyebrow text-[color:var(--wr-a)] sm:text-sm">
      {children}
    </div>
  );
}

function Headline({ children, size = "lg" }: { children: ReactNode; size?: "lg" | "xl" }) {
  return (
    <h2 className={size === "xl" ? WRAPPED_TYPE.headlineXl : WRAPPED_TYPE.headline}>{children}</h2>
  );
}

function Body({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p className="max-w-prose text-base text-fg-secondary text-pretty sm:text-lg">{children}</p>
  );
}

function RankPill({ rank }: { rank?: { place: number; of: number; behind?: string } }) {
  if (!rank) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-fill px-3 py-1 ring-1 ring-line-strong ring-inset text-sm font-semibold text-fg-primary">
      <span className="text-[color:var(--wr-a)]">#{rank.place}</span>
      <span className="text-fg-muted">of {rank.of}</span>
      {rank.behind && <span className="text-fg-secondary">· behind {rank.behind}</span>}
    </span>
  );
}

function GameArt({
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
        className={`flex items-center justify-center rounded-card-xl bg-fill-strong p-4 text-center font-headline text-xl text-fg-strong ${className ?? ""}`}
      >
        {title}
      </div>
    );
  }
  return (
    <img
      src={game.thumbnail}
      alt={title}
      className={`rounded-card-xl object-cover shadow-2xl shadow-black/50 ${className ?? ""}`}
      draggable={false}
    />
  );
}

function Person({
  userId,
  story,
  size = "xl",
}: {
  userId: string;
  story: WrappedStory;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const p = story.players[userId];
  return <Avatar name={p?.name ?? "?"} image={p?.image ?? null} size={size} ring />;
}

function personName(story: WrappedStory, userId: string): string {
  return story.players[userId]?.name ?? "Someone";
}

/** The layout every slide shares: content stacked in the middle third. */
function Frame({ children, align = "start" }: { children: ReactNode; align?: "start" | "center" }) {
  return (
    <div
      className={`mx-auto flex h-full w-full max-w-2xl flex-col justify-center gap-5 px-6 py-20 sm:gap-6 sm:px-10 ${
        align === "center" ? "items-center text-center" : ""
      }`}
    >
      {children}
    </div>
  );
}

// ── Kinds ──────────────────────────────────────────────────────────────

function ChapterSlide({ slide }: SlideProps<"chapter">) {
  return (
    <Frame align="center">
      <Rise>
        <Eyebrow>{slide.eyebrow}</Eyebrow>
      </Rise>
      <Rise delay={0.15}>
        <Headline size="xl">{slide.headline}</Headline>
      </Rise>
      <Rise delay={0.3}>
        <div className="mx-auto h-1 w-24 rounded-full bg-[color:var(--wr-a)]" />
      </Rise>
    </Frame>
  );
}

function StatSlide({ slide, story }: SlideProps<"stat">) {
  return (
    <Frame>
      {slide.slug && resolveGame(slide.slug) && (
        <Rise>
          <GameArt slug={slide.slug} story={story} className="aspect-video w-40 sm:w-52" />
        </Rise>
      )}
      <Rise delay={0.05}>
        <Eyebrow>{slide.eyebrow}</Eyebrow>
      </Rise>
      <Rise delay={0.12}>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-7xl font-black leading-none tracking-tight text-fg-strong sm:text-9xl">
            <CountUp value={slide.value} decimals={slide.decimals} />
          </span>
          {slide.unit && (
            <span className="text-xl font-semibold text-[color:var(--wr-a)] sm:text-2xl">
              {slide.unit}
            </span>
          )}
        </div>
      </Rise>
      <Rise delay={0.3}>
        <Headline>{slide.headline}</Headline>
      </Rise>
      <Rise delay={0.45} className="flex flex-col items-start gap-3">
        <Body>{slide.body}</Body>
        <RankPill rank={slide.rank} />
      </Rise>
    </Frame>
  );
}

function ItemThumb({ item, story }: { item: WrappedItem; story: WrappedStory }) {
  if (item.slug && resolveGame(item.slug)) {
    return (
      <GameArt
        slug={item.slug}
        story={story}
        className="aspect-video w-12 shrink-0 xs2:w-16 sm:w-20"
      />
    );
  }
  if (item.userId) return <Person userId={item.userId} story={story} size="md" />;
  return null;
}

function RankingSlide({ slide, story }: SlideProps<"ranking">) {
  const top = Math.max(...slide.items.map((i) => i.value), 1);
  return (
    <Frame>
      <Rise>
        <Eyebrow>{slide.eyebrow}</Eyebrow>
      </Rise>
      <Rise delay={0.1}>
        <Headline>{slide.headline}</Headline>
      </Rise>
      <ol className="flex flex-col gap-2.5">
        {slide.items.map((item, i) => (
          <Rise as="li" key={item.label} delay={0.25 + i * 0.12}>
            <Surface
              variant="tile"
              radius="lg"
              padding="none"
              className="relative flex items-center gap-3 overflow-hidden border-line bg-fill-soft px-3 py-2.5"
            >
              <motion.div
                aria-hidden
                className="absolute inset-y-0 left-0 bg-[color:var(--wr-a)] opacity-15"
                initial={{ width: 0 }}
                animate={{ width: `${(item.value / top) * 100}%` }}
                transition={{ duration: 0.9, delay: 0.35 + i * 0.12, ease: EASE }}
              />
              <span className="relative w-6 text-center text-xl font-black text-[color:var(--wr-a)]">
                {i + 1}
              </span>
              <span className="relative">
                <ItemThumb item={item} story={story} />
              </span>
              <span className="relative line-clamp-2 min-w-0 flex-1 text-sm font-semibold leading-tight text-fg-strong xs2:text-base sm:text-lg">
                {item.label}
              </span>
              <span className="relative shrink-0 text-xs font-medium text-fg-secondary xs2:text-sm">
                {item.valueLabel}
              </span>
            </Surface>
          </Rise>
        ))}
      </ol>
      <Rise delay={0.3 + slide.items.length * 0.12}>
        <Body>{slide.body}</Body>
      </Rise>
    </Frame>
  );
}

function Columns({ items, highlight }: { items: WrappedItem[]; highlight?: number }) {
  const reduced = useReducedMotion();
  const top = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="flex h-48 items-end gap-1.5 sm:h-56 sm:gap-2.5">
      {items.map((item, i) => {
        const lit = i === highlight;
        return (
          <div
            key={item.label}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
          >
            <span className={`text-xs font-semibold ${lit ? "text-fg-strong" : "text-fg-muted"}`}>
              {item.value > 0 ? item.value : ""}
            </span>
            <motion.div
              className={`w-full rounded-t-ui-md ${lit ? "bg-[color:var(--wr-a)]" : "bg-fill-strong"}`}
              initial={{ height: reduced ? `${(item.value / top) * 100}%` : "0%" }}
              animate={{ height: `${Math.max((item.value / top) * 100, item.value > 0 ? 3 : 0)}%` }}
              transition={{ duration: 0.8, delay: 0.3 + i * 0.05, ease: EASE }}
              title={item.valueLabel}
            />
            <span
              className={`truncate text-2xs sm:text-xs ${lit ? "font-semibold text-fg-strong" : "text-fg-muted"}`}
            >
              {item.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Donut({ items, highlight }: { items: WrappedItem[]; highlight?: number }) {
  const reduced = useReducedMotion();
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const r = 70;
  const c = 2 * Math.PI * r;
  let acc = 0;
  // A hairline of background between slices (none when one slice is the whole ring).
  const slices = items.filter((i) => i.value > 0).length;
  const gapped = (len: number) => (slices > 1 && len > 0 ? Math.max(len - 3, 0.5) : len);
  // Distinct hues, not shades of the chapter colour: every slice must be told apart.
  const tones = [
    "var(--color-heat)",
    "var(--color-neon-cyan)",
    "var(--color-ok-strong)",
    "var(--color-neon-pink)",
    "var(--color-warn-gold)",
  ];
  const shown = items.map((item, i) => ({ item, tone: tones[i % tones.length], i }));
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-8">
      <svg
        viewBox="0 0 180 180"
        className="h-40 w-40 -rotate-90 sm:h-48 sm:w-48"
        aria-hidden="true"
      >
        <circle
          cx="90"
          cy="90"
          r={r}
          fill="none"
          stroke="var(--color-fill-strong)"
          strokeWidth="22"
        />
        {items.map((item, i) => {
          const len = (item.value / total) * c;
          const offset = acc;
          acc += len;
          return (
            <motion.circle
              key={item.label}
              cx="90"
              cy="90"
              r={r}
              fill="none"
              stroke={tones[i % tones.length]}
              strokeWidth={i === highlight ? 26 : 22}
              strokeDashoffset={-offset}
              initial={{ strokeDasharray: reduced ? `${gapped(len)} ${c}` : `0 ${c}` }}
              animate={{ strokeDasharray: `${gapped(len)} ${c}` }}
              transition={{ duration: 0.9, delay: 0.3 + i * 0.15, ease: EASE }}
            />
          );
        })}
      </svg>
      <ul className="flex flex-col gap-2">
        {shown
          .filter(({ item }) => item.value > 0)
          .map(({ item, tone, i }) => (
            <li key={item.label} className="flex items-center gap-2.5 text-base">
              <span className="h-3 w-3 rounded-full" style={{ background: tone }} />
              <span
                className={i === highlight ? "font-semibold text-fg-strong" : "text-fg-secondary"}
              >
                {item.label}
              </span>
              <span className="text-fg-muted">{item.valueLabel}</span>
            </li>
          ))}
      </ul>
    </div>
  );
}

function ChartSlide({ slide }: SlideProps<"chart">) {
  return (
    <Frame>
      <Rise>
        <Eyebrow>{slide.eyebrow}</Eyebrow>
      </Rise>
      <Rise delay={0.1}>
        <Headline>{slide.headline}</Headline>
      </Rise>
      <Rise delay={0.2}>
        {slide.chart === "columns" ? (
          <Columns items={slide.items} highlight={slide.highlight} />
        ) : (
          <Donut items={slide.items} highlight={slide.highlight} />
        )}
      </Rise>
      <Rise delay={0.5}>
        <Body>{slide.body}</Body>
      </Rise>
    </Frame>
  );
}

function PersonSlide({ slide, story }: SlideProps<"person">) {
  return (
    <Frame align="center">
      <Rise>
        <Eyebrow>{slide.eyebrow}</Eyebrow>
      </Rise>
      <Rise delay={0.12}>
        <div className="scale-125 py-3 sm:scale-150 sm:py-6">
          <Person userId={slide.userId} story={story} />
        </div>
      </Rise>
      <Rise delay={0.25}>
        <div className="text-lg font-semibold text-fg-primary">
          {personName(story, slide.userId)}
        </div>
        <div className="text-sm font-semibold text-[color:var(--wr-a)]">{slide.valueLabel}</div>
      </Rise>
      <Rise delay={0.38}>
        <Headline>{slide.headline}</Headline>
      </Rise>
      <Rise delay={0.5}>
        <Body>{slide.body}</Body>
      </Rise>
    </Frame>
  );
}

function VersusSlide({ slide, story }: SlideProps<"versus">) {
  const side = (userId: string, value: number, label: string, delay: number) => (
    <Rise delay={delay} className="flex flex-1 flex-col items-center gap-2">
      <Person userId={userId} story={story} size="lg" />
      <span className="max-w-full truncate text-sm font-medium text-fg-secondary">
        {personName(story, userId)}
      </span>
      <span className="text-5xl font-black text-fg-strong sm:text-6xl">
        <CountUp value={value} />
      </span>
      <span className="text-xs uppercase tracking-label text-fg-muted">{label}</span>
    </Rise>
  );
  return (
    <Frame align="center">
      <Rise>
        <Eyebrow>{slide.eyebrow}</Eyebrow>
      </Rise>
      <div className="flex w-full items-center gap-3">
        {side(story.userId, slide.mine, slide.mineLabel, 0.15)}
        <Rise delay={0.3}>
          <span className="font-headline text-2xl italic text-[color:var(--wr-a)]">vs</span>
        </Rise>
        {side(slide.userId, slide.theirs, slide.theirsLabel, 0.25)}
      </div>
      <Rise delay={0.45}>
        <Headline>{slide.headline}</Headline>
      </Rise>
      <Rise delay={0.55}>
        <Body>{slide.body}</Body>
      </Rise>
    </Frame>
  );
}

function GameSlide({ slide, story }: SlideProps<"game">) {
  const reduced = useReducedMotion();
  return (
    <Frame>
      <Rise>
        <Eyebrow>{slide.eyebrow}</Eyebrow>
      </Rise>
      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.92, rotate: -2 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ duration: 0.7, delay: 0.1, ease: EASE }}
        className="self-start"
      >
        <GameArt slug={slide.slug} story={story} className="aspect-video w-full max-w-md" />
      </motion.div>
      {slide.valueLabel && (
        <Rise delay={0.3}>
          <span className="text-lg font-bold text-[color:var(--wr-a)]">{slide.valueLabel}</span>
        </Rise>
      )}
      <Rise delay={0.38}>
        <Headline>{slide.headline}</Headline>
      </Rise>
      <Rise delay={0.5}>
        <Body>{slide.body}</Body>
      </Rise>
    </Frame>
  );
}

function ArchetypeSlide({ slide }: SlideProps<"archetype">) {
  const reduced = useReducedMotion();
  const emblem = archetypeEmblem(slide.archetypeId);
  return (
    <Frame align="center">
      <Rise>
        <Eyebrow>{slide.eyebrow}</Eyebrow>
      </Rise>
      {emblem && (
        <motion.img
          src={emblem}
          alt=""
          className="h-32 w-32 object-contain drop-shadow-2xl sm:h-40 sm:w-40"
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: -12 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 150, damping: 15, delay: 0.1 }}
        />
      )}
      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.9, delay: 0.2, ease: EASE }}
      >
        <h2 className={WRAPPED_TYPE.archetype}>{slide.name}</h2>
      </motion.div>
      <Rise delay={0.5}>
        <Body>{slide.body}</Body>
      </Rise>
      <div className="flex flex-wrap justify-center gap-2">
        {slide.reasons.map((r, i) => (
          <Rise key={r} delay={0.7 + i * 0.12}>
            <span className="inline-block rounded-full bg-fill px-3 py-1 ring-1 ring-line-strong ring-inset text-sm text-fg-primary">
              {r}
            </span>
          </Rise>
        ))}
      </div>
    </Frame>
  );
}

/** The laurel: nine leaves up each side of the medallion. */
const LEAVES = [-200, 20].flatMap((base, side) =>
  Array.from({ length: 9 }, (_, step) => {
    const deg = side === 0 ? base + step * 22 : base - step * 22;
    const rad = (deg * Math.PI) / 180;
    return {
      id: `${side}-${step}`,
      x: 60 + Math.cos(rad) * 52,
      y: 60 + Math.sin(rad) * 52,
      rotate: deg + 90,
    };
  }),
);

/** A laurel-ringed medallion in the chapter's colours. */
function Medallion({ big = false, fill = false }: { big?: boolean; fill?: boolean }) {
  const gradient = useId();
  return (
    <svg
      viewBox="0 0 120 120"
      className={fill ? "h-full w-full" : big ? "h-40 w-40 sm:h-48 sm:w-48" : "h-12 w-12"}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--wr-a)" />
          <stop offset="1" stopColor="var(--wr-b)" />
        </linearGradient>
      </defs>
      {LEAVES.map((leaf) => (
        <ellipse
          key={leaf.id}
          cx={leaf.x}
          cy={leaf.y}
          rx="4"
          ry="9"
          fill="var(--wr-a)"
          opacity="0.7"
          transform={`rotate(${leaf.rotate} ${leaf.x} ${leaf.y})`}
        />
      ))}
      <circle cx="60" cy="60" r="38" fill={`url(#${gradient})`} />
      <circle
        cx="60"
        cy="60"
        r="31"
        fill="none"
        stroke="var(--color-fg-strong)"
        strokeOpacity="0.35"
        strokeWidth="2"
      />
      <path
        d="M60 40 l5.9 12 13.1 1.9 -9.5 9.3 2.2 13.1 -11.7 -6.2 -11.7 6.2 2.2 -13.1 -9.5 -9.3 13.1 -1.9z"
        fill="var(--color-fg-strong)"
        fillOpacity="0.9"
      />
    </svg>
  );
}

function AwardSlide({ slide }: SlideProps<"award">) {
  const reduced = useReducedMotion();
  return (
    <Frame align="center">
      <Rise>
        <Eyebrow>{slide.eyebrow}</Eyebrow>
      </Rise>
      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.4, rotate: -25 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 160, damping: 14, delay: 0.15 }}
      >
        <Medallion big />
      </motion.div>
      <Rise delay={0.45}>
        <Headline size="xl">{slide.name}</Headline>
      </Rise>
      <Rise delay={0.6}>
        <Body>{slide.body}</Body>
        <div className="mt-2 text-lg font-bold text-[color:var(--wr-a)]">{slide.valueLabel}</div>
      </Rise>
    </Frame>
  );
}

function AwardsBoardSlide({ slide, story }: SlideProps<"awards-board">) {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center gap-3 px-4 py-6 sm:gap-4 sm:px-8 sm:py-20">
      <Rise>
        <Eyebrow>{slide.eyebrow}</Eyebrow>
      </Rise>
      <Rise delay={0.08}>
        <Headline>{slide.headline}</Headline>
      </Rise>
      <ul className="grid min-h-0 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
        {slide.winners.map((w, i) => {
          const mine = w.userId === story.userId;
          return (
            <Rise
              as="li"
              key={w.awardId}
              delay={0.2 + i * 0.07}
              // An odd last winner sits centred under the pairs, not alone in a column.
              className={
                slide.winners.length % 2 === 1 && i === slide.winners.length - 1
                  ? "sm:col-span-2 sm:mx-auto sm:w-1/2"
                  : undefined
              }
            >
              <div
                className={`flex items-center gap-3 rounded-card-lg border px-3 py-1.5 sm:py-2 ${
                  mine ? "border-[color:var(--wr-a)] bg-fill-strong" : "border-line bg-fill-soft"
                }`}
              >
                <Person userId={w.userId} story={story} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-fg-strong">{w.name}</div>
                  <div className="truncate text-xs text-fg-secondary">
                    {personName(story, w.userId)} · {w.valueLabel}
                  </div>
                </div>
              </div>
            </Rise>
          );
        })}
      </ul>
    </div>
  );
}

function VerdictSlide({ slide }: SlideProps<"verdict">) {
  return (
    <Frame align="center">
      <Rise>
        <Eyebrow>{slide.eyebrow}</Eyebrow>
      </Rise>
      <Rise delay={0.2}>
        <blockquote className="font-headline text-3xl italic leading-snug text-fg-strong text-balance sm:text-5xl">
          <span className="text-[color:var(--wr-a)]">“</span>
          {slide.text}
          <span className="text-[color:var(--wr-a)]">”</span>
        </blockquote>
      </Rise>
    </Frame>
  );
}

// The summary slide is rendered by the player (it carries the share buttons).

export function SlideView({ slide, story }: { slide: WrappedSlide; story: WrappedStory }) {
  switch (slide.kind) {
    case "chapter":
      return <ChapterSlide slide={slide} story={story} />;
    case "stat":
      return <StatSlide slide={slide} story={story} />;
    case "ranking":
      return <RankingSlide slide={slide} story={story} />;
    case "chart":
      return <ChartSlide slide={slide} story={story} />;
    case "person":
      return <PersonSlide slide={slide} story={story} />;
    case "versus":
      return <VersusSlide slide={slide} story={story} />;
    case "game":
      return <GameSlide slide={slide} story={story} />;
    case "archetype":
      return <ArchetypeSlide slide={slide} story={story} />;
    case "award":
      return <AwardSlide slide={slide} story={story} />;
    case "awards-board":
      return <AwardsBoardSlide slide={slide} story={story} />;
    case "verdict":
      return <VerdictSlide slide={slide} story={story} />;
    case "summary":
      return <SummaryCard slide={slide} story={story} />;
  }
}

/** The closing card: a poster — the same layout the share PNG draws. */
export function SummaryCard({ slide, story }: SlideProps<"summary">) {
  const me = story.players[story.userId];
  const reduced = useReducedMotion();
  const outline = useId();
  const [hero, ...rest] = slide.tiles;
  const stats = rest.slice(0, 4);
  const backdrop = posterBackdrop();
  const topArt = slide.topGames[0] ? resolveGame(slide.topGames[0])?.thumbnail : undefined;
  const emblem = archetypeEmblem(slide.archetypeId);
  const verdict = verdictOf(story);
  return (
    <motion.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.7, ease: EASE }}
      className="relative mx-auto w-full max-w-sm overflow-hidden rounded-card-3xl bg-surface-950 shadow-2xl shadow-black/60 ring-1 ring-line-strong ring-inset"
    >
      {/* Backdrop: the painted poster art, else the year's top game blurred into the wash. */}
      <div aria-hidden className="absolute inset-0">
        {backdrop ? (
          <img src={backdrop} alt="" className="h-full w-full object-cover opacity-70" />
        ) : (
          topArt && (
            <img
              src={topArt}
              alt=""
              className="h-2/3 w-full scale-125 object-cover opacity-45 blur-2xl"
            />
          )
        )}
        <div className="absolute inset-0" style={WASH} />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-surface-950/70 to-surface-950" />
        <svg
          viewBox="0 0 400 140"
          className="absolute -right-6 top-6 w-[115%] opacity-25"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={outline} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="var(--wr-a)" />
              <stop offset="1" stopColor="var(--wr-b)" />
            </linearGradient>
          </defs>
          <text
            x="400"
            y="120"
            textAnchor="end"
            fontSize="150"
            fontWeight="900"
            fill="none"
            stroke={`url(#${outline})`}
            strokeWidth="2.5"
            className="font-headline"
          >
            {story.year}
          </text>
        </svg>
      </div>

      <div className="relative z-lift flex flex-col items-center gap-3 px-5 pb-4 pt-6 text-center sm:gap-4 sm:px-7 sm:pt-8">
        <Rise>
          <div className="text-2xs font-semibold uppercase tracking-eyebrow text-fg-secondary">
            {slide.eyebrow}
          </div>
        </Rise>

        {/* The member, wearing their personality's emblem. */}
        <Rise delay={0.1} className="relative">
          <div
            className="rounded-full p-1"
            style={{
              background: "conic-gradient(from 200deg, var(--wr-a), var(--wr-b), var(--wr-a))",
            }}
          >
            <Avatar
              name={me?.name ?? slide.headline}
              image={me?.image ?? null}
              size="xl"
              className="ring-4 ring-surface-950"
            />
          </div>
          <div className="absolute -bottom-2 -right-7 h-14 w-14 drop-shadow-lg">
            {emblem ? (
              <img src={emblem} alt="" className="h-full w-full object-contain" />
            ) : (
              <Medallion fill />
            )}
          </div>
        </Rise>

        <Rise delay={0.2}>
          <div className="font-headline text-2xl leading-tight text-fg-strong text-balance sm:text-3xl">
            {slide.headline}
          </div>
          <div
            className="mt-1 bg-clip-text font-headline text-3xl italic leading-tight text-transparent sm:text-4xl"
            style={{ backgroundImage: "linear-gradient(90deg, var(--wr-a), var(--wr-b))" }}
          >
            {slide.archetypeName}
          </div>
        </Rise>

        {hero && (
          <Rise delay={0.3} className="flex items-baseline justify-center gap-2">
            <span className="text-6xl font-black leading-none tracking-tight text-fg-strong sm:text-7xl">
              {hero.value}
            </span>
            <span className="text-sm font-bold uppercase tracking-label text-[color:var(--wr-a)]">
              {hero.label}
            </span>
          </Rise>
        )}

        {stats.length > 0 && (
          <Rise delay={0.4} className="w-full">
            <dl className="grid w-full grid-cols-2 gap-y-2 border-y border-line py-2 sm:grid-cols-4 sm:gap-y-0 sm:divide-x sm:divide-line">
              {stats.map((t) => (
                <div key={t.label} className="flex flex-col items-center px-1 py-1">
                  <dt className="order-2 text-3xs uppercase tracking-label text-fg-muted">
                    {t.label}
                  </dt>
                  <dd className="order-1 text-xl font-black text-fg-strong sm:text-2xl">
                    {t.value}
                  </dd>
                </div>
              ))}
            </dl>
          </Rise>
        )}

        {slide.topGames.length > 0 && (
          <Rise delay={0.5} className="w-full">
            <div className="mb-2 text-3xs font-semibold uppercase tracking-eyebrow text-fg-muted">
              Most played
            </div>
            <ol className="grid grid-cols-3 gap-2">
              {slide.topGames.slice(0, 3).map((slug, i) => (
                <li key={slug} className="flex min-w-0 flex-col gap-1">
                  <div className="relative">
                    <GameArt slug={slug} story={story} className="aspect-video w-full" />
                    <span className="absolute -left-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[color:var(--wr-a)] text-xs font-black text-on-accent shadow-md">
                      {i + 1}
                    </span>
                  </div>
                  <span className="line-clamp-2 text-2xs font-medium leading-tight text-fg-secondary">
                    {story.games[slug]?.title ?? slug}
                  </span>
                </li>
              ))}
            </ol>
          </Rise>
        )}

        {/* The ticket stub. */}
        <div className="relative mt-1 w-full border-t border-dashed border-line-strong pt-3">
          <span className="absolute -left-8 -top-3 h-6 w-6 rounded-full bg-surface-950" />
          <span className="absolute -right-8 -top-3 h-6 w-6 rounded-full bg-surface-950" />
          {verdict ? (
            <p className="font-headline text-sm italic leading-snug text-fg-secondary text-balance">
              “{verdict}”
            </p>
          ) : (
            <div className="text-3xs font-semibold uppercase tracking-eyebrow text-fg-muted">
              Board Games · {story.year}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

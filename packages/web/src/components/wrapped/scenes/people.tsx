// Scenes about people and about you: two meeples at the round table, the
// duel track, the character card, the punch-out award tokens, and the
// sealed envelope with the member's verdict written on a letter inside.

import type { WrappedSlide, WrappedStory } from "@boardgames/core/protocol";
import { motion, useReducedMotion } from "framer-motion";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { useMediaQuery } from "../../../hooks/useMediaQuery.ts";
import { useBeats, useSfx } from "../audio/useSound.ts";
import { archetypeEmblem, awardToken, wrappedArt } from "../wrapped-art.ts";
import { LegendCard } from "./cards.tsx";
import { useSceneHold, useSceneTimeout } from "./control.ts";
import { CountUp, Fit, Headline, Person, Rise, Scene } from "./kit.tsx";
import { Meeple, Token } from "./pieces.tsx";
import { AWARD_GLYPH, EASE, firstName, INTERACTIVE, LOW_STAGE_QUERY, personName } from "./rules.ts";

type Of<K extends WrappedSlide["kind"]> = Extract<WrappedSlide, { kind: K }>;
type Props<K extends WrappedSlide["kind"]> = { slide: Of<K>; story: WrappedStory };

// ── Meeples at the table ───────────────────────────────────────────────

/** Your meeple and theirs, set down side by side at the round table. */
export function TableScene({ slide, story }: Props<"person">) {
  const reduced = useReducedMotion();
  useBeats(
    reduced
      ? [["woodKnock", 0.2]]
      : [
          ["woodKnock", 0.45, { volume: 0.7 }],
          ["woodKnock", 0.65, { volume: 0.7, rate: 1.08 }],
          ["chipClick", 1, { volume: 0.6 }],
        ],
  );
  const table = wrappedArt("round-table");
  const seat = (userId: string, color: "red" | "blue", side: -1 | 1, delay: number) => (
    <motion.div
      className="flex flex-col items-center gap-1"
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -80, x: side * 30 }}
      animate={{ opacity: 1, y: 0, x: 0 }}
      transition={{ delay, type: "spring", stiffness: 200, damping: 15 }}
    >
      <div className="relative">
        <Meeple color={color} className="h-20 w-20 sm:h-24 sm:w-24" />
        <div className="absolute -bottom-1 left-1/2 -translate-x-1/2">
          <Person userId={userId} story={story} size="md" />
        </div>
      </div>
      <span className="mt-2 max-w-28 truncate text-sm font-semibold text-fg-primary">
        {userId === story.userId ? "You" : firstName(story, userId)}
      </span>
    </motion.div>
  );
  const stage = (
    <div className="relative flex h-full items-center justify-center">
      {table ? (
        <img
          src={table}
          alt=""
          className="absolute inset-0 m-auto h-full w-full object-contain opacity-90"
        />
      ) : (
        <div
          className="absolute inset-0 m-auto aspect-square h-full rounded-full"
          style={{
            background:
              "radial-gradient(circle at 40% 35%, var(--wr-walnut-hi), var(--wr-walnut) 60%, #1a0f08 100%)",
            boxShadow: "0 20px 40px -10px rgb(0 0 0 / 0.8), inset 0 0 0 6px rgb(0 0 0 / 0.2)",
          }}
        />
      )}
      <div className="relative flex items-end gap-6 sm:gap-10">
        {seat(story.userId, "red", -1, 0.2)}
        <motion.div
          className="mb-10 rounded-full bg-[color:var(--wr-gold)] px-3 py-1 text-sm font-black text-[color:var(--wr-ink)] shadow-lg"
          initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: reduced ? 0 : 0.8, type: "spring", stiffness: 300, damping: 15 }}
        >
          {slide.valueLabel}
        </motion.div>
        {seat(slide.userId, "blue", 1, 0.4)}
      </div>
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      headline={slide.headline}
      body={slide.body}
      delay={1}
    />
  );
}

// ── Duel track ─────────────────────────────────────────────────────────

/** One side's half of the duel track: the painted half when it exists, else its wood. */
function half(track: string | undefined, side: "left" | "right"): CSSProperties {
  if (track) {
    return {
      backgroundImage: `url(${track})`,
      backgroundSize: "200% 100%",
      backgroundPosition: side,
    };
  }
  return {
    background: side === "left" ? "var(--wr-ivory)" : "var(--wr-ebony)",
    boxShadow: "inset 0 2px 4px rgb(0 0 0 / 0.5)",
  };
}

/**
 * The head-to-head track: each side holds its share of it in its own colour,
 * and the leader's pawn stands where the two meet.
 */
export function DuelScene({ slide, story }: Props<"versus">) {
  const reduced = useReducedMotion();
  useBeats(
    reduced
      ? [["woodKnock", 0.2]]
      : [
          ["woodKnock", 0.25, { volume: 0.6 }],
          ["cardSlide", 0.6, { volume: 1 }],
          ["woodKnock", 1.25, { volume: 0.8 }],
        ],
  );
  const total = slide.mine + slide.theirs || 1;
  // -1 … 1: who is ahead, and by how much (mine on the left).
  const pull = (slide.mine - slide.theirs) / total;
  // Where my share of the track ends, kept off the very ends so the pawn stays on it.
  const split = 8 + (slide.mine / total) * 84;
  const move = reduced
    ? { duration: 0 }
    : { delay: 0.6, type: "spring" as const, stiffness: 60, damping: 12 };
  const track = wrappedArt("duel-track");
  const side = (userId: string, value: number, label: string) => (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
      <Person userId={userId} story={story} size="lg" />
      <span className="max-w-full truncate text-sm font-semibold text-fg-secondary">
        {userId === story.userId ? "You" : personName(story, userId)}
      </span>
      <span className="font-headline text-5xl font-light leading-none text-fg-strong sm:text-6xl">
        <CountUp value={value} delay={0.3} />
      </span>
      <span className="text-2xs uppercase tracking-label text-fg-muted">{label}</span>
    </div>
  );
  const pawn = (name: "pawn-ivory" | "pawn-ebony", fallback: string) => {
    const art = wrappedArt(name);
    return art ? (
      <img src={art} alt="" className="wr-piece-shadow h-12 w-12 object-contain" />
    ) : (
      <div className="wr-piece-shadow h-9 w-6 rounded-t-full" style={{ background: fallback }} />
    );
  };
  const stage = (
    <div className="flex h-full flex-col justify-center gap-6">
      <div className="flex items-start gap-3">
        {side(story.userId, slide.mine, slide.mineLabel)}
        <span className="mt-6 font-headline text-2xl italic text-[color:var(--wr-gold-hi)]">
          vs
        </span>
        {side(slide.userId, slide.theirs, slide.theirsLabel)}
      </div>
      <div className="relative mx-4 h-14">
        {/* Each side's share of the track in its own colour; the pawn stands on the border. */}
        <div className="absolute inset-x-0 top-1/2 flex h-4 -translate-y-1/2 overflow-hidden rounded-full">
          <motion.div
            className="h-full shrink-0"
            style={half(track, "left")}
            initial={{ width: "50%" }}
            animate={{ width: `${split}%` }}
            transition={move}
          />
          <div className="h-full min-w-0 flex-1" style={half(track, "right")} />
        </div>
        <motion.div
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
          initial={{ left: "50%" }}
          animate={{ left: `${split}%` }}
          transition={move}
        >
          {pull >= 0
            ? pawn("pawn-ivory", "linear-gradient(var(--wr-ivory), #cfc6b5)")
            : pawn("pawn-ebony", "linear-gradient(#3a342c, var(--wr-ebony))")}
        </motion.div>
      </div>
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      stageClassName="h-64 sm:h-72"
      headline={slide.headline}
      body={slide.body}
      delay={1.2}
    />
  );
}

// ── Character card ─────────────────────────────────────────────────────

/** Your personality as a legendary card, dealt face up onto the table. */
export function CharacterScene({ slide, story }: Props<"archetype">) {
  const reduced = useReducedMotion();
  useBeats(
    reduced
      ? [
          ["cardDeal", 0.1],
          ["chime", 0.3],
        ]
      : [
          ["cardDeal", 0.8],
          ["chime", 1, { volume: 0.8 }],
        ],
    reduced ? undefined : 0.95,
  );
  const summary = story.slides.find((x) => x.kind === "summary");
  const tiles = summary?.kind === "summary" ? summary.tiles : [];
  const stage = (
    <div className="flex h-full items-center justify-center">
      <motion.div
        className="w-72 short:w-56 sm:w-80"
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: -300, rotate: -12, scale: 1.05 }}
        animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
        transition={reduced ? { duration: 0.2 } : { delay: 0.2, duration: 0.7, ease: EASE }}
      >
        <LegendCard
          id={slide.archetypeId}
          name={slide.name}
          art={archetypeEmblem(slide.archetypeId)}
          reasons={slide.reasons}
          flavor={slide.body}
          power={tiles[0]}
          toughness={tiles[1]}
          year={story.year}
          fallback={
            <div className="flex h-full w-full items-center justify-center">
              <Meeple color="purple" className="h-3/4 w-3/4" />
            </div>
          }
        />
      </motion.div>
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      stageClassName="h-[26rem] short:h-[20.5rem] sm:h-[29rem]"
      headline={slide.headline}
      delay={1}
    />
  );
}

// ── Punchboard ─────────────────────────────────────────────────────────

/**
 * An award's line split around its figure ("won at 9 % odds" → "won at",
 * "9%", "odds"), so the figure can be set large where it stands.
 */
function numberIn(label: string): { before: string; figure: string; after: string } {
  const m = /\+?\d[\d.,]*(?:\s?%)?/.exec(label);
  if (!m) return { before: label, figure: "", after: "" };
  return {
    before: label.slice(0, m.index),
    figure: m[0].replace(/\s%/, "%"),
    after: label.slice(m.index + m[0].length),
  };
}

/** One award token pops out of its cardboard sheet, leaving the hole. */
export function AwardScene({ slide }: Props<"award">) {
  const reduced = useReducedMotion();
  useBeats(
    reduced
      ? [["stamp", 0.2]]
      : [
          ["stamp", 0.68],
          ["chime", 1.3, { volume: 0.7 }],
        ],
    reduced ? undefined : 1.25,
  );
  const label = numberIn(slide.valueLabel);
  const stage = (
    <div className="flex h-full items-center justify-center">
      <div className="wr-award-case relative flex w-64 flex-col items-center rounded-card-xl px-5 pt-7 pb-5 sm:w-72">
        {/* The die-cut socket the token was pressed out of, and the token
            lifting straight up out of it over its own soft shadow. */}
        <div className="relative h-32 w-32 sm:h-36 sm:w-36">
          <div className="wr-award-socket absolute inset-0 rounded-full" />
          <motion.div
            className="wr-award-contact absolute inset-x-3 -bottom-3 h-5 rounded-full"
            initial={reduced ? { opacity: 0.55 } : { opacity: 0, scaleX: 0.7 }}
            animate={{ opacity: 0.55, scaleX: 1 }}
            transition={{ delay: reduced ? 0 : 0.7, duration: 0.6, ease: EASE }}
          />
          <motion.div
            className="absolute inset-0"
            initial={reduced ? { opacity: 0 } : { y: 0, scale: 1 }}
            animate={
              reduced ? { opacity: 1 } : { y: [0, 3, -16, -12], scale: [1, 0.97, 1.08, 1.05] }
            }
            transition={{ delay: 0.5, duration: 0.9, times: [0, 0.2, 0.65, 1], ease: EASE }}
          >
            <Token
              art={awardToken(slide.awardId)}
              glyph={<span className="text-5xl">{AWARD_GLYPH[slide.awardId] ?? "★"}</span>}
              className="h-full w-full"
            />
          </motion.div>
        </div>
        {/* The engraved line: the award's figure in gold within its words. */}
        <motion.div
          className="mt-7 flex w-full flex-col items-center gap-3"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: reduced ? 0 : 1.3, duration: 0.4, ease: EASE }}
        >
          <div className="wr-gilt-hairline h-px w-16" />
          <p className="text-balance text-center text-2xs font-semibold uppercase leading-relaxed tracking-label text-[color:var(--wr-stock)]/75">
            {label.before}
            {label.figure && (
              <span className="mx-1 inline-block align-[-0.2em] font-headline text-4xl font-light normal-case tracking-normal text-[color:var(--wr-gold-hi)]">
                {label.figure}
              </span>
            )}
            {label.after}
          </p>
        </motion.div>
      </div>
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      stageClassName="h-72 xs2:h-80"
      headline={slide.name}
      body={slide.body ?? slide.headline}
      delay={1.4}
    />
  );
}

/** Every award on one sheet, each winner's face on their token; yours pop out. */
export function AwardsBoardScene({ slide, story }: Props<"awards-board">) {
  const reduced = useReducedMotion();
  useBeats(
    reduced
      ? [["stamp", 0.2]]
      : [
          ...slide.winners.map((_, i) => ["stamp", 0.45 + i * 0.1, { volume: 0.45 }] as const),
          ["chime", 0.55 + slide.winners.length * 0.1, { volume: 0.6 }],
        ],
  );
  const winners = slide.winners;
  // Older stories put up to ten on a page: their rows are slimmer.
  const tight = winners.length > 7;
  return (
    <div className="mx-auto flex h-full w-full max-w-xl flex-col justify-center gap-4 px-5 py-16 short:gap-3 short:py-12">
      <Rise>
        <div className="text-xs font-semibold uppercase tracking-eyebrow text-[color:var(--wr-gold-hi)]">
          {slide.eyebrow}
        </div>
      </Rise>
      <Rise delay={0.1}>
        <Headline>{slide.headline}</Headline>
      </Rise>
      <ol className={`flex flex-col ${tight ? "gap-1" : "gap-2 short:gap-1.5"}`}>
        {winners.map((w, i) => {
          const mine = w.userId === story.userId;
          return (
            <motion.li
              key={`${w.awardId}-${w.userId}`}
              className={`flex items-center gap-3 rounded-card-md px-3 ${tight ? "py-1" : "py-2 short:py-1.5"} ${
                mine
                  ? "bg-[color:var(--wr-gold)]/15 ring-1 ring-[color:var(--wr-gold)]/60 ring-inset"
                  : "bg-[color:var(--wr-felt-deep)]/55"
              }`}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: reduced ? 0 : 0.25 + i * 0.1, ease: EASE }}
            >
              <Token
                art={awardToken(w.awardId)}
                glyph={<span className="text-xl">{AWARD_GLYPH[w.awardId] ?? "★"}</span>}
                className={
                  tight
                    ? "h-10 w-10 shrink-0"
                    : "h-12 w-12 shrink-0 short:h-9 short:w-9 sm:h-14 sm:w-14"
                }
              />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-sm font-bold leading-tight text-fg-strong short:text-xs sm:text-base">
                  {w.name}
                </span>
                <span className="line-clamp-2 text-xs leading-tight text-fg-secondary short:line-clamp-3 short:text-2xs">
                  {w.valueLabel}
                </span>
              </div>
              <div className="flex w-16 shrink-0 flex-col items-center gap-1">
                <Person userId={w.userId} story={story} size="sm" className="short:h-6 short:w-6" />
                <span
                  className={`max-w-full truncate text-2xs leading-none short:text-3xs ${mine ? "font-bold text-[color:var(--wr-gold-hi)]" : "text-fg-primary"}`}
                >
                  {mine ? "You" : firstName(story, w.userId)}
                </span>
              </div>
            </motion.li>
          );
        })}
      </ol>
      {slide.body && (
        <Rise delay={0.4 + winners.length * 0.1}>
          <p className="text-base text-fg-secondary">{slide.body}</p>
        </Rise>
      )}
    </div>
  );
}

// ── The verdict letter ─────────────────────────────────────────────────

const ENVELOPE_OPENS_AFTER_MS = 12000;

/** The letter's geometry: a sheet folded in three equal panels. */
const LETTER = { w: 296, panel: 134, envelope: 312, pocket: 192, stage: 476, lift: 130 } as const;
const SHEET_H = LETTER.panel * 3;
/** The sealed envelope and its hint, in px down the stage (it sits raised by `lift`). */
const CLOSED_ENVELOPE_FRAME = {
  top: LETTER.stage - LETTER.lift - LETTER.pocket - 16,
  bottom: LETTER.stage - LETTER.lift + 18 + 40,
} as const;

/** When each beat of the opening lands, in seconds after the tap. */
const BEATS = { flap: 0.45, risen: 1.05, fold1: 1.15, fold2: 1.5, unfolded: 1.95 } as const;

/** The verdict's size steps down with its length so the longest line still fits the sheet. */
function verdictSize(text: string): string {
  if (text.length <= 90) return "text-2xl";
  if (text.length <= 150) return "text-xl";
  return "text-lg";
}

/** What's written on the sheet; drawn once per panel, each showing its own third. */
function LetterFace({
  me,
  year,
  text,
  shown,
  reduced,
}: {
  me: string;
  year: number;
  text: string;
  shown: boolean;
  reduced: boolean;
}) {
  const line = (i: number) => ({
    initial: false as const,
    animate: { opacity: shown ? 1 : 0, y: shown ? 0 : 6 },
    transition: { duration: reduced ? 0 : 0.5, delay: reduced || !shown ? 0 : (i - 1) * 0.25 },
  });
  return (
    <div className="relative flex flex-col px-7 pt-6 pb-7" style={{ height: SHEET_H }}>
      <div className="wr-letter-border pointer-events-none absolute inset-2.5" />
      {/* The letterhead shows on the folded letter already. */}
      <div className="flex flex-col items-center gap-1.5">
        <div className="flex w-full items-center gap-2 text-[color:var(--wr-gold)]">
          <span className="wr-gilt-rule h-px flex-1" />
          <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden="true">
            <path
              d="M6 0 L7.4 4.6 L12 6 L7.4 7.4 L6 12 L4.6 7.4 L0 6 L4.6 4.6 Z"
              fill="currentColor"
            />
          </svg>
          <span className="wr-gilt-rule h-px flex-1" />
        </div>
        <span className="text-4xs font-bold uppercase tracking-eyebrow text-[color:var(--wr-gold-lo)]">
          Board Games Wrapped · {year}
        </span>
      </div>
      <div className="mt-4 flex flex-1 flex-col justify-center">
        <motion.p
          {...line(1)}
          className="font-headline text-lg italic text-[color:var(--wr-ink-soft)]"
        >
          Dear {me},
        </motion.p>
        <motion.p
          {...line(2)}
          className={`relative mt-2 font-headline leading-snug text-pretty text-[color:var(--wr-ink)] ${verdictSize(text)}`}
        >
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -left-4 font-headline text-3xl leading-none text-[color:var(--wr-gold)]"
          >
            “
          </span>
          {text}
        </motion.p>
        <div className="mt-5 flex flex-col items-end">
          <svg
            viewBox="0 0 120 14"
            className="h-3.5 w-28 text-[color:var(--wr-gold)]"
            aria-hidden="true"
          >
            <motion.path
              d="M2 9 C 22 2, 34 13, 56 7 S 92 3, 104 8 S 116 9, 118 5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              initial={false}
              animate={{ pathLength: shown ? 1 : 0, opacity: shown ? 1 : 0 }}
              transition={{ duration: reduced ? 0 : 0.7, delay: reduced || !shown ? 0 : 0.95 }}
            />
          </svg>
          <motion.span
            {...line(3)}
            className="mt-1 font-headline text-base italic text-[color:var(--wr-ink-soft)]"
          >
            — Your game table
          </motion.span>
        </div>
      </div>
    </div>
  );
}

/** One third of the sheet: a window onto the face at its own height, with the paper's back behind it. */
function Panel({ index, face }: { index: number; face: ReactNode }) {
  return (
    <>
      <div
        className="wr-letter-paper absolute inset-0 overflow-hidden"
        style={{
          backfaceVisibility: "hidden",
          transform: index === 0 ? "translateZ(1px)" : undefined,
        }}
        aria-hidden={index > 0 || undefined}
      >
        <div className="absolute inset-x-0" style={{ top: -index * LETTER.panel }}>
          {face}
        </div>
        {index > 0 && <div className="wr-letter-crease absolute inset-x-0 top-0 h-3" />}
      </div>
      <div
        className="wr-letter-paper wr-letter-back absolute inset-0"
        style={{ backfaceVisibility: "hidden", transform: "rotateX(180deg)" }}
      />
    </>
  );
}

/**
 * "Final scoring": a sealed envelope with a letter folded in three in its
 * pocket. A tap (on it or its hint) breaks the seal, the flap folds back, the
 * letter rises out and unfolds in front of the envelope, and the member's
 * verdict is written on it. Left alone it opens by itself after 12 s. The
 * slide only exists when a verdict was written (core `withVerdict`).
 */
export function EnvelopeScene({ slide, story }: Props<"verdict">) {
  const reduced = !!useReducedMotion();
  const seal = wrappedArt("wax-seal");
  const me = firstName(story, story.userId);
  const [opened, setOpened] = useState(reduced);
  // A short phone frames just the sealed envelope, then pulls back as it opens.
  const tight = useMediaQuery(LOW_STAGE_QUERY);
  // The letter comes in front of the pocket once it has cleared it; its words once it's open.
  const [inFront, setInFront] = useState(reduced);
  const [unfolded, setUnfolded] = useState(reduced);
  useSceneHold(!unfolded);
  useSceneTimeout(!opened, ENVELOPE_OPENS_AFTER_MS, () => setOpened(true));
  const sfx = useSfx();
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs the opening once
  useEffect(() => {
    if (!opened || reduced) return;
    sfx("stamp", { volume: 0.6, rate: 0.85 });
    sfx("paper", { at: BEATS.flap + 0.1 });
    sfx("cardSlide", { at: BEATS.fold1, volume: 0.35, rate: 1.15 });
    sfx("paper", { at: BEATS.fold2, volume: 0.7, rate: 1.1 });
    sfx("chime", { at: BEATS.unfolded + 0.5, volume: 0.55 });
    const a = window.setTimeout(() => setInFront(true), BEATS.risen * 1000);
    const b = window.setTimeout(() => setUnfolded(true), BEATS.unfolded * 1000);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [opened]);

  const time = (at: number) => (reduced ? 0 : at);
  const face = (
    <LetterFace me={me} year={story.year} text={slide.text} shown={unfolded} reduced={reduced} />
  );
  // Closed, the folded letter sits low in the pocket; open, the sheet's top meets the stage's top.
  const closedTop = LETTER.stage - 20 - LETTER.panel;
  const open = () => setOpened(true);
  const sink = {
    initial: false as const,
    // Sealed, the envelope sits in the middle of the stage; opening, it settles to make room.
    animate: { opacity: unfolded ? 0.8 : 1, y: !opened ? -LETTER.lift : inFront ? 18 : 0 },
    transition: { duration: time(inFront ? 0.7 : BEATS.flap), ease: EASE },
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-xl flex-col items-center justify-center px-4 py-14 short:py-12">
      <Rise className="w-full shrink-0 pb-4">
        <div
          style={{ maxWidth: LETTER.envelope }}
          className="mx-auto text-xs font-semibold uppercase tracking-eyebrow text-[color:var(--wr-gold-hi)]"
        >
          {slide.eyebrow}
        </div>
      </Rise>
      <Fit
        width={LETTER.envelope + 8}
        focus={tight && !opened ? CLOSED_ENVELOPE_FRAME : undefined}
        className="min-h-0 w-full flex-1"
        innerClassName="flex flex-col items-center"
      >
        <div className="relative shrink-0">
          {/* biome-ignore lint/correctness/noRestrictedElements: the sealed envelope is the piece you tap to open */}
          <button
            type="button"
            {...(opened ? {} : INTERACTIVE)}
            tabIndex={opened ? -1 : 0}
            onClick={open}
            aria-label={opened ? `A letter: ${slide.text}` : "Break the seal"}
            className={`relative shrink-0 rounded-card-md text-left focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-[color:var(--wr-gold)] ${opened ? "" : "wr-press cursor-pointer"}`}
            style={{ width: LETTER.envelope, height: LETTER.stage, perspective: 1100 }}
          >
            {/* The envelope, sinking and dimming a little once the letter is out. Its parts are
            siblings of the letter (not one group), so the pocket can hide it while it's inside. */}
            <motion.div
              className="wr-envelope-back absolute inset-x-0 bottom-0 rounded-ui-md"
              style={{ height: LETTER.pocket, zIndex: 1 }}
              {...sink}
            />
            <motion.div
              className="wr-envelope-pocket absolute inset-x-0 bottom-0 rounded-ui-md"
              style={{ height: LETTER.pocket, zIndex: 3 }}
              {...sink}
            />
            {/* The flap with its wax seal; it folds back behind the letter once broken. */}
            <motion.div
              className="absolute inset-x-0 bottom-0"
              style={{ height: LETTER.pocket, perspective: 900, zIndex: opened ? 1 : 4 }}
              {...sink}
            >
              <motion.div
                className="absolute inset-x-0 h-32 origin-top"
                style={{ bottom: LETTER.pocket - 128, transformStyle: "preserve-3d" }}
                initial={false}
                animate={{ rotateX: opened ? 180 : 0 }}
                transition={{ duration: time(BEATS.flap), ease: EASE }}
              >
                <div className="wr-envelope-flap absolute inset-0" />
                <motion.div
                  className="absolute -bottom-5 left-1/2 h-12 w-12 -translate-x-1/2"
                  initial={false}
                  animate={{ opacity: opened ? 0 : 1, scale: opened ? 1.3 : 1 }}
                  transition={{ duration: time(0.2) }}
                >
                  {seal ? (
                    <img
                      src={seal}
                      alt=""
                      className="h-full w-full object-contain"
                      draggable={false}
                    />
                  ) : (
                    <div className="wr-wax h-full w-full rounded-full shadow-lg" />
                  )}
                </motion.div>
              </motion.div>
            </motion.div>

            {/* The letter: folded in three, it rises out of the pocket and opens in front of it. */}
            <motion.div
              className="absolute left-1/2"
              style={{
                width: LETTER.w,
                height: LETTER.panel,
                marginLeft: -LETTER.w / 2,
                top: 0,
                zIndex: inFront ? 5 : 2,
                transformStyle: "preserve-3d",
              }}
              initial={false}
              animate={{
                y: opened
                  ? [closedTop - LETTER.lift, closedTop, closedTop - 200, 0]
                  : closedTop - LETTER.lift,
              }}
              transition={{
                duration: time(BEATS.unfolded - 0.2),
                times: [0, 0.26, 0.59, 1],
                ease: [EASE, EASE, EASE],
              }}
            >
              <div
                className="wr-letter-shadow absolute inset-x-0 top-0"
                style={{ height: unfolded || inFront ? SHEET_H : LETTER.panel }}
              />
              <Panel index={0} face={face} />
              {/* The middle third hinges on the top one's lower edge… */}
              <motion.div
                className="absolute inset-x-0 origin-top"
                style={{ top: LETTER.panel, height: LETTER.panel, transformStyle: "preserve-3d" }}
                initial={false}
                animate={{ rotateX: inFront ? 0 : -180 }}
                transition={{
                  duration: time(0.45),
                  delay: time(BEATS.fold1 - BEATS.risen),
                  ease: EASE,
                }}
              >
                <Panel index={1} face={face} />
                {/* …and the last third on the middle one's. */}
                <motion.div
                  className="absolute inset-x-0 origin-top"
                  style={{ top: LETTER.panel, height: LETTER.panel, transformStyle: "preserve-3d" }}
                  initial={false}
                  animate={{ rotateX: inFront ? 0 : 180 }}
                  transition={{
                    duration: time(0.45),
                    delay: time(BEATS.fold2 - BEATS.risen),
                    ease: EASE,
                  }}
                >
                  <Panel index={2} face={face} />
                </motion.div>
              </motion.div>
              {/* The broken half of the seal, left on the letter's corner. */}
              {seal && (
                <motion.img
                  src={seal}
                  alt=""
                  draggable={false}
                  className="wr-seal-half pointer-events-none absolute h-14 w-14"
                  style={{ left: -14, top: SHEET_H - 40 }}
                  initial={false}
                  animate={{ opacity: unfolded ? 1 : 0, scale: unfolded ? 1 : 1.25, rotate: -14 }}
                  transition={{ duration: time(0.35), delay: time(1.1) }}
                />
              )}
            </motion.div>
          </button>
          {/* The hint sits just under the sealed envelope. */}
          {!opened && (
            <motion.button
              type="button"
              {...INTERACTIVE}
              tabIndex={-1}
              onClick={open}
              className="absolute inset-x-0 mx-auto block w-fit cursor-pointer px-4 pt-1 pb-2 text-center text-sm font-semibold text-[color:var(--wr-gold-hi)]"
              style={{ top: LETTER.stage - LETTER.lift + 18 }}
              animate={reduced ? {} : { y: [0, -5, 0] }}
              transition={{ delay: 1, duration: 1.6, repeat: Number.POSITIVE_INFINITY }}
            >
              Tap to break the seal
            </motion.button>
          )}
        </div>
      </Fit>
    </div>
  );
}

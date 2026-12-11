// Scenes for one number: the meeple on the score track, the dice, the streak
// chain, the sand timer, the percent bag, and the printed plate every other
// number lands on.

import type { WrappedSlide, WrappedStory } from "@boardgames/core/protocol";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "../../../hooks/useMediaQuery.ts";
import { resolveGame } from "../../../lib/games-by-slug.ts";
import { Button } from "../../ui/Button.tsx";
import { useBeats, useSfx } from "../audio/useSound.ts";
import { wrappedArt } from "../wrapped-art.ts";
import { useSceneHold, useSceneTimeout } from "./control.ts";
import { CountUp, GameArt, Scene } from "./kit.tsx";
import { Cube, Die, Meeple, Plate } from "./pieces.tsx";
import {
  EASE,
  formatValue,
  GUESS_QUESTIONS,
  INTERACTIVE,
  NARROW_TRACK_QUERY,
  type PieceColor,
  trackMax,
} from "./rules.ts";

type Stat = Extract<WrappedSlide, { kind: "stat" }>;
type Props = { slide: Stat; story: WrappedStory };

// ── Score track ────────────────────────────────────────────────────────

/** Spaces after the start: every other one labelled, or only the labelled ones on a narrow phone. */
const SPACES = 10;
const NARROW_SPACES = 5;
/** The longest the meeple's walk may take (s): a long track hops faster. */
const WALK_MAX = 2.6;

/**
 * The meeple advances along the score track, hopping space by space to the
 * value. With `guess`, the member first places their own meeple where they
 * think they landed; the real one then walks out and the slide says how
 * close they were.
 */
export function ScoreTrackScene({ slide, guess = false }: Props & { guess?: boolean }) {
  const reduced = useReducedMotion();
  // With a guess the track runs well past the answer, so its end gives nothing away.
  const whole = (slide.decimals ?? 0) === 0 && Number.isInteger(slide.value);
  const max = trackMax(guess ? slide.value * 1.7 : slide.value, slide.unit, whole);
  const pct = Math.min(100, (slide.value / max) * 100);
  const [guessed, setGuessed] = useState<number | null>(guess ? null : -1);
  const [draft, setDraft] = useState(Math.round(max / 2));
  const asking = guessed === null;
  useSceneHold(asking);

  // A guess left untouched for 12 s locks in where it is.
  useSceneTimeout(asking, 12000, () => setGuessed(draft), draft);

  const spaces = useMediaQuery(NARROW_TRACK_QUERY) ? NARROW_SPACES : SPACES;
  const hops = Math.max(1, Math.round((pct / 100) * spaces));
  // Each hop: up to the midpoint between two spaces, down on the next one.
  const at = (i: number) => (i / hops) * pct;
  const xs = ["0%"];
  const ys = [0];
  for (let i = 1; i <= hops; i++) {
    xs.push(`${(at(i - 1) + at(i)) / 2}%`, `${at(i)}%`);
    ys.push(-26, 0);
  }
  const hopDur = Math.min(0.2, WALK_MAX / (hops * 2));
  const walk = reduced ? { left: `${pct}%` } : { left: xs, y: ys };
  // A knock on every space the meeple lands on, once the track is revealed.
  const sfx = useSfx();
  // biome-ignore lint/correctness/useExhaustiveDependencies: sounds the reveal once
  useEffect(() => {
    if (asking) return;
    if (reduced) {
      sfx("woodKnock", { at: 0.3, volume: 0.7 });
      return;
    }
    for (let i = 1; i <= hops; i++) {
      sfx("woodKnock", { at: 0.25 + i * hopDur * 2, volume: 0.45 + (i / hops) * 0.4 });
    }
  }, [asking]);

  const stage = (
    <div className="flex h-full flex-col justify-end gap-9">
      <div className="flex justify-center">
        {!asking && (
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.4, ease: EASE }}
          >
            <Plate unit={slide.unit} size="xl">
              <CountUp
                value={slide.value}
                decimals={slide.decimals}
                duration={reduced ? 0 : hops * hopDur * 2 + 0.2}
              />
            </Plate>
          </motion.div>
        )}
        {asking && (
          <div className="flex flex-col items-center gap-2 text-center" {...INTERACTIVE}>
            <div className="font-headline text-2xl text-fg-strong">Your guess?</div>
            <Plate unit={slide.unit} size="lg">
              {formatValue(draft)}
            </Plate>
          </div>
        )}
      </div>
      <div className="relative mx-2 h-16">
        <Track max={max} spaces={spaces} />
        {asking ? (
          // biome-ignore lint/correctness/noRestrictedElements: an invisible range slider drives the meeple
          <input
            {...INTERACTIVE}
            type="range"
            min={0}
            max={max}
            step={whole || max >= 100 ? 1 : max / 100}
            value={draft}
            onChange={(e) => setDraft(Number(e.target.value))}
            aria-label="Your guess"
            className="absolute inset-x-0 bottom-3 h-10 w-full cursor-grab opacity-0"
          />
        ) : null}
        {asking && (
          <div
            className="pointer-events-none absolute bottom-6 -translate-x-1/2"
            style={{ left: `${(draft / max) * 100}%` }}
          >
            <Meeple color="natural" className="h-12 w-12 opacity-80" />
          </div>
        )}
        {!asking && guessed !== null && guessed >= 0 && (
          <div
            className="pointer-events-none absolute bottom-6 -translate-x-1/2 opacity-50"
            style={{ left: `${(guessed / max) * 100}%` }}
          >
            <Meeple color="natural" className="h-10 w-10" />
          </div>
        )}
        {!asking && (
          <motion.div
            className="absolute bottom-6 -translate-x-1/2"
            initial={{ left: "0%", y: 0 }}
            animate={walk}
            transition={
              reduced
                ? { duration: 0 }
                : { duration: hops * hopDur * 2, ease: "easeInOut", delay: 0.25 }
            }
          >
            <Meeple color="red" className="h-14 w-14" />
          </motion.div>
        )}
      </div>
    </div>
  );

  const after =
    !asking && guessed !== null && guessed >= 0 ? (
      <div className="text-sm font-semibold text-[color:var(--wr-gold-hi)]">
        {guessNote(guessed, slide.value)}
      </div>
    ) : asking ? (
      <Button variant="primary" shape="pill" onClick={() => setGuessed(draft)} {...INTERACTIVE}>
        Lock it in
      </Button>
    ) : null;

  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      headline={
        asking ? (GUESS_QUESTIONS[slide.id] ?? "Where do you think you landed?") : slide.headline
      }
      body={asking ? "Slide your meeple to your answer." : slide.body}
      size={asking ? "md" : "lg"}
      rank={asking ? undefined : slide.rank}
      after={after}
      stageClassName="h-56 short:h-52 xs2:h-64 sm:h-80"
      delay={asking ? 0.2 : 0.25 + hops * hopDur * 2}
    />
  );
}

function guessNote(guess: number, actual: number): string {
  const off = Math.abs(guess - actual);
  const close = off <= Math.max(1, actual * 0.05);
  const said = formatValue(Math.round(guess));
  if (close) return `You guessed ${said} — spot on.`;
  return `You guessed ${said} — it was ${formatValue(actual)}. ${guess < actual ? "You did more than you thought." : "Not quite that many!"}`;
}

/** The printed track the meeple walks: eleven spaces labelled every other one, or six all labelled. */
function Track({ max, spaces }: { max: number; spaces: number }) {
  const band = wrappedArt("track-band");
  const space = wrappedArt("track-space");
  return (
    <div
      className="absolute inset-x-0 bottom-0 h-9 rounded-full ring-1 ring-[color:var(--wr-gold)]/40"
      style={
        band
          ? { backgroundImage: `url(${band})`, backgroundSize: "auto 100%" }
          : { background: "linear-gradient(to bottom, #1b2538, #101726)" }
      }
    >
      {Array.from({ length: spaces + 1 }, (_, i) => {
        const v = (max / spaces) * i;
        const labelled = spaces === NARROW_SPACES || i % 2 === 0;
        return (
          <div
            key={v}
            className="absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
            style={{ left: `${(i / spaces) * 100}%` }}
          >
            <div
              className="flex h-6 w-6 items-center justify-center rounded-full text-3xs font-bold tabular-nums text-fg-secondary ring-1 ring-[color:var(--wr-gold)]/60"
              style={
                space
                  ? { backgroundImage: `url(${space})`, backgroundSize: "100% 100%" }
                  : { background: "#101726" }
              }
            >
              {labelled ? formatValue(v, v % 1 ? 1 : 0) : ""}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Dice ───────────────────────────────────────────────────────────────

export function DiceScene({ slide }: Props) {
  const digits = String(Math.round(slide.value)).split("");
  // "First to RSVP" earns the first-player token beside the dice.
  const firstToken =
    slide.id === "nights-first-rsvp" ? wrappedArt("first-player-token") : undefined;
  const size = digits.length >= 3 ? 76 : 92;
  const stage = (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <div
        className="flex w-full items-end justify-center gap-5"
        role="img"
        aria-label={String(slide.value)}
      >
        <ThrownDice digits={digits} seed={slide.id} size={size} />
        {firstToken && <FirstPlayerToken src={firstToken} />}
      </div>
      {slide.unit && (
        <div className="text-sm font-semibold uppercase tracking-eyebrow text-[color:var(--wr-gold-hi)]">
          {slide.unit}
        </div>
      )}
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      headline={slide.headline}
      body={slide.body}
      rank={slide.rank}
      stageClassName="h-64 short:h-52 sm:h-80"
      delay={2.6}
    />
  );
}

/** Whether this browser can draw the 3D dice (checked without loading three). */
function canDrawDice(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * The dice, thrown for real: a WebGL scene (three.js + physics, loaded only
 * here) where the browser can draw one, else the CSS cubes.
 */
function ThrownDice({ digits, seed, size }: { digits: string[]; seed: string; size: number }) {
  const reduced = useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const [webgl] = useState(() => typeof window !== "undefined" && canDrawDice());
  const key = digits.join("");
  const sfx = useSfx();
  // The CSS dice (no WebGL) and still dice get a knock each as they land.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-time sound
  useEffect(() => {
    if (webgl && !reduced) return;
    digits.forEach((_, i) => {
      sfx("diceHit", { at: reduced ? 0.2 : 0.55 + i * 0.18, volume: 0.7 });
    });
  }, []);
  useEffect(() => {
    const el = host.current;
    if (!webgl || !el) return;
    let dispose: (() => void) | undefined;
    let gone = false;
    import("./dice-3d.ts")
      .then((m) =>
        m.mountDice(el, {
          digits: key.split(""),
          seed,
          still: Boolean(reduced),
          delay: 0.2,
          // Every real knock of the throw, thinned so a clatter stays a clatter.
          onImpacts: (hits) => {
            let last = -1;
            let kept = 0;
            for (const h of [...hits].sort((a, b) => a.at - b.at)) {
              if (h.at - last < 0.04 || kept >= 12) continue;
              last = h.at;
              kept += 1;
              sfx("diceHit", {
                at: h.at,
                volume: Math.min(1, Math.max(0.12, h.speed / 9)),
                rate: 0.95 + Math.min(0.15, h.speed / 60),
              });
            }
          },
        }),
      )
      .then((d) => {
        if (gone) d();
        else dispose = d;
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      dispose?.();
    };
  }, [webgl, key, seed, reduced, sfx]);
  if (!webgl) {
    return (
      <div className="flex items-end gap-5">
        {digits.map((d, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a digit's place is its identity
          <Die key={i} digit={d} delay={0.15 + i * 0.18} size={size} />
        ))}
      </div>
    );
  }
  return <div ref={host} className="h-52 w-full max-w-sm short:h-40 sm:h-60" />;
}

/** The first-player token, set down beside the dice once they settle. */
function FirstPlayerToken({ src }: { src: string }) {
  const reduced = useReducedMotion();
  return (
    <motion.img
      src={src}
      alt=""
      aria-hidden="true"
      className="h-16 w-16 object-contain drop-shadow-[0_10px_14px_rgb(0_0_0/0.6)] sm:h-20 sm:w-20"
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -50, scale: 1.2 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: 1.3, type: "spring", stiffness: 240, damping: 16 }}
    />
  );
}

// ── Streak ─────────────────────────────────────────────────────────────

const RUN_LEGEND: Record<string, { what: string; on: string; off: string }> = {
  "performance-streak": { what: "Your games, in order", on: "win", off: "loss" },
  "nights-streak": { what: "Game nights, in order", on: "there", off: "missed" },
};
const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const DAY_MS = 86_400_000;
const dayNo = (key: string) => Math.round(Date.parse(`${key}T00:00:00Z`) / DAY_MS);

/**
 * The run lit on a strip of the weeks around it: the window reaches about
 * the run's own length before and after (at least two weeks, never outside
 * the year), so the run fills a good part of it, with each month marked
 * where it starts.
 */
function RunStrip({
  stretch,
  delay,
}: {
  stretch: { from: string; to: string; span: string };
  delay: number;
}) {
  const reduced = useReducedMotion();
  const year = Number(stretch.from.slice(0, 4));
  const from = dayNo(stretch.from);
  const to = dayNo(stretch.to) + 1;
  const pad = Math.max(14, Math.round((to - from) * 0.6));
  const start = Math.max(Date.UTC(year, 0, 1) / DAY_MS, from - pad);
  const end = Math.min(Date.UTC(year + 1, 0, 1) / DAY_MS, to + pad);
  const pct = (d: number) => ((d - start) / (end - start)) * 100;
  // Month starts inside the window; the first (partial) month labels the left edge.
  const ticks: { at: number; label: string; edge: boolean }[] = [];
  const first = new Date(start * DAY_MS);
  ticks.push({ at: 0, label: MONTH_SHORT[first.getUTCMonth()], edge: true });
  for (let m = first.getUTCMonth() + 1; ; m++) {
    const d = Date.UTC(year, m, 1) / DAY_MS;
    if (d >= end) break;
    const at = pct(d);
    if (at > 12 && at < 94) ticks.push({ at, label: MONTH_SHORT[m % 12], edge: false });
    else if (at <= 12) ticks[0] = { at, label: MONTH_SHORT[m % 12], edge: false };
  }
  return (
    <div className="flex w-full flex-col gap-2">
      <motion.div
        className="text-xs font-semibold uppercase tracking-label text-[color:var(--wr-gold-hi)]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: reduced ? 0 : delay + 0.6 }}
      >
        {stretch.span}
      </motion.div>
      <div className="relative h-3 w-full rounded-full bg-fill">
        {ticks
          .filter((t) => !t.edge && t.at > 0)
          .map((t) => (
            <span
              key={t.label}
              className="absolute -inset-y-1 w-px bg-fg-muted/50"
              style={{ left: `${t.at}%` }}
            />
          ))}
        <motion.div
          className="absolute inset-y-0 rounded-full bg-[color:var(--wr-gold)] shadow-[0_0_14px_var(--wr-gold)]"
          style={{ left: `${pct(from)}%`, width: `${pct(to) - pct(from)}%`, originX: 0 }}
          initial={reduced ? { opacity: 0 } : { scaleX: 0 }}
          animate={reduced ? { opacity: 1 } : { scaleX: 1 }}
          transition={{ delay: reduced ? 0 : delay, duration: 0.8, ease: EASE }}
        />
      </div>
      <div className="relative h-4 text-3xs font-semibold uppercase tracking-label text-fg-muted">
        {ticks.map((t) => (
          <span key={t.label} className="absolute top-0" style={{ left: `${t.at}%` }}>
            {t.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The streak as a big number, then the run shown inside its season: every
 * game (or night) around it as a dot — filled for a win, hollow for a loss —
 * with the run itself lit gold. A run of days with no season (days on the
 * site, of study) is lit on a strip of the year instead.
 */
export function StreakScene({ slide }: Props) {
  const reduced = useReducedMotion();
  const n = Math.max(1, Math.round(slide.value));
  const run = slide.run;
  const marks = run?.marks ?? [];
  const from = run ? run.from : 0;
  const lit = run ? run.length : 0;
  const legend = run ? RUN_LEGEND[slide.id] : undefined;
  const small = marks.length > 24;
  const per = Math.min(0.08, 1.2 / Math.max(1, marks.length));
  const glowAt = 0.4 + marks.length * per;
  useBeats(
    reduced
      ? [["chipStack", 0.3]]
      : [
          ...(slide.stretch && !run ? ([["cardSlide", 0.5, { volume: 1.6 }]] as const) : []),
          ...marks
            .filter((_, i) => i % Math.max(1, Math.ceil(marks.length / 12)) === 0)
            .map((_, k) => {
              const i = k * Math.max(1, Math.ceil(marks.length / 12));
              return ["chipClick", 0.4 + i * per, { volume: 0.45 }] as const;
            }),
          ["chipStack", run ? glowAt : 1.3],
        ],
  );
  const stage = (
    <div className="flex h-full flex-col justify-end gap-8">
      <motion.div
        className="flex items-baseline gap-4"
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: EASE }}
      >
        <span className="wr-figure text-9xl">
          <CountUp value={n} delay={0.2} />
        </span>
        {slide.unit && (
          <span className="max-w-32 font-headline text-2xl leading-tight text-[color:var(--wr-gold-hi)] sm:text-3xl">
            {slide.unit}
          </span>
        )}
      </motion.div>
      <div className="flex flex-col gap-3">
        {run?.span && (
          <motion.div
            className="text-xs font-semibold uppercase tracking-label text-[color:var(--wr-gold-hi)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: reduced ? 0 : glowAt }}
          >
            {run.span}
          </motion.div>
        )}
        {!run && slide.stretch && <RunStrip stretch={slide.stretch} delay={0.5} />}
        <div className={`flex flex-wrap ${small ? "gap-1.5" : "gap-2"}`}>
          {marks.map((m, i) => {
            const inRun = i >= from && i < from + lit;
            return (
              <motion.span
                // biome-ignore lint/suspicious/noArrayIndexKey: a dot's place in the season is its identity
                key={i}
                className={`rounded-full ${small ? "h-3.5 w-3.5" : "h-5 w-5 sm:h-6 sm:w-6"} ${
                  inRun
                    ? "bg-[color:var(--wr-gold)]"
                    : m === "on"
                      ? "bg-fg-primary/75"
                      : m === "tie"
                        ? "bg-fg-primary/30"
                        : "border-2 border-fg-primary/30"
                }`}
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  boxShadow: inRun && !reduced ? "0 0 16px var(--wr-gold)" : "0 0 0 transparent",
                }}
                transition={{
                  delay: reduced ? 0 : 0.4 + i * per,
                  duration: 0.3,
                  boxShadow: { delay: reduced ? 0 : glowAt, duration: 0.5 },
                }}
              />
            );
          })}
        </div>
        {legend && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
            <span>{legend.what}</span>
            <span>● {legend.on}</span>
            <span>○ {legend.off}</span>
          </div>
        )}
      </div>
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      stageClassName="h-64 xs2:h-72 sm:h-80"
      headline={slide.headline}
      body={slide.body}
      rank={slide.rank}
      delay={glowAt + 0.3}
    />
  );
}

// ── Sand timer ─────────────────────────────────────────────────────────

function Hourglass({ drained }: { drained: boolean }) {
  const reduced = useReducedMotion();
  const full = wrappedArt("hourglass-full");
  const empty = wrappedArt("hourglass-empty");
  if (full && empty) {
    return (
      <div className="relative h-full w-full">
        <img src={full} alt="" className="absolute inset-0 h-full w-full object-contain" />
        <motion.img
          src={empty}
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          initial={{ opacity: 0 }}
          animate={{ opacity: drained ? 1 : 0 }}
          transition={{ duration: reduced ? 0 : 1.6, ease: "linear" }}
        />
      </div>
    );
  }
  return (
    <svg viewBox="0 0 60 110" className="h-full w-full" aria-hidden="true">
      <rect x="4" y="2" width="52" height="8" rx="3" fill="var(--wr-walnut-hi)" />
      <rect x="4" y="100" width="52" height="8" rx="3" fill="var(--wr-walnut-hi)" />
      <rect x="6" y="10" width="3" height="90" fill="var(--wr-walnut)" />
      <rect x="51" y="10" width="3" height="90" fill="var(--wr-walnut)" />
      <path
        d="M13 11h34c0 18-13 30-15 44 2 14 15 26 15 44H13c0-18 13-30 15-44-2-14-15-26-15-44z"
        fill="rgb(220 235 255 / 0.12)"
        stroke="rgb(220 235 255 / 0.4)"
      />
      <motion.path
        fill="var(--wr-gold)"
        initial={{ d: "M15 13h30c-1 14-10 25-15 38-5-13-14-24-15-38z" }}
        animate={{
          d: drained
            ? "M30 51c0 0 0 0 0 0 0 0 0 0 0 0z"
            : "M15 13h30c-1 14-10 25-15 38-5-13-14-24-15-38z",
        }}
        transition={{ duration: reduced ? 0 : 1.6, ease: "linear" }}
      />
      <motion.path
        fill="var(--wr-gold)"
        initial={{ d: "M15 97h30c0 0-30 0-30 0z" }}
        animate={{
          d: drained ? "M15 97h30c-2-14-10-20-15-22-5 2-13 8-15 22z" : "M15 97h30c0 0-30 0-30 0z",
        }}
        transition={{ duration: reduced ? 0 : 1.6, ease: "linear" }}
      />
    </svg>
  );
}

export function SandTimerScene({ slide }: Props) {
  const reduced = useReducedMotion();
  useBeats(
    reduced
      ? [["woodKnock", 0.2]]
      : [
          ["woodKnock", 0.15],
          ["diceShake", 0.7, { volume: 0.25, rate: 0.7 }],
          ["chipClick", 2.2, { volume: 0.5 }],
        ],
  );
  const [drained, setDrained] = useState(!!reduced);
  useEffect(() => {
    if (reduced) return;
    const t = window.setTimeout(() => setDrained(true), 700);
    return () => window.clearTimeout(t);
  }, [reduced]);
  const stage = (
    <div className="flex h-full items-center justify-center gap-6 sm:gap-10">
      <motion.div
        className="wr-piece-shadow h-40 w-20 sm:h-52 sm:w-24"
        initial={reduced ? { opacity: 0 } : { opacity: 0, rotate: 180 }}
        animate={{ opacity: 1, rotate: 0 }}
        transition={{ duration: 0.6, ease: EASE }}
      >
        <Hourglass drained={drained} />
      </motion.div>
      <Plate unit={slide.unit} size="lg">
        <CountUp value={slide.value} decimals={slide.decimals} delay={0.7} duration={1.6} />
      </Plate>
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      headline={slide.headline}
      body={slide.body}
      rank={slide.rank}
      delay={1.4}
    />
  );
}

// ── Percent bag ────────────────────────────────────────────────────────

/** Ten cubes poured from the bag: the share that counts lands in colour. */
export function PercentBagScene({ slide, color = "green" }: Props & { color?: PieceColor }) {
  const reduced = useReducedMotion();
  const kept = Math.round(Math.min(100, Math.max(0, slide.value)) / 10);
  const bag = wrappedArt("cloth-bag");
  useBeats(
    reduced
      ? [["chipStack", 0.3]]
      : [
          ["chipStack", 0.3, { volume: 0.7 }],
          ...Array.from(
            { length: 10 },
            (_, i) => ["cubeDrop", 0.68 + i * 0.08, { volume: i < kept ? 0.6 : 0.35 }] as const,
          ),
        ],
  );
  const stage = (
    <div className="flex h-full items-end justify-center gap-4 sm:gap-8">
      <motion.div
        className="wr-piece-shadow h-28 w-28 shrink-0 sm:h-36 sm:w-36"
        initial={reduced ? { opacity: 0 } : { opacity: 0, rotate: 0, y: -20 }}
        animate={{ opacity: 1, rotate: reduced ? 0 : [0, -28, -28, 0], y: 0 }}
        transition={{ duration: 1.6, times: [0, 0.2, 0.8, 1], ease: EASE }}
      >
        {bag ? (
          <img src={bag} alt="" className="h-full w-full object-contain" />
        ) : (
          <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
            <path
              d="M28 30c-14 12-20 32-16 48 4 14 20 18 38 18s34-4 38-18c4-16-2-36-16-48z"
              fill="var(--wr-felt)"
              stroke="var(--wr-gold)"
              strokeOpacity=".4"
            />
            <path d="M30 30c6-8 34-8 40 0-6 4-34 4-40 0z" fill="#0a0f19" />
            <path d="M33 26c4-4 30-4 34 0" stroke="var(--wr-gold)" strokeWidth="2.5" fill="none" />
          </svg>
        )}
      </motion.div>
      <div className="flex flex-col items-center gap-3">
        <div className="grid grid-cols-5 gap-1.5">
          {Array.from({ length: 10 }, (_, i) => (
            <motion.div
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed slots in a row of pieces
              key={`c${i + 1}`}
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: -90, y: -50, rotate: -90 }}
              animate={{ opacity: 1, x: 0, y: 0, rotate: 0 }}
              transition={{ delay: reduced ? 0 : 0.35 + i * 0.08, duration: 0.4, ease: EASE }}
            >
              <Cube
                color={i < kept ? color : "natural"}
                className={`h-8 w-8 sm:h-10 sm:w-10 ${i < kept ? "" : "opacity-40 grayscale"}`}
              />
            </motion.div>
          ))}
        </div>
        <Plate unit={slide.unit === "%" ? undefined : slide.unit} size="md">
          <CountUp value={slide.value} decimals={slide.decimals} delay={0.4} duration={1} />
          {slide.unit === "%" ? " %" : ""}
        </Plate>
      </div>
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      headline={slide.headline}
      body={slide.body}
      rank={slide.rank}
      delay={1.3}
    />
  );
}

// ── The printed plate (every other number) ─────────────────────────────

export function StatPlateScene({ slide, story }: Props) {
  const reduced = useReducedMotion();
  useBeats([["cardDeal", reduced ? 0.1 : 0.15]]);
  const game = slide.slug && resolveGame(slide.slug) ? slide.slug : null;
  const stage = (
    <div className="flex h-full flex-col items-start justify-end gap-6">
      {game && (
        <motion.div
          className="w-40 sm:w-48"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: -24, rotate: -4 }}
          animate={{ opacity: 1, y: 0, rotate: -2 }}
          transition={{ duration: 0.5, ease: EASE }}
        >
          <GameArt
            slug={game}
            story={story}
            className="aspect-video w-full rounded-card-md shadow-2xl shadow-black/60"
          />
        </motion.div>
      )}
      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.15, ease: EASE }}
      >
        <Plate unit={slide.unit} size="xl" className="items-start">
          <CountUp value={slide.value} decimals={slide.decimals} delay={0.3} />
        </Plate>
      </motion.div>
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      headline={slide.headline}
      body={slide.body}
      rank={slide.rank}
    />
  );
}

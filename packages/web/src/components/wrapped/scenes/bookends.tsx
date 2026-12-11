// The story's frame: the round track that opens each chapter, the box lid
// lifting on the first slide, and the box cover (front and back) it ends on.

import type { WrappedSlide, WrappedStory } from "@boardgames/core/protocol";
import { motion, useReducedMotion } from "framer-motion";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { useMediaQuery } from "../../../hooks/useMediaQuery.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { useBeats, useSfx } from "../audio/useSound.ts";
import { FocusImg } from "../FocusImg.tsx";
import {
  archetypeEmblem,
  archetypeSubject,
  chapterToken,
  posterBackdrop,
  wrappedArt,
} from "../wrapped-art.ts";
import { useSceneHold, useSceneTimeout } from "./control.ts";
import { Fit, GameArt, Headline, Rise } from "./kit.tsx";
import { OneLine } from "./one-line.tsx";
import { CardBack, FoilFace, Token } from "./pieces.tsx";
import { CHAPTER_GLYPH, EASE, INTERACTIVE, LOW_STAGE_QUERY, SHORT_SCREEN_QUERY } from "./rules.ts";

type Of<K extends WrappedSlide["kind"]> = Extract<WrappedSlide, { kind: K }>;

// ── Round track (chapter openers) ──────────────────────────────────────

/**
 * A chapter opener: the chapter's token drops onto the table under its
 * caption. No round count — the story never counts rounds anywhere else.
 */
export function RoundScene({ slide }: { slide: Of<"chapter"> }) {
  const reduced = useReducedMotion();
  useBeats([["woodKnock", reduced ? 0.15 : 0.6, { volume: 0.9 }]]);
  return (
    <div className="mx-auto flex h-full w-full max-w-xl flex-col items-center justify-center gap-10 px-6 py-16 text-center">
      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: -160, rotate: -30, scale: 1.3 }}
        animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
        transition={{ delay: 0.3, type: "spring", stiffness: 170, damping: 14 }}
      >
        <Token
          art={chapterToken(slide.chapter)}
          glyph={<span className="text-6xl">{CHAPTER_GLYPH[slide.chapter] ?? "✦"}</span>}
          className="h-40 w-40 sm:h-48 sm:w-48"
        />
      </motion.div>

      <div className="flex flex-col items-center gap-2">
        <Rise delay={0.7}>
          <div className="text-sm font-semibold uppercase tracking-eyebrow text-[color:var(--wr-gold-hi)]">
            {slide.eyebrow}
          </div>
        </Rise>
        <Rise delay={0.8}>
          <Headline size="xl">{slide.headline}</Headline>
        </Rise>
      </div>
    </div>
  );
}

// ── Box open (the first slide) ─────────────────────────────────────────

/** The box's data as real boxes print it: an icon badge per fact. */
function boxBadges(story: WrappedStory): { icon: string; value: string; label: string }[] {
  const summary = story.slides.find((x) => x.kind === "summary");
  const box = summary?.kind === "summary" ? summary.box : undefined;
  if (!box) return [];
  const out: { icon: string; value: string; label: string }[] = [];
  if (box.players) {
    const [a, b] = box.players;
    out.push({ icon: "icon-players", value: a === b ? `${a}` : `${a}–${b}`, label: "players" });
  }
  if (box.hours > 0)
    out.push({ icon: "icon-time", value: `${box.hours} h`, label: "playing time" });
  if (box.weight) out.push({ icon: "icon-weight", value: box.weight.toFixed(1), label: "weight" });
  return out;
}

// The box is a real CSS 3D box on the table: a base with four walls and a
// lid that sits over its top. Sizes in px; the plane is the table (z = 0),
// walls stand up towards the viewer (+z).
const BOX = { w: 236, wall: 84, lid: 36, overhang: 5 } as const;
/**
 * What a short phone frames of the opening scene, in px down its column (the
 * room left for the dealt cards, h-44, a gap, then the box, w + 40 tall):
 * closed, just the box; open, the dealt cards down to the open box's front.
 */
/**
 * The box as drawn: tilted, it reaches past its layout box (w + 60) and its
 * middle sits right of it, so the scene is fitted to this width and the box is
 * nudged back by `BOX_NUDGE` to look centred.
 */
const BOX_DRAWN_W = 320;
const BOX_NUDGE = -6;
const CLOSED_BOX_FRAME = { top: 156, bottom: 452 } as const;
const OPEN_BOX_FRAME = { top: 20, bottom: 420 } as const;
/** How wide the words under the box may run. */
const CAPTION_MAX_W = 296;

type Side = "front" | "back" | "left" | "right";

/**
 * One wall standing on the given edge of a `len`-wide square, `h` tall. A
 * wall's own top ends up on the table, so print on it flipped upside down.
 */
function Wall({
  side,
  len,
  h,
  className,
  children,
}: {
  side: Side;
  len: number;
  h: number;
  className: string;
  children?: ReactNode;
}) {
  const at: Record<Side, CSSProperties> = {
    front: {
      left: 0,
      top: len,
      width: len,
      height: h,
      transformOrigin: "top",
      transform: "rotateX(90deg)",
    },
    back: {
      left: 0,
      top: -h,
      width: len,
      height: h,
      transformOrigin: "bottom",
      transform: "rotateX(-90deg)",
    },
    right: {
      left: len,
      top: 0,
      width: h,
      height: len,
      transformOrigin: "left",
      transform: "rotateY(-90deg)",
    },
    left: {
      left: -h,
      top: 0,
      width: h,
      height: len,
      transformOrigin: "right",
      transform: "rotateY(90deg)",
    },
  };
  return (
    <div className={`absolute ${className}`} style={at[side]}>
      {children}
    </div>
  );
}

/** The year's pieces that come out of the box: nights, games, hours. */
function boxContents(slide: Of<"stat">, story: WrappedStory): { value: string; label: string }[] {
  const summary = story.slides.find((x) => x.kind === "summary");
  const tiles = summary?.kind === "summary" ? summary.tiles.slice(0, 2) : [];
  const own = { value: String(Math.round(slide.value)), label: slide.unit ?? "" };
  const out = [...tiles];
  if (!out.some((t) => t.label.toLowerCase() === own.label.toLowerCase())) out.push(own);
  return out.slice(0, 3);
}

// Inside the box: a kraft insert like the ones real boxes ship with — a
// card well on the left where the year's cards lay, two trays on the right,
// a thin divider wall between them, and the rulebook resting in the top tray.
// Everything lies in the floor's plane or stands on it, so it shares the
// box's perspective. Sizes in px on the BOX.w square.
const INSERT = { inset: 6, split: 128, rows: 120, h: 30, t: 5 } as const;

/** A divider: two faces `t` apart and a cap, standing `h` tall on a line. */
function Divider({
  axis,
  at,
  from,
  to,
}: {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
}) {
  const { h, t } = INSERT;
  const len = to - from;
  const face = (offset: number): CSSProperties =>
    axis === "x"
      ? {
          left: at + offset,
          top: from,
          width: h,
          height: len,
          transformOrigin: "left",
          transform: "rotateY(-90deg)",
        }
      : {
          left: from,
          top: at + offset,
          width: len,
          height: h,
          transformOrigin: "top",
          transform: "rotateX(90deg)",
        };
  const cap: CSSProperties =
    axis === "x"
      ? { left: at, top: from, width: t, height: len, transform: `translateZ(${h}px)` }
      : { left: from, top: at, width: len, height: t, transform: `translateZ(${h}px)` };
  return (
    <>
      <div className="wr-insert-wall absolute" style={face(0)} />
      <div className="wr-insert-wall absolute" style={face(t)} />
      <div className="wr-insert-cap absolute" style={cap} />
    </>
  );
}

function BoxInside({ year }: { year: number }) {
  const { inset, split, rows } = INSERT;
  const w = BOX.w;
  return (
    <>
      <div className="wr-insert absolute" style={{ inset, transform: "translateZ(1px)" }} />
      <Divider axis="x" at={split} from={inset} to={w - inset} />
      <Divider axis="y" at={rows} from={split + INSERT.t} to={w - inset} />
      {/* The empty card well the year's cards were lifted out of. */}
      <div
        className="wr-insert-well absolute"
        style={{
          left: inset + 16,
          top: inset + 30,
          width: split - inset - 32,
          height: w - inset * 2 - 60,
          transform: "translateZ(2px)",
        }}
      />
      {/* The rulebook, resting in the top tray. */}
      <div
        className="wr-rulebook absolute flex flex-col items-center justify-center gap-1"
        style={{
          left: split + 12,
          top: inset + 12,
          width: 54,
          height: rows - inset - 26,
          transform: "translateZ(3px) rotate(-2deg)",
        }}
      >
        <span className="text-4xs font-bold uppercase tracking-eyebrow text-[color:var(--wr-gold-hi)]">
          Rules
        </span>
        <span className="font-headline text-sm italic leading-none text-fg-strong">{year}</span>
      </div>
    </>
  );
}

const OPEN_AFTER_MS = 15000;
/** Where each card lands, on screen, from the box's centre (px) — fanned above it. */
const FAN = [
  { x: -100, y: -192, r: -11 },
  { x: 0, y: -216, r: 0 },
  { x: 100, y: -192, r: 11 },
];
/** The box lies on the table at this tilt (its plane's CSS transform). */
const TILT = { x: 54, z: -14 } as const;
const CARD = { w: 96, h: 128 } as const;

/**
 * A point given on screen (from the box's centre; z towards the viewer) in the
 * box plane's own coordinates: the inverse of the plane's tilt, so a card can
 * leave the box and still land exactly where the fan wants it.
 */
function planePoint(sx: number, sy: number, sz: number): [number, number, number] {
  const ax = (TILT.x * Math.PI) / 180;
  const az = (-TILT.z * Math.PI) / 180;
  // Undo rotateX(TILT.x)…
  const y1 = sy * Math.cos(ax) + sz * Math.sin(ax);
  const z1 = -sy * Math.sin(ax) + sz * Math.cos(ax);
  // …then rotateZ(TILT.z).
  const x2 = sx * Math.cos(az) - y1 * Math.sin(az);
  const y2 = sx * Math.sin(az) + y1 * Math.cos(az);
  return [BOX.w / 2 + x2, BOX.w / 2 + y2, z1];
}

/** One pose of a card in the box plane: where it is, how upright, its own lean. */
function cardPose(at: [number, number, number], upright: number, lean: number): string {
  const [x, y, z] = at;
  return `translate3d(${x}px, ${y}px, ${z}px) rotateZ(${-TILT.z * upright}deg) rotateX(${-TILT.x * upright}deg) rotateZ(${lean}deg)`;
}

/** Where the year's cards wait in the box: face up on the deck in the card well. */
const WELL = {
  x: INSERT.inset + 16 + (INSERT.split - INSERT.inset - 32) / 2,
  y: INSERT.inset + 30 + (BOX.w - INSERT.inset * 2 - 60) / 2,
} as const;

/** A piece standing up on the box floor at (x, y), facing the front. */
function Standing({ src, x, y, h }: { src: string | undefined; x: number; y: number; h: number }) {
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className="absolute object-contain"
      style={{
        left: x - h * 0.45,
        top: y - h,
        width: h * 0.9,
        height: h,
        transformOrigin: "bottom",
        transform: "translateZ(2px) rotateX(-90deg)",
      }}
    />
  );
}

/** What stays in the box once the year's cards are out: the deck, pieces in the tray. */
function BoxPieces() {
  const { split, rows, inset, t } = INSERT;
  const back = wrappedArt("card-back");
  const die = wrappedArt("die-face");
  // The back tray right of the rulebook.
  const shelf = { x0: split + t + 64, y0: inset, y1: rows };
  return (
    <>
      {/* The rest of the deck, face down in the well. */}
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="wr-deck-card absolute overflow-hidden"
          style={{
            left: WELL.x - 40,
            top: WELL.y - 56,
            width: 80,
            height: 112,
            transform: `translateZ(${3 + i * 1.6}px) rotate(${(i % 2 ? 1 : -1) * (i + 1) * 0.8}deg)`,
          }}
        >
          {back && (
            <img src={back} alt="" draggable={false} className="h-full w-full object-cover" />
          )}
        </div>
      ))}
      {/* Beside the rulebook in the back tray (the front tray hides behind the
          front wall): a die lying face up, meeples and cubes standing. */}
      {die && (
        <img
          src={die}
          alt=""
          draggable={false}
          className="absolute"
          style={{
            left: shelf.x0 + 4,
            top: shelf.y1 - 30,
            width: 22,
            height: 22,
            transform: "translateZ(3px) rotate(18deg)",
          }}
        />
      )}
      <Standing src={wrappedArt("meeple-red")} x={shelf.x0 + 14} y={shelf.y0 + 34} h={34} />
      <Standing src={wrappedArt("cube-yellow")} x={shelf.x0 + 26} y={shelf.y0 + 50} h={14} />
      <Standing src={wrappedArt("meeple-blue")} x={shelf.x0 + 14} y={shelf.y0 + 70} h={34} />
      <Standing src={wrappedArt("cube-green")} x={shelf.x0 + 28} y={shelf.y0 + 84} h={14} />
    </>
  );
}

/**
 * The closed box waits on the table — cover art and name on the lid, the
 * year's box data printed on its side — until the member taps it; the lid
 * then lifts away and the year's pieces rise out of it as cards. Left alone
 * it opens by itself after 15 s.
 */
export function BoxOpenScene({ slide, story }: { slide: Of<"stat">; story: WrappedStory }) {
  const reduced = useReducedMotion();
  const me = story.players[story.userId];
  const name = (me?.name ?? "You").split(" ")[0] ?? "You";
  const badges = boxBadges(story);
  const art = posterBackdrop();
  const contents = boxContents(slide, story);
  const [opened, setOpened] = useState(false);
  // A short phone frames just the closed box, then pulls back as it opens.
  const tight = useMediaQuery(LOW_STAGE_QUERY);
  useSceneHold(!opened);
  useSceneTimeout(!opened, OPEN_AFTER_MS, () => setOpened(true));
  // The lid comes off, then each component is set down on the table.
  const sfx = useSfx();
  // biome-ignore lint/correctness/useExhaustiveDependencies: sounds the opening once
  useEffect(() => {
    if (!opened) return;
    sfx("boxLid");
    contents.forEach((_, i) => {
      sfx("cardDeal", { at: reduced ? 0.2 : 0.95 + i * 0.16, volume: 0.7 });
    });
  }, [opened]);
  const { w, wall, lid, overhang } = BOX;
  const lidW = w + overhang * 2;
  const fan = contents.length === 1 ? [FAN[1]] : contents.length === 2 ? [FAN[0], FAN[2]] : FAN;

  return (
    <div className="mx-auto flex h-full w-full max-w-xl flex-col items-center justify-center gap-4 px-3 py-14 short:py-12">
      <Fit
        width={BOX_DRAWN_W}
        focus={tight ? (opened ? OPEN_BOX_FRAME : CLOSED_BOX_FRAME) : undefined}
        className="min-h-0 w-full flex-initial short:flex-1"
        innerClassName="flex flex-col items-center gap-4"
      >
        {/* Room above the box for the cards it deals out. */}
        <div className="h-44 w-full shrink-0" />

        {/* biome-ignore lint/correctness/noRestrictedElements: the closed box is the piece you tap to open */}
        <button
          type="button"
          {...(opened ? {} : INTERACTIVE)}
          tabIndex={opened ? -1 : 0}
          onClick={() => setOpened(true)}
          aria-label={opened ? "The open box" : "Open the box"}
          className={`relative shrink-0 rounded-card-md focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-[color:var(--wr-gold)] ${opened ? "" : "wr-press cursor-pointer"}`}
          style={{
            width: w + 60,
            height: w + 40,
            perspective: 1100,
            translate: `${BOX_NUDGE}px 0`,
          }}
        >
          <div
            className="absolute"
            style={{
              left: 30,
              top: 6,
              width: w,
              height: w,
              transformStyle: "preserve-3d",
              transform: "rotateX(54deg) rotateZ(-14deg)",
            }}
          >
            {/* Its shadow on the table, and the inside of the base. */}
            <div className="absolute -inset-5 rounded-card-md bg-black/60 blur-xl" />
            <div className="wr-box-inside absolute inset-0" />
            <BoxInside year={story.year} />
            <BoxPieces />
            {/* The year's cards: lying on the deck, they rise out over the walls once the
              lid is off, turn to face you and fan out above the box. */}
            {contents.map((c, i) => {
              const rest = cardPose([WELL.x, WELL.y, 10 + i * 1.6], 0, 0);
              const above = cardPose([WELL.x, WELL.y, wall + 70 + i * 6], 0.5, 0);
              // The middle card lands on top of the fan.
              const lift = fan[i].x === 0 ? 14 : 0;
              const land = cardPose(planePoint(fan[i].x, fan[i].y, 24 + lift), 1, fan[i].r);
              // Face down until it turns over on the way to the fan.
              const settled = (reduced ? 0 : 0.6 + i * 0.16) + (reduced ? 0 : 1.1);
              return (
                <motion.div
                  key={c.label}
                  className="absolute"
                  style={{
                    left: -CARD.w / 2,
                    top: -CARD.h / 2,
                    width: CARD.w,
                    height: CARD.h,
                    transformOrigin: "50% 50%",
                    transformStyle: "preserve-3d",
                  }}
                  initial={false}
                  animate={{ transform: opened ? [rest, above, land] : rest }}
                  transition={{
                    duration: reduced ? 0 : 1.1,
                    delay: reduced ? 0 : 0.6 + i * 0.16,
                    times: [0, 0.42, 1],
                    ease: [EASE, EASE],
                  }}
                >
                  <motion.div
                    className="relative h-full w-full"
                    style={{ transformStyle: "preserve-3d" }}
                    initial={false}
                    animate={{ rotateY: opened ? [180, 180, 0] : 180 }}
                    transition={{
                      duration: reduced ? 0 : 1.1,
                      delay: reduced ? 0 : 0.6 + i * 0.16,
                      times: [0, 0.45, 1],
                      ease: [EASE, EASE],
                    }}
                  >
                    <FoilFace
                      value={c.value}
                      label={c.label}
                      sheenAt={opened && !reduced ? settled - 0.25 : undefined}
                      className="absolute inset-0"
                      style={{ backfaceVisibility: "hidden" }}
                    />
                    <CardBack
                      className="wr-foil-card absolute inset-0 h-full w-full"
                      style={{ transform: "rotateY(180deg)", backfaceVisibility: "hidden" }}
                    />
                  </motion.div>
                </motion.div>
              );
            })}
            {(["back", "left", "right", "front"] as const).map((side) => (
              <Wall key={side} side={side} len={w} h={wall} className="wr-box-wall">
                {side === "front" && badges.length > 0 && (
                  <div className="flex h-full -scale-y-100 items-end justify-center gap-2 pb-2.5">
                    {badges.map((b) => (
                      <div
                        key={b.label}
                        title={b.label}
                        className="flex h-7 items-center gap-1.5 rounded-ui-md border border-[color:var(--wr-gold-hi)]/55 bg-black/35 py-0 pl-0.5 pr-2"
                      >
                        {wrappedArt(b.icon) ? (
                          <img src={wrappedArt(b.icon)} alt="" className="h-6 w-6" />
                        ) : (
                          <span className="h-5 w-5 rounded-full bg-[color:var(--wr-gold)]" />
                        )}
                        <span className="whitespace-nowrap text-xs font-bold text-fg-strong">
                          {b.value}
                          <span className="sr-only"> {b.label}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Wall>
            ))}
            {/* The lid: lifts up and away when opened. */}
            <motion.div
              className="absolute"
              style={{
                left: -overhang,
                top: -overhang,
                width: lidW,
                height: lidW,
                transformStyle: "preserve-3d",
              }}
              initial={false}
              animate={
                opened
                  ? reduced
                    ? { opacity: 0 }
                    : {
                        // No fade: opacity would flatten the lid's 3D. It lifts
                        // straight up, then sails off the top of the screen.
                        z: [0, 110, 360],
                        y: [0, -24, -620],
                        x: [0, 8, 90],
                        rotateZ: [0, 3, 22],
                        transitionEnd: { visibility: "hidden" },
                      }
                  : { z: 0, y: 0, x: 0, rotateZ: 0, opacity: 1, visibility: "visible" }
              }
              transition={{ duration: 1.2, times: [0, 0.4, 1], ease: "easeInOut" }}
            >
              <div
                className="absolute inset-0"
                style={{
                  transformStyle: "preserve-3d",
                  transform: `translateZ(${wall + 1 - lid}px)`,
                }}
              >
                {(["back", "left", "right", "front"] as const).map((side) => (
                  <Wall key={side} side={side} len={lidW} h={lid} className="wr-lid-wall">
                    {side === "front" && (
                      <div className="flex h-full -scale-y-100 items-center justify-center font-headline text-sm italic text-[color:var(--wr-gold-hi)]">
                        {name} · {story.year} Edition
                      </div>
                    )}
                  </Wall>
                ))}
              </div>
              <div
                className="wr-lid-top absolute inset-0 overflow-hidden"
                style={{ transform: `translateZ(${wall + 1}px)` }}
              >
                {art && (
                  <img
                    src={art}
                    alt=""
                    draggable={false}
                    className="absolute inset-0 h-full w-full object-cover"
                    style={{ objectPosition: "50% 74%" }}
                  />
                )}
                <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-black/85 to-transparent" />
                <div className="absolute left-3.5 top-3 flex flex-col gap-0.5">
                  <span className="text-3xs font-bold uppercase tracking-eyebrow text-[color:var(--wr-gold-hi)]">
                    Board Games Wrapped
                  </span>
                  <span className="font-headline text-4xl font-semibold leading-none text-fg-strong [text-shadow:0_2px_10px_rgb(0_0_0/0.6)]">
                    {name}
                  </span>
                </div>
                {/* The edition sticker on the corner. */}
                <div className="absolute bottom-3 right-3 flex h-14 w-14 -rotate-12 flex-col items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#f0d49e,#c89b5e_70%)] text-[color:var(--wr-ink)] shadow-lg">
                  <span className="font-headline text-base font-semibold leading-none">
                    {story.year}
                  </span>
                  <span className="text-4xs font-bold uppercase tracking-label">Edition</span>
                </div>
              </div>
            </motion.div>
          </div>
        </button>
      </Fit>
      {/* The words under the box. On a short phone their room grows as the box opens, so
          the closed box gets the height. */}
      <motion.div
        className="relative w-full shrink-0"
        style={{ maxWidth: CAPTION_MAX_W }}
        initial={false}
        animate={{ minHeight: tight && !opened ? 48 : 144 }}
        transition={{ duration: reduced ? 0 : 0.7, ease: EASE }}
      >
        {!opened ? (
          <motion.button
            type="button"
            {...INTERACTIVE}
            tabIndex={-1}
            onClick={() => setOpened(true)}
            className="mx-auto block cursor-pointer px-4 pt-2 pb-3 text-center text-sm font-semibold text-[color:var(--wr-gold-hi)]"
            initial={{ opacity: 0 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, y: [0, -5, 0] }}
            transition={{
              opacity: { delay: 0.8, duration: 0.5 },
              y: { delay: 2, duration: 1.6, repeat: Number.POSITIVE_INFINITY },
            }}
          >
            Tap the box to open it
          </motion.button>
        ) : (
          <Rise delay={reduced ? 0 : 1.1} className="flex flex-col gap-2">
            <div className="text-xs font-semibold uppercase tracking-eyebrow text-[color:var(--wr-gold-hi)]">
              {slide.eyebrow}
            </div>
            <Headline>{slide.headline}</Headline>
            {slide.body && <p className="text-base text-fg-secondary">{slide.body}</p>}
          </Rise>
        )}
      </motion.div>
    </div>
  );
}

// ── Box cover (the summary) ────────────────────────────────────────────

type SummarySlide = Of<"summary">;

/**
 * The year's cover, calm enough to read at a glance: your character's
 * painting on top, who you are, one hero number, four more in a grid, and
 * the three games that were in your box. Static, so the saved image
 * (`share-card.tsx`) captures exactly this card.
 */
/**
 * The closing card. `compact` is the short-phone cut (a lower banner, the
 * stats on one row, no games strip) so the card and its buttons fit without
 * scrolling; the saved image always draws the full card.
 */
export function BoxCoverCard({
  slide,
  story,
  compact = false,
}: {
  slide: SummarySlide;
  story: WrappedStory;
  compact?: boolean;
}) {
  const me = story.players[story.userId];
  const emblem = archetypeEmblem(slide.archetypeId);
  const banner = emblem ?? posterBackdrop();
  const [hero, ...rest] = slide.tiles;
  const games = slide.topGames.slice(0, 3);
  return (
    <article className="wr-cover overflow-hidden rounded-card-xl">
      <div className={`relative ${compact ? "aspect-[3/1]" : "aspect-[9/4]"}`}>
        {banner ? (
          <FocusImg
            src={banner}
            subject={
              emblem
                ? archetypeSubject(slide.archetypeId)
                : { scene: [0.15, 0.45], core: [0.15, 0.45] }
            }
            className="h-full w-full"
          />
        ) : (
          <div className="h-full w-full bg-[color:var(--wr-felt)]" />
        )}
        <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-b from-transparent to-[color:var(--wr-cover)]" />
        <div className="absolute -bottom-7 left-5">
          <Avatar
            name={me?.name ?? slide.headline}
            image={me?.image ?? null}
            size="lg"
            ring
            className="ring-4 ring-[color:var(--wr-cover)]"
          />
        </div>
      </div>
      <div
        className={
          compact
            ? "flex flex-col gap-3 px-5 pb-4 pt-8"
            : "flex flex-col gap-3 px-5 pb-4 pt-8 sm:gap-4 sm:pb-5 sm:pt-9"
        }
      >
        <div>
          <OneLine
            max={24}
            min={15}
            className="font-headline font-semibold leading-tight text-fg-strong"
          >
            {me?.name ?? slide.headline}
          </OneLine>
          <div
            className={`mt-1 font-headline italic text-[color:var(--wr-gold-hi)] ${compact ? "text-sm" : "text-base"}`}
          >
            {story.year} Edition · {slide.archetypeName}
          </div>
        </div>
        {hero && (
          <div
            className={`flex items-baseline gap-3 border-b border-line ${compact ? "pb-3" : "pb-3 sm:pb-4"}`}
          >
            <span className={`wr-figure ${compact ? "text-5xl" : "text-5xl sm:text-6xl"}`}>
              {hero.value}
            </span>
            <span className="text-xs font-semibold uppercase tracking-label text-fg-secondary">
              {hero.label}
            </span>
          </div>
        )}
        {rest.length > 0 && (
          <dl
            className={
              compact
                ? "grid grid-cols-2 items-start gap-x-5 gap-y-2.5"
                : "grid grid-cols-2 items-start gap-x-5 gap-y-4"
            }
          >
            {rest.slice(0, 4).map((t) => (
              <div key={t.label} className="flex flex-col gap-1">
                <dt
                  className={`uppercase text-fg-muted ${compact ? "whitespace-nowrap text-3xs" : "text-2xs tracking-label"}`}
                >
                  {t.label}
                </dt>
                <dd
                  className={`wr-figure order-first leading-none ${compact ? "text-2xl" : "text-2xl sm:text-3xl"}`}
                >
                  {t.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {games.length > 0 && !compact && (
          <div className="flex flex-col gap-2 border-t border-line pt-3 sm:pt-4">
            <div className="text-2xs font-semibold uppercase tracking-label text-fg-muted">
              In the box
            </div>
            <div className="grid grid-cols-3 gap-2">
              {games.map((slug) => (
                <div key={slug} className="flex min-w-0 flex-col gap-1">
                  <GameArt
                    slug={slug}
                    story={story}
                    className="aspect-video w-full rounded-ui-md"
                  />
                  <span className="truncate text-2xs text-fg-primary">
                    {story.games[slug]?.title ?? slug}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

export function BoxCoverScene({ slide, story }: { slide: SummarySlide; story: WrappedStory }) {
  const reduced = useReducedMotion();
  const compact = useMediaQuery(SHORT_SCREEN_QUERY);
  useBeats([
    ["cardSlide", 0.05, { volume: 1 }],
    ["chime", reduced ? 0.2 : 0.5, { volume: 0.5 }],
  ]);
  return (
    <motion.div
      className="mx-auto w-full max-w-sm"
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: EASE }}
    >
      <BoxCoverCard slide={slide} story={story} compact={compact} />
    </motion.div>
  );
}

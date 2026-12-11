// Scenes for several things at once: the top-N countdown dealt as cards,
// column charts as towers of wooden cubes, splits as piles of cubes, and one
// game box pulled from the shelf.

import type { WrappedItem, WrappedSlide, WrappedStory } from "@boardgames/core/protocol";
import { motion, useReducedMotion } from "framer-motion";
import { useId } from "react";
import { resolveGame } from "../../../lib/games-by-slug.ts";
import { landingBeats, useBeats } from "../audio/useSound.ts";
import { type EdgeKey, edgeMaskStyle, useEdgeMask } from "../holo-edges.ts";
import { wrappedArt } from "../wrapped-art.ts";
import { FullArtCard } from "./cards.tsx";
import { GameArt, Person, Scene } from "./kit.tsx";
import { Cube } from "./pieces.tsx";
import { EASE, PIECE_COLORS, type PieceColor } from "./rules.ts";

type Of<K extends WrappedSlide["kind"]> = Extract<WrappedSlide, { kind: K }>;

/** A caption-sized name: a long title drops its subtitle ("The Crew: The Quest for…" → "The Crew"). */
function shortTitle(label: string): string {
  const cut = label.indexOf(": ");
  return cut > 0 && label.length > 22 ? label.slice(0, cut) : label;
}

// ── Deal & countdown ───────────────────────────────────────────────────

const PLACE_GLYPH = { venue: "🏛", home: "🏠", street: "🏙" } as const;

/** A place row's tile name: a named club house's own (`place-venue-vandalia`), else its kind's. */
function placeTile(item: WrappedItem): `place-${string}` | undefined {
  if (!item.place) return undefined;
  const own = `place-venue-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` as const;
  return item.place === "venue" && wrappedArt(own) ? own : `place-${item.place}`;
}
function placeArt(item: WrappedItem): string | undefined {
  const tile = placeTile(item);
  return tile ? wrappedArt(tile) : undefined;
}

/** The edge map behind a holo picture of this row (a place's tile or a game's thumbnail). */
function edgeKeyOf(item: WrappedItem): EdgeKey | undefined {
  if (item.place) return placeTile(item);
  return item.slug && resolveGame(item.slug) ? `game-${item.slug}` : undefined;
}

/** Every row a place: the countdown is set down as map tiles, not dealt as cards. */
export function isPlaceRanking(slide: Of<"ranking">): boolean {
  return slide.items.length > 0 && slide.items.every((i) => i.place);
}

/**
 * One place's map tile lying on the table. The first place's catches the
 * lamp: a holographic sheen and glare, masked to the tile's own outline so
 * only the cardboard shines, never the table around it.
 */
function PlaceTile({ item, holo }: { item: WrappedItem; holo?: boolean }) {
  const art = placeArt(item);
  const edges = useEdgeMask(holo ? edgeKeyOf(item) : undefined);
  if (!art) {
    return (
      <div className="flex aspect-square w-full items-center justify-center rounded-card-md bg-[color:var(--wr-felt)] text-3xl ring-1 ring-[color:var(--wr-gold)]/40">
        {item.place ? PLACE_GLYPH[item.place] : null}
      </div>
    );
  }
  const mask = {
    maskImage: `url(${art})`,
    WebkitMaskImage: `url(${art})`,
    maskSize: "100% 100%",
    WebkitMaskSize: "100% 100%",
  };
  return (
    <div className={holo ? "wr-holo-card relative w-full" : "relative w-full"}>
      <img src={art} alt="" className="wr-place-tile block w-full" />
      {holo && (
        <div className="absolute inset-0" style={mask} aria-hidden>
          <div className="wr-holo" />
          {edges && <div className="wr-holo-edge" style={edgeMaskStyle(edges)} />}
          <div className="wr-holo-lines" />
          <div className="wr-glare" />
        </div>
      )}
    </div>
  );
}

/**
 * Where the member played, as the places' own map tiles set down on the
 * table — the most-visited one last, biggest and shining.
 */
/** At most this many places in the row under the first. */
const ROW_MAX = 4;

export function PlaceTilesScene({ slide }: { slide: Of<"ranking"> }) {
  const reduced = useReducedMotion();
  // The first place big, the rest in one row of at most four: past that the
  // fourth slot is a "+N" tile for every place not drawn, so the tiles always
  // add up to the count in the headline.
  const [first, ...others] = slide.items;
  const hidden = slide.more ?? 0;
  const fits = others.length + (hidden > 0 ? 1 : 0) <= ROW_MAX;
  const rest = fits ? others : others.slice(0, ROW_MAX - 1);
  const notDrawn = others.length - rest.length + hidden;
  const slots = rest.length + (notDrawn > 0 ? 1 : 0);
  // Four in the row: each a little smaller, so they still fit the smallest phone.
  const wide = slots > 3;
  // The row fans out evenly about the middle, whatever its length.
  const lean = (i: number) => (slots > 1 ? -6 + (12 * i) / (slots - 1) : 0);
  const step = 0.18;
  const landsAt = (place: number) => 0.3 + (slots + 1 - place) * step;
  const firstAt = landsAt(1) + 0.25;
  useBeats(
    reduced
      ? [
          ["cardDeal", 0.15],
          ["chime", 0.3],
        ]
      : [
          ...rest.map((_, i) => ["cardDeal", landsAt(i + 2) + 0.45, { volume: 0.7 }] as const),
          ...(first
            ? ([
                ["cardDeal", firstAt + 0.5],
                ["chime", firstAt + 0.6],
              ] as const)
            : []),
        ],
    reduced ? undefined : firstAt + 0.55,
  );
  // A tile is set down from just above the table: it drops, lands, settles at
  // its angle. Only the tile turns; its name and count under it stay level.
  const at = (place: number) =>
    reduced
      ? { duration: 0.2 }
      : { delay: place === 1 ? firstAt : landsAt(place), duration: 0.5, ease: EASE };
  const setDown = (place: number) => ({
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: -60 },
    animate: { opacity: 1, y: 0 },
    transition: at(place),
  });
  const turn = (place: number, rotate: number) => ({
    initial: reduced ? { rotate } : { scale: 1.25, rotate: rotate * 2 },
    animate: { scale: 1, rotate },
    transition: at(place),
  });

  const stage = (
    <div className="flex h-full flex-col items-center justify-center gap-2 short:gap-1">
      {first && (
        <motion.div {...setDown(1)} className="flex flex-col items-center">
          <motion.div {...turn(1, -3)} className="w-44 short:w-36 sm:w-56">
            <PlaceTile item={first} holo />
          </motion.div>
          <div className="mt-1 font-headline text-2xl font-semibold leading-tight text-fg-strong short:text-xl">
            {first.label}
          </div>
          <div className="text-3xs font-bold uppercase tracking-label text-[color:var(--wr-gold-hi)]">
            {first.valueLabel}
          </div>
        </motion.div>
      )}
      {rest.length > 0 && (
        <div
          className={`flex items-start justify-center ${wide ? "gap-1 sm:gap-3" : "gap-3 sm:gap-4"}`}
        >
          {rest.map((item, i) => (
            <motion.div
              key={item.label}
              {...setDown(i + 2)}
              className={`flex flex-col items-center ${wide ? "w-16 sm:w-20" : "w-20 short:w-16 sm:w-24"}`}
            >
              <motion.div {...turn(i + 2, lean(i))} className="w-full">
                <PlaceTile item={item} />
              </motion.div>
              <div className="mt-0.5 flex h-[2lh] w-full items-center justify-center text-center font-headline text-2xs font-semibold leading-tight text-balance text-fg-strong sm:text-xs">
                <span className="line-clamp-2">{item.label}</span>
              </div>
              <div className="h-[1lh] text-4xs font-bold uppercase tracking-label text-[color:var(--wr-gold-hi)]">
                {item.valueLabel}
              </div>
            </motion.div>
          ))}
          {notDrawn > 0 && (
            <motion.div
              {...setDown(rest.length + 2)}
              className={`flex flex-col items-center ${wide ? "w-16 sm:w-20" : "w-20 short:w-16 sm:w-24"}`}
            >
              <motion.div {...turn(rest.length + 2, lean(rest.length))} className="w-full">
                <div className="flex aspect-square w-full items-center justify-center rounded-card-md bg-[color:var(--wr-felt)] font-headline text-2xl font-semibold text-[color:var(--wr-gold-hi)] ring-1 ring-[color:var(--wr-gold)]/40">
                  +{notDrawn}
                </div>
              </motion.div>
              <div className="mt-0.5 flex h-[2lh] w-full items-center justify-center text-center font-headline text-2xs font-semibold leading-tight text-fg-strong sm:text-xs">
                more {notDrawn === 1 ? "place" : "places"}
              </div>
            </motion.div>
          )}
        </div>
      )}
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      stageClassName="h-[24rem] short:h-[20rem] sm:h-[30rem]"
      headline={slide.headline}
      body={slide.body}
      delay={firstAt + 0.8}
    />
  );
}

function ItemPicture({
  item,
  story,
  big,
}: {
  item: WrappedItem;
  story: WrappedStory;
  big: boolean;
}) {
  if (item.slug && resolveGame(item.slug)) {
    return <GameArt slug={item.slug} story={story} className="h-full w-full" />;
  }
  if (item.place) {
    const art = placeArt(item);
    return art ? (
      <img src={art} alt="" className="h-full w-full object-contain p-1" />
    ) : (
      <div className="flex h-full w-full items-center justify-center bg-[color:var(--wr-felt)] text-3xl">
        {PLACE_GLYPH[item.place]}
      </div>
    );
  }
  if (item.userId) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[color:var(--wr-felt)]">
        <Person userId={item.userId} story={story} size={big ? "lg" : "md"} />
      </div>
    );
  }
  return <div className="h-full w-full bg-[color:var(--wr-felt)]" />;
}

/**
 * The top N dealt face up as full-art cards, last place first; first place
 * comes last, bigger, as the holo rare.
 */
export function DealScene({ slide, story }: { slide: Of<"ranking">; story: WrappedStory }) {
  const reduced = useReducedMotion();
  const items = slide.items.slice(0, 5);
  const [first, ...rest] = items;
  const deal = 0.16;
  // Countdown: the lowest place lands first, first place last.
  const landsAt = (place: number) => 0.3 + (items.length - place) * deal;
  const firstAt = landsAt(1) + 0.25;
  // A card slapped down per place, the countdown's last one rings.
  useBeats(
    reduced
      ? [
          ["cardDeal", 0.15],
          ["chime", 0.3],
        ]
      : [
          ...rest.map((_, i) => ["cardDeal", landsAt(i + 2) + 0.42, { volume: 0.75 }] as const),
          ...(first
            ? ([
                ["cardDeal", firstAt + 0.45],
                ["chime", firstAt + 0.55],
              ] as const)
            : []),
        ],
    reduced ? undefined : firstAt + 0.5,
  );
  const dealIn = (place: number, from: { x: number; rotate: number }) => ({
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: -280, x: from.x, rotate: from.rotate },
    animate: { opacity: 1, y: 0, x: 0, rotate: 0 },
    transition: reduced
      ? { duration: 0.2 }
      : { delay: place === 1 ? firstAt : landsAt(place), duration: 0.55, ease: EASE },
  });

  const stage = (
    <div className="flex h-full flex-col items-center justify-center gap-3 short:gap-2 sm:gap-4">
      {first && (
        <motion.div {...dealIn(1, { x: 0, rotate: -8 })}>
          <motion.div
            initial={false}
            animate={reduced ? {} : { scale: [1, 1.06, 1] }}
            transition={{ delay: firstAt + 0.5, duration: 0.5 }}
          >
            <FullArtCard
              holo
              edges={edgeKeyOf(first)}
              picture={<ItemPicture item={first} story={story} big />}
              place={1}
              label={first.label}
              valueLabel={first.valueLabel}
              className="aspect-[5/7] w-40 short:w-32 sm:w-48"
            />
          </motion.div>
        </motion.div>
      )}
      <div className="flex items-start justify-center gap-2 sm:gap-3">
        {rest.map((item, i) => (
          <motion.div
            key={item.label}
            {...dealIn(i + 2, { x: 0, rotate: -14 + i * 6 })}
            className="flex w-[4.5rem] flex-col items-center gap-1.5 short:w-[3.75rem] xs2:w-20 sm:w-24"
          >
            <FullArtCard
              small
              picture={<ItemPicture item={item} story={story} big={false} />}
              place={i + 2}
              label={item.label}
              className="aspect-[5/7] w-full"
            />
            <div className="flex h-[2lh] w-full items-center justify-center text-center font-headline text-2xs font-semibold leading-tight text-balance text-fg-strong sm:text-xs">
              <span className="line-clamp-2">{shortTitle(item.label)}</span>
            </div>
            <div className="h-[1lh] text-4xs font-bold uppercase tracking-label text-[color:var(--wr-gold-hi)]">
              {item.valueLabel}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      stageClassName="h-[27rem] short:h-[20rem] sm:h-[30rem]"
      headline={slide.headline}
      body={slide.body}
      delay={firstAt + 0.8}
    />
  );
}

// ── Cube towers ────────────────────────────────────────────────────────

/** The most cubes a tower stands before each cube counts for more than one. */
const TOWER_MAX = 10;

/**
 * How many of the measured thing one cube stands for: 1 whenever the
 * biggest count fits in `limit` cubes, else the smallest round number
 * (2, 5, 10, 20, 50…) that makes it fit — never a cube for less than one,
 * so the chart never shows more than there was.
 */
function perCube(biggest: number, limit: number): number {
  const need = biggest / limit;
  if (need <= 1) return 1;
  for (let pow = 1; ; pow *= 10) {
    for (const step of [2, 5, 10]) if (step * pow >= need) return step * pow;
  }
}

/** The unit an item's label counts ("6 votes" → "votes"). */
function unitOf(items: readonly { value: number; valueLabel?: string }[]): string {
  const many = items.find((i) => i.value !== 1 && i.valueLabel) ?? items[0];
  return many?.valueLabel?.replace(/^[\d.,\s]+/, "").trim() ?? "";
}

/** The key under a chart whose cubes count for more than one each. */
function CubeKey({ per, unit }: { per: number; unit: string }) {
  if (per === 1) return null;
  return (
    <div className="flex items-center gap-2 text-2xs text-fg-muted sm:text-xs">
      <Cube color="natural" className="h-4 w-4" />
      <span>
        Each cube = {per} {unit}
      </span>
    </div>
  );
}

/** A column chart as towers of cubes; the highlighted column in colour. */
export function CubeTowersScene({
  slide,
  color = "red",
}: {
  slide: Of<"chart">;
  color?: PieceColor;
}) {
  const reduced = useReducedMotion();
  const top = Math.max(...slide.items.map((i) => i.value), 1);
  const scale = perCube(top, TOWER_MAX);
  let n = 0;
  const towers = slide.items.map((item) => {
    const cubes = item.value > 0 ? Math.max(1, Math.round(item.value / scale)) : 0;
    const startAt = n;
    n += cubes;
    return { item, cubes, startAt };
  });
  const per = Math.min(0.06, 1.6 / Math.max(1, n));
  useBeats(reduced ? [["cubeDrop", 0.2]] : landingBeats(n, 0.42, per, "cubeDrop"));
  const stage = (
    <div className="flex h-full items-end justify-center gap-1 xs2:gap-2 sm:gap-3">
      {towers.map(({ item, cubes, startAt }, ti) => {
        const lit = ti === slide.highlight;
        return (
          <div key={item.label} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <motion.span
              className={`text-2xs font-bold tabular-nums sm:text-xs ${lit ? "text-fg-strong" : "text-fg-muted"}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: item.value > 0 ? 1 : 0 }}
              transition={{ delay: reduced ? 0 : 0.3 + (startAt + cubes) * per }}
            >
              {item.value}
            </motion.span>
            <div className="flex flex-col-reverse items-center">
              {Array.from({ length: cubes }, (_, ci) => (
                <motion.div
                  // biome-ignore lint/suspicious/noArrayIndexKey: a tower's cubes are fixed slots
                  key={`c${ci + 1}`}
                  className={ci > 0 ? "-mb-2.5 sm:-mb-3" : ""}
                  style={{ zIndex: ci + 1 }}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: -120 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    delay: reduced ? 0 : 0.3 + (startAt + ci) * per,
                    type: "spring",
                    stiffness: 400,
                    damping: 22,
                  }}
                >
                  <Cube
                    color={lit ? color : "natural"}
                    className="h-6 w-6 xs2:h-7 xs2:w-7 sm:h-9 sm:w-9"
                  />
                </motion.div>
              ))}
            </div>
            <span
              className={`mt-1 max-w-full truncate text-3xs sm:text-xs ${lit ? "font-bold text-[color:var(--wr-gold-hi)]" : "text-fg-muted"}`}
            >
              {item.label}
            </span>
          </div>
        );
      })}
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      headline={slide.headline}
      body={slide.body}
      after={<CubeKey per={scale} unit={unitOf(slide.items)} />}
      delay={0.4 + n * per}
    />
  );
}

// ── Resource piles ─────────────────────────────────────────────────────

/** The most cubes one pile holds before each cube counts for more than one. */
const PILE_MAX = 16;

/** A split as piles of cubes, one colour per part, poured in turn. */
export function PilesScene({ slide }: { slide: Of<"chart"> }) {
  const reduced = useReducedMotion();
  const items = slide.items.filter((i) => i.value > 0);
  const scale = perCube(Math.max(1, ...items.map((i) => i.value)), PILE_MAX);
  let n = 0;
  const piles = items.map((item, pi) => {
    const cubes = Math.max(1, Math.round(item.value / scale));
    const startAt = n;
    n += cubes;
    return { item, cubes, startAt, color: PIECE_COLORS[pi % (PIECE_COLORS.length - 1)] };
  });
  const per = Math.min(0.05, 1.5 / Math.max(1, n));
  useBeats(reduced ? [["chipStack", 0.2]] : landingBeats(n, 0.42, per, "cubeDrop"));
  const stage = (
    <div className="flex h-full items-end justify-center gap-3 sm:gap-6">
      {piles.map(({ item, cubes, startAt, color }, pi) => {
        const lit =
          items.indexOf(item) === slide.highlight || slide.items.indexOf(item) === slide.highlight;
        return (
          <div key={item.label} className="flex min-w-0 flex-1 flex-col items-center gap-2">
            <div className="flex w-20 flex-wrap-reverse content-start items-end justify-center sm:w-28">
              {Array.from({ length: cubes }, (_, ci) => (
                <motion.div
                  // biome-ignore lint/suspicious/noArrayIndexKey: a pile's cubes are fixed slots
                  key={`c${ci + 1}`}
                  className="-mx-0.5 -mt-2"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: -140, rotate: 60 }}
                  animate={{ opacity: 1, y: 0, rotate: ((ci * 37 + pi * 11) % 30) - 15 }}
                  transition={{
                    delay: reduced ? 0 : 0.3 + (startAt + ci) * per,
                    type: "spring",
                    stiffness: 300,
                    damping: 20,
                  }}
                >
                  <Cube color={color} className="h-6 w-6 sm:h-8 sm:w-8" />
                </motion.div>
              ))}
            </div>
            <div className="flex flex-col items-center text-center">
              <span
                className={`max-w-full truncate text-xs font-semibold sm:text-sm ${lit ? "text-fg-strong" : "text-fg-secondary"}`}
              >
                {item.label}
              </span>
              <span className="text-2xs text-fg-muted sm:text-xs">{item.valueLabel}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      headline={slide.headline}
      body={slide.body}
      after={<CubeKey per={scale} unit={unitOf(items)} />}
      delay={0.4 + n * per}
    />
  );
}

// ── Box spotlight ──────────────────────────────────────────────────────

// The standing box's size (px): front width × height, and its depth.
const SB = { w: 232, h: 208, d: 64 } as const;

/**
 * The box's printed title, sized so the whole name fits: the front takes up
 * to three lines and steps the type down for a long name; the spine runs a
 * short name on one line and a long one on two, smaller.
 */
function titleFit(title: string): { front: string; spine: string } {
  const n = title.length;
  const front = n <= 16 ? "text-2xl" : n <= 28 ? "text-xl" : n <= 42 ? "text-lg" : "text-base";
  const spine = n <= 18 ? "wr-sb-spine-1" : "wr-sb-spine-2";
  return { front, spine };
}

/**
 * A box sticker's label split the way it is printed: the figure large, its
 * unit in small capitals under it ("12 / plays", "75 % / won", "+8").
 * A label with no leading figure (an AI tier, "1st of 5") is set as a short
 * line that wraps inside the seal rather than spilling over it.
 */
function sealParts(label: string): { figure: string; unit: string } | null {
  const m = /^(\+?\d[\d.,]*(?:\s?%)?)(?=\s|$)\s*(.*)$/.exec(label.trim());
  // A seal is narrow: "100 %" is printed "100%".
  return m ? { figure: m[1].replace(/\s%/, "%"), unit: m[2] } : null;
}

function SealText({ label }: { label: string }) {
  const parts = sealParts(label);
  const arc = useId();
  return (
    <>
      {/* Lettered round the top of the seal, as on a printed award seal. */}
      <svg
        viewBox="0 0 100 100"
        className="pointer-events-none absolute inset-0"
        aria-hidden="true"
      >
        <path id={arc} d="M 17 50 A 33 33 0 0 1 83 50" fill="none" />
        <text fontSize="9.5" fontWeight="700" letterSpacing="1.6" fill="currentColor">
          <textPath href={`#${arc}`} startOffset="50%" textAnchor="middle">
            YOUR YEAR
          </textPath>
        </text>
      </svg>
      <span className="sr-only">Your year</span>
      {parts ? (
        <>
          <span
            className={`whitespace-nowrap font-headline font-bold leading-none ${parts.figure.length > 3 ? "text-xl" : "text-2xl"}`}
          >
            {parts.figure}
          </span>
          {parts.unit && (
            <span className="max-w-full truncate text-4xs font-bold uppercase tracking-label">
              {parts.unit}
            </span>
          )}
        </>
      ) : (
        <span className="line-clamp-2 max-w-full break-words font-headline text-sm font-bold leading-tight">
          {label}
        </span>
      )}
    </>
  );
}

/**
 * One game's box stands on the table and turns to face you: its art on the
 * front, its title on the sides, the value as a gold award seal printed on
 * the box. `dusty` greys it under a cobweb.
 */
export function BoxSpotlightScene({
  slide,
  story,
  dusty = false,
}: {
  slide: Of<"game">;
  story: WrappedStory;
  dusty?: boolean;
}) {
  const reduced = useReducedMotion();
  // The box slides in on the felt, settles, and the seal is pressed on.
  useBeats(
    reduced
      ? [["stamp", 0.3]]
      : [
          ["cardSlide", 0.15, { volume: 1 }],
          ["woodKnock", 1.05, { volume: 0.5 }],
          ["stamp", 1.3],
        ],
  );
  const game = resolveGame(slide.slug);
  const title = story.games[slide.slug]?.title ?? game?.title ?? slide.slug;
  const accent = game?.accentHex ?? "#8a5a2b";
  const fit = titleFit(title);
  const web = wrappedArt("cobweb");
  const side = (turn: number) => (
    <div
      className="wr-sb-side"
      style={{
        left: (SB.w - SB.d) / 2,
        width: SB.d,
        height: SB.h,
        transform: `rotateY(${turn}deg) translateZ(${SB.w / 2}px)`,
        background: `linear-gradient(90deg, color-mix(in srgb, ${accent} 55%, #0d0906), ${accent} 55%, color-mix(in srgb, ${accent} 70%, #0d0906))`,
      }}
    >
      <span className={fit.spine}>{title}</span>
    </div>
  );
  const stage = (
    <div className="relative flex h-full items-center justify-center">
      <div className="wr-sb-shadow" />
      <motion.div
        style={{ perspective: 1000, width: SB.w, height: SB.h }}
        className="scale-90 xs2:scale-100 sm:scale-110"
        initial={reduced ? { opacity: 0 } : { opacity: 0, x: -90, y: 20 }}
        animate={{ opacity: 1, x: 0, y: 0 }}
        transition={{ duration: 0.9, delay: 0.15, ease: EASE }}
      >
        <motion.div
          className="relative h-full w-full"
          style={{ transformStyle: "preserve-3d" }}
          initial={reduced ? { rotateY: -28, rotateX: -14 } : { rotateY: -95, rotateX: -14 }}
          animate={{ rotateY: -28, rotateX: -14 }}
          transition={{ duration: 1.1, delay: 0.15, ease: EASE }}
        >
          <div
            className="wr-sb-top"
            style={{
              top: (SB.h - SB.d) / 2,
              width: SB.w,
              height: SB.d,
              transform: `rotateX(90deg) translateZ(${SB.h / 2}px)`,
              background: `linear-gradient(color-mix(in srgb, ${accent} 80%, #0d0906), color-mix(in srgb, ${accent} 45%, #0d0906))`,
            }}
          />
          {side(-90)}
          {side(90)}
          <div className="wr-sb-front" style={{ transform: `translateZ(${SB.d / 2}px)` }}>
            <GameArt
              slug={slide.slug}
              story={story}
              className={`absolute inset-0 h-full w-full ${dusty ? "grayscale-[70%] sepia-[35%] brightness-75" : ""}`}
            />
            <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 to-transparent" />
            <div
              className={`absolute inset-x-3.5 bottom-3 line-clamp-3 text-balance font-headline font-bold leading-[1.1] text-fg-strong [text-shadow:0_2px_8px_rgb(0_0_0/0.6)] ${fit.front}`}
            >
              {title}
            </div>
            {dusty && (
              <>
                <div className="wr-dust absolute inset-0" />
                {web ? (
                  <img
                    src={web}
                    alt=""
                    className="absolute left-0 top-0 h-2/3 w-2/3 object-contain"
                  />
                ) : (
                  <div className="wr-cobweb absolute left-0 top-0 h-2/3 w-2/3" />
                )}
              </>
            )}
            {slide.valueLabel && (
              <motion.div
                className="wr-seal absolute right-2.5 top-2.5"
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 1.15, duration: 0.35, ease: EASE }}
              >
                <SealText label={slide.valueLabel} />
              </motion.div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
  return (
    <Scene
      eyebrow={slide.eyebrow}
      stage={stage}
      stageClassName="h-72 short:h-[16.5rem] sm:h-80"
      headline={slide.headline}
      body={slide.body}
      delay={1.4}
    />
  );
}

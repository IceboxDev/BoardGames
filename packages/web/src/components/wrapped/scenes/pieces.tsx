// The game pieces every Wrapped scene is built from: meeples, cubes, dice,
// cards, round tokens and printed plates. Each draws its painted image from
// the art set (ART-PROMPTS.md) when it exists, and a CSS/SVG stand-in in the
// same shape and colour until then, so a scene never waits for the art.

import { motion, useReducedMotion } from "framer-motion";
import { type CSSProperties, type ReactNode, useId } from "react";
import { cn } from "../../../lib/cn.ts";
import { wrappedArt } from "../wrapped-art.ts";
import { EASE, INTERACTIVE, type PieceColor } from "./rules.ts";

const FILL: Record<PieceColor, string> = {
  red: "var(--wr-red)",
  blue: "var(--wr-blue)",
  green: "var(--wr-green)",
  yellow: "var(--wr-yellow)",
  purple: "var(--wr-purple)",
  natural: "var(--wr-beech)",
};

// ── Meeple ─────────────────────────────────────────────────────────────

const MEEPLE_PATH =
  "M50 5c9 0 15.5 6.6 15.5 15 0 4.6-1.9 8.5-4.9 11.3 11 1.6 24.6 5.5 31.4 10.4 4.2 3 2.6 9.3-2.6 9.8-5.8.6-12.6-.4-18.4.4 3.4 9.6 9.4 21.4 13.3 31.9 2.2 6-1 10.2-6.9 10.2H63.2c-4.2 0-6.6-2.1-8-5.4L50 76.4l-5.2 12.2c-1.4 3.3-3.8 5.4-8 5.4H22.6c-5.9 0-9.1-4.2-6.9-10.2 3.9-10.5 9.9-22.3 13.3-31.9-5.8-.8-12.6.2-18.4-.4-5.2-.5-6.8-6.8-2.6-9.8 6.8-4.9 20.4-8.8 31.4-10.4-3-2.8-4.9-6.7-4.9-11.3C34.5 11.6 41 5 50 5z";

export function Meeple({
  color = "natural",
  className = "h-12 w-12",
  style,
}: {
  color?: PieceColor;
  className?: string;
  style?: CSSProperties;
}) {
  const art = wrappedArt(`meeple-${color}`);
  const shade = useId();
  if (art) {
    return (
      <img
        src={art}
        alt=""
        draggable={false}
        // max-w-none: at a track's end its wrapper has no width left to shrink into.
        className={`wr-piece-shadow max-w-none object-contain ${className}`}
        style={style}
      />
    );
  }
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`wr-piece-shadow max-w-none ${className}`}
      style={style}
    >
      <path d={MEEPLE_PATH} fill={FILL[color]} />
      <path d={MEEPLE_PATH} fill={`url(#${shade})`} stroke="rgb(0 0 0 / 0.25)" strokeWidth="1.5" />
      <defs>
        <linearGradient id={shade} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="white" stopOpacity="0.28" />
          <stop offset="0.55" stopColor="white" stopOpacity="0" />
          <stop offset="1" stopColor="black" stopOpacity="0.3" />
        </linearGradient>
      </defs>
    </svg>
  );
}

// ── Cube ───────────────────────────────────────────────────────────────

export function Cube({
  color = "natural",
  className = "h-7 w-7",
}: {
  color?: PieceColor;
  className?: string;
}) {
  const art = wrappedArt(`cube-${color}`);
  if (art) {
    return <img src={art} alt="" draggable={false} className={`object-contain ${className}`} />;
  }
  const fill = FILL[color];
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={className}>
      <path d="M20 3 36 11 20 19 4 11z" fill={`color-mix(in srgb, ${fill} 82%, white)`} />
      <path d="M4 11 20 19v18L4 29z" fill={fill} />
      <path d="M36 11 20 19v18l16-8z" fill={`color-mix(in srgb, ${fill} 62%, black)`} />
      <path
        d="M20 3 36 11v18L20 37 4 29V11z"
        fill="none"
        stroke="rgb(0 0 0 / 0.25)"
        strokeWidth="0.8"
      />
    </svg>
  );
}

// ── Die ────────────────────────────────────────────────────────────────

/** Each face's turn on the cube, from the front. */
const DIE_FACES = [
  "rotateY(0deg)",
  "rotateY(90deg)",
  "rotateY(180deg)",
  "rotateY(-90deg)",
  "rotateX(90deg)",
  "rotateX(-90deg)",
] as const;

/** Where a settled die rests: turned a little, so two more faces show. */
const DIE_REST = { rotateX: -16, rotateY: 24 };

/**
 * One ivory die as a real cube: it drops onto the table tumbling and comes
 * to rest with its digit facing you. The other faces carry other digits, so
 * the tumble reads as a roll. Sized by `size` (px).
 */
export function Die({
  digit,
  delay = 0,
  size = 88,
}: {
  digit: string;
  delay?: number;
  size?: number;
}) {
  const reduced = useReducedMotion();
  const d = Number(digit) || 0;
  const faces = DIE_FACES.map((_, i) => (i === 0 ? digit : String((d + i * 3) % 10)));
  const half = size / 2;
  return (
    <div className="relative" style={{ width: size, height: size, perspective: size * 6 }}>
      {/* Its shadow on the table, gathering as it lands. */}
      <motion.div
        className="absolute left-1/2 rounded-full bg-black/60 blur-md"
        style={{
          width: size * 0.9,
          height: size * 0.22,
          bottom: -size * 0.18,
          marginLeft: -size * 0.45,
        }}
        initial={reduced ? { opacity: 0.8 } : { opacity: 0, scale: 0.4 }}
        animate={{ opacity: 0.8, scale: 1 }}
        transition={{ delay, duration: reduced ? 0 : 1, ease: EASE }}
      />
      <motion.div
        className="absolute inset-0"
        style={{ transformStyle: "preserve-3d" }}
        initial={
          reduced
            ? DIE_REST
            : { rotateX: DIE_REST.rotateX - 630, rotateY: DIE_REST.rotateY + 450, y: -size * 2.2 }
        }
        animate={{ ...DIE_REST, y: 0 }}
        transition={
          reduced
            ? { duration: 0 }
            : {
                delay,
                rotateX: { delay, duration: 1.15, ease: [0.18, 0.9, 0.3, 1] },
                rotateY: { delay, duration: 1.15, ease: [0.18, 0.9, 0.3, 1] },
                y: { delay, type: "spring", stiffness: 260, damping: 14, mass: 0.8 },
              }
        }
      >
        {DIE_FACES.map((turn, i) => (
          <div
            key={turn}
            className="wr-die-face absolute inset-0 flex items-center justify-center"
            style={{ transform: `${turn} translateZ(${half}px)`, fontSize: size * 0.56 }}
          >
            <span className="font-headline font-normal leading-none text-[color:var(--wr-ink)]">
              {faces[i]}
            </span>
          </div>
        ))}
      </motion.div>
    </div>
  );
}

// ── Cards ──────────────────────────────────────────────────────────────

/** The deck's back: painted, or the gilt-and-felt stand-in. */
export function CardBack({ className = "", style }: { className?: string; style?: CSSProperties }) {
  const art = wrappedArt("card-back");
  return art ? (
    <img
      src={art}
      alt=""
      draggable={false}
      className={`rounded-card-md object-cover ${className}`}
      style={style}
    />
  ) : (
    <div className={`wr-card-back rounded-card-md ${className}`} style={style} />
  );
}

/**
 * A card of the year, Midnight Foil: the deck's navy back as the stock, a dark
 * plate over its laurel, and the number and label stamped in gold foil. With
 * `sheenAt` (s), a light sweeps across the foil once from then on.
 */
export function FoilFace({
  value,
  label,
  sheenAt,
  className = "",
  style,
}: {
  value: string;
  label: string;
  sheenAt?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const art = wrappedArt("card-back");
  const sheen =
    sheenAt === undefined ? undefined : ({ animationDelay: `${sheenAt}s` } as CSSProperties);
  return (
    <div
      className={cn(
        "wr-foil-card relative overflow-hidden rounded-card-md",
        !art && "wr-card-back",
        className,
      )}
      style={{ ...(art ? { backgroundImage: `url(${art})` } : {}), ...style }}
    >
      <div className="wr-foil-plate absolute" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-2 text-center">
        <span
          className={`wr-foil-ink font-headline font-bold leading-none ${value.length > 2 ? "text-4xl" : "text-5xl"} ${sheen ? "wr-foil-sheen" : ""}`}
          style={sheen}
        >
          {value}
        </span>
        <span className="wr-foil-rule" aria-hidden="true" />
        <span
          className={`wr-foil-ink text-3xs font-bold uppercase leading-tight tracking-label ${sheen ? "wr-foil-sheen" : ""}`}
          style={sheen}
        >
          {label}
        </span>
      </div>
      {sheen && <div className="wr-foil-glint wr-foil-sheen absolute inset-0" style={sheen} />}
    </div>
  );
}

/** A card's blank printed face (children are printed on it). */
export function CardFace({
  children,
  className = "",
}: {
  children?: ReactNode;
  className?: string;
}) {
  const art = wrappedArt("card-front");
  return (
    <div
      className={`wr-stock relative overflow-hidden rounded-card-md ${art ? "" : "wr-gilt-frame"} ${className}`}
      style={art ? { backgroundImage: `url(${art})`, backgroundSize: "100% 100%" } : undefined}
    >
      {children}
    </div>
  );
}

/**
 * A card that is dealt face down and flips face up once `up` is true. Sized
 * by its className; the faces fill it.
 */
export function FlipCard({
  up,
  front,
  className = "",
  delay = 0,
  dealFrom = { x: 0, y: -260, rotate: -14 },
  onClick,
}: {
  up: boolean;
  front: ReactNode;
  className?: string;
  delay?: number;
  dealFrom?: { x: number; y: number; rotate: number };
  onClick?: () => void;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={`relative ${className} ${onClick ? "cursor-pointer" : ""}`}
      style={{ perspective: 1000 }}
      initial={reduced ? { opacity: 0 } : { opacity: 0, ...dealFrom }}
      animate={{ opacity: 1, x: 0, y: 0, rotate: 0 }}
      transition={reduced ? { duration: 0.2 } : { delay, duration: 0.5, ease: EASE }}
      onClick={onClick}
      {...(onClick ? INTERACTIVE : {})}
    >
      <motion.div
        className="relative h-full w-full"
        style={{ transformStyle: "preserve-3d" }}
        initial={false}
        animate={{ rotateY: up ? 0 : 180 }}
        transition={reduced ? { duration: 0 } : { duration: 0.32, ease: EASE }}
      >
        <div className="absolute inset-0" style={{ backfaceVisibility: "hidden" }}>
          {front}
        </div>
        <div
          className="absolute inset-0"
          style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
        >
          <CardBack className="h-full w-full" />
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Tokens and plates ─────────────────────────────────────────────────

/**
 * A round punch-out token: its painted image (`art`), or the gilt rim with
 * a glyph in the middle until the image exists.
 */
export function Token({
  art,
  glyph,
  className = "h-24 w-24",
}: {
  art?: string;
  glyph?: ReactNode;
  className?: string;
}) {
  if (art) {
    return (
      <img
        src={art}
        alt=""
        draggable={false}
        className={`wr-piece-shadow object-contain ${className}`}
      />
    );
  }
  const frame = wrappedArt("chapter-frame");
  return (
    <div
      className={`relative flex items-center justify-center rounded-full ${frame ? "wr-piece-shadow" : "wr-token-rim"} ${className}`}
      style={frame ? { backgroundImage: `url(${frame})`, backgroundSize: "100% 100%" } : undefined}
    >
      <span className="text-[color:var(--wr-gold-hi)] drop-shadow">{glyph}</span>
    </div>
  );
}

/**
 * How the story prints a figure: large, light Fraunces straight on the felt,
 * with its unit in small gilt capitals underneath. No sticker around it — the
 * number is the object.
 */
export function Plate({
  children,
  unit,
  className = "",
  size = "lg",
}: {
  children: ReactNode;
  unit?: string;
  className?: string;
  size?: "md" | "lg" | "xl";
}) {
  const number =
    size === "xl"
      ? "text-8xl sm:text-9xl"
      : size === "lg"
        ? "text-7xl sm:text-8xl"
        : "text-5xl sm:text-6xl";
  // "%" belongs to the figure; a short unit ("nights") stands beside it, where
  // there's room; only a long one ("different games") goes underneath.
  if (unit === "%") {
    return (
      <div className={cn("inline-flex items-baseline", className)}>
        <span className={`wr-figure ${number}`}>
          {children}
          <span className="ml-1 text-[0.42em] text-[color:var(--wr-gold-hi)]">%</span>
        </span>
      </div>
    );
  }
  const beside = unit !== undefined && unit.length <= 8;
  return (
    <div
      className={cn(
        "inline-flex items-center",
        beside ? "flex-row items-baseline gap-2.5" : "flex-col gap-3",
        className,
      )}
    >
      <span className={`wr-figure ${number}`}>{children}</span>
      {unit && (
        <span className="text-xs font-semibold uppercase tracking-eyebrow text-[color:var(--wr-gold-hi)] sm:text-sm">
          {unit}
        </span>
      )}
    </div>
  );
}

/** A painted image from the set, or `fallback` until it exists. */
export function ArtOr({
  name,
  className,
  fallback,
}: {
  name: string;
  className?: string;
  fallback: ReactNode;
}) {
  const art = wrappedArt(name);
  return art ? (
    <img src={art} alt="" draggable={false} className={`object-contain ${className ?? ""}`} />
  ) : (
    fallback
  );
}

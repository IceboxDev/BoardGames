import type { CharacterId } from "@boardgames/core/games/blood-on-the-clocktower/characters";
import { type ReactNode, useId, useRef } from "react";
import {
  BoardLayer,
  BoardOverlay,
  BoardSurface,
  useBoardCoords,
} from "../../../../components/board";
import { cn } from "../../../../lib/cn";
import { artBg, artUrl } from "../../art";
import { CharacterIcon } from "../../companion/ui";
import { ArtImg } from "./Art";

// The town square: everyone in their chair around a circle, the way the game
// is laid out at a table. Both screens draw it — the Storyteller's with the
// Grimoire on every token, a player's with only what the town knows — so the
// component is presentational: the screen decides what each seat shows.

const SIZE = 1000;
const CENTER = SIZE / 2;
const RADIUS = 390;
const TOKEN = 150;
/** The widest box a seat gets: the chairs at 3 and 9 o'clock stay inside the square (no sideways scroll). */
const MAX_SLOT = 2 * (CENTER - RADIUS);

export type SeatTone = "awake" | "nominee" | "nominator" | "selected" | "picked" | null;

export interface SquareSeat {
  readonly seat: number;
  readonly name: string;
  /** Alive as this screen shows it (the town's view, or the Grimoire's). */
  readonly alive: boolean;
  readonly ghostVote: boolean;
  readonly left?: boolean;
  /** Online: whether the player is connected (a dot on the token). The table companion has none. */
  readonly connected?: boolean;
  /** The token on the seat, when this screen may show one. */
  readonly character?: CharacterId;
  /** Small notes under the name (Grimoire reminders, "You"). */
  readonly notes?: readonly string[];
  readonly tone?: SeatTone;
  /** A hand in the current vote: raised, and whether the clock has passed it. */
  readonly hand?: { up: boolean; locked: boolean } | null;
  /** Greyed out: not a valid pick right now. */
  readonly disabled?: boolean;
  /** An AI bot who has the floor: its line is being written, or waits to be heard. */
  readonly typing?: boolean;
  /** The face on the token while no character is shown: a resident's portrait, a person's picture. */
  readonly picture?: string | null;
  /** Grimoire reminder tokens beside the seat: the character who placed it, and its word. */
  readonly reminders?: readonly Reminder[];
}

/** A reminder token as in the box: the placing character's own icon, its word under it. */
export interface Reminder {
  readonly character: CharacterId;
  readonly label: string;
}

/**
 * A seat's reminder tokens, laid in front of it towards the middle of the
 * square — where they lie in the Grimoire — so a chair at the bottom never
 * pushes them off the board.
 */
function Reminders({ items }: { items: readonly Reminder[] }) {
  return (
    <span className="flex w-full justify-center gap-1">
      {items.map((r) => (
        <span
          key={`${r.character}:${r.label}`}
          title={r.label}
          className="flex w-[30%] flex-col items-center"
        >
          <span className="flex aspect-square w-full items-center justify-center rounded-full bg-surface-950/90 shadow-md ring-1 ring-amber-200/40">
            <CharacterIcon character={r.character} size="sm" decorative className="size-[86%]" />
          </span>
          <span className="mt-0.5 whitespace-nowrap rounded-ui-md bg-surface-950/85 px-1 text-2xs font-semibold leading-tight text-fg-primary">
            {r.label}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * Where chair `i` of `n` sits, clockwise. Online the first chair is at the
 * top; at a real table (`storytellerAtBottom`) the Storyteller's own place —
 * between the last chair and the first — is at the bottom of the screen, so
 * the circle on the phone is the circle in front of them.
 */
function seatPoint(i: number, n: number, storytellerAtBottom = false): { x: number; y: number } {
  const step = (2 * Math.PI) / Math.max(1, n);
  const angle = storytellerAtBottom ? Math.PI / 2 + step * (i + 0.5) : -Math.PI / 2 + step * i;
  return { x: CENTER + RADIUS * Math.cos(angle), y: CENTER + RADIUS * Math.sin(angle) };
}

/** A line from one token's edge to the other's, with its head as a triangle. */
function arrowBetween(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / len, dy / len];
  const gap = TOKEN * 0.62;
  const start = { x: a.x + ux * gap, y: a.y + uy * gap };
  const tip = { x: b.x - ux * gap, y: b.y - uy * gap };
  const head = 34;
  const base = { x: tip.x - ux * head, y: tip.y - uy * head };
  const wing = { x: -uy * head * 0.55, y: ux * head * 0.55 };
  return {
    start,
    tip,
    end: base,
    head: `${tip.x},${tip.y} ${base.x + wing.x},${base.y + wing.y} ${base.x - wing.x},${base.y - wing.y}`,
  };
}

/** A token's box: room for a name a little wider than the token, while the chairs allow it. */
function slotWidth(n: number): number {
  return Math.max(TOKEN, Math.min(MAX_SLOT, (2 * Math.PI * RADIUS) / Math.max(1, n)));
}

/** The square size the centre's text is drawn for; a smaller square scales it down. */
const CENTER_DESIGN_PX = 640;
/** Below this the square is a phone's: the centre keeps only its title and key line. */
const COMPACT_SQUARE_PX = 520;

/**
 * The centre's words, scaled with the square: the screens write them at fixed
 * sizes, and on a small phone square a full-size title ran into the seats.
 */
function CenterScaled({ children }: { children: ReactNode }) {
  const { surfaceSize } = useBoardCoords();
  const side = surfaceSize ? Math.min(surfaceSize.width, surfaceSize.height) : CENTER_DESIGN_PX;
  // A phone's square: the words stay readable (never below ~¾ size) and the
  // longer hints (`center-hint`) step aside — the buttons and the phase track say them.
  const compact = side < COMPACT_SQUARE_PX;
  const zoom = compact ? 0.8 : Math.min(1, side / CENTER_DESIGN_PX);
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 text-center text-balance",
        // Small type on the stone needs every bit of contrast: one ink step up.
        compact &&
          "gap-1 [&_.center-hint]:hidden [&_.text-fg-muted]:text-fg-secondary [&_.text-fg-secondary]:text-fg-primary",
      )}
      style={{ zoom }}
    >
      {children}
    </div>
  );
}

/** Rings drawn on the token's rim; `awake` and `nominee` are painted glows behind it instead. */
const TONE_RING: Record<NonNullable<SeatTone>, string> = {
  awake: "ring-4 ring-amber-300/80 shadow-glow-amber",
  nominee: "ring-4 ring-rose-400/80",
  nominator: "ring-2 ring-sky-300/70",
  selected: "ring-[3px] ring-accent-300/90",
  picked: "ring-4 ring-emerald-400/80",
};

/** The painted glow behind a token, when this tone has one. */
const TONE_GLOW: Partial<Record<NonNullable<SeatTone>, "glow-awake" | "glow-nominee">> = {
  awake: "glow-awake",
  nominee: "glow-nominee",
};

/** What the token's face shows: the character, else the seat's picture, else its initial on the token's back. */
function TokenFace({ s }: { s: SquareSeat }) {
  if (s.character) {
    return (
      <span
        className="absolute inset-[9%] flex items-center justify-center rounded-full bg-cover shadow-[inset_0_2px_8px_rgba(0,0,0,0.45)]"
        style={{ backgroundImage: artBg("tex-parchment"), backgroundColor: "#e9dcc0" }}
      >
        <CharacterIcon character={s.character} size="lg" decorative className="h-[88%] w-[88%]" />
      </span>
    );
  }
  if (s.picture) {
    return (
      <img
        src={s.picture}
        alt=""
        draggable={false}
        className="absolute inset-[9%] size-[82%] rounded-full object-cover"
      />
    );
  }
  const back = artUrl("token-back");
  return (
    <span className="absolute inset-[9%] flex items-center justify-center overflow-hidden rounded-full bg-surface-900">
      {back && <img src={back} alt="" draggable={false} className="absolute inset-0 size-full" />}
      <span
        className={cn(
          "relative font-serif text-2xl font-black",
          back ? "text-stone-800" : "text-fg-muted",
        )}
      >
        {s.name.slice(0, 1).toUpperCase()}
      </span>
    </span>
  );
}

function Token({
  s,
  discWidth,
  onClick,
}: {
  s: SquareSeat;
  /** The token's share of its slot, so the name below may run wider. */
  discWidth: string;
  onClick?: (() => void) | undefined;
}) {
  const rim = artUrl("token-rim");
  const glow = s.tone ? TONE_GLOW[s.tone] : undefined;
  const painted = Boolean(glow && artUrl(glow));
  const body = (
    <>
      <span
        style={{ width: discWidth }}
        className={cn(
          "relative flex aspect-square items-center justify-center rounded-full transition",
          !rim && "border-2 bg-surface-900/90",
          !rim && (s.alive ? "border-line-strong" : "border-line"),
          s.tone && !painted ? TONE_RING[s.tone] : null,
          s.disabled && "opacity-40",
        )}
      >
        {glow && painted && (
          <ArtImg
            name={glow}
            className={cn(
              "absolute -inset-[24%] size-[148%] max-w-none",
              glow === "glow-awake" && "animate-pulse [animation-duration:2.6s]",
            )}
          />
        )}
        <span
          className={cn(
            "absolute inset-0 rounded-full shadow-[0_6px_14px_rgba(0,0,0,0.55)]",
            !s.alive && "grayscale-[0.85] brightness-75",
          )}
        >
          <TokenFace s={s} />
          {rim && <img src={rim} alt="" draggable={false} className="absolute inset-0 size-full" />}
        </span>
        {!s.alive &&
          (artUrl("shroud") ? (
            <ArtImg name="shroud" className="absolute inset-[6%] size-[88%] opacity-90" />
          ) : (
            <span
              aria-hidden
              className="absolute inset-0 flex items-center justify-center rounded-full bg-surface-950/60 text-3xl"
            >
              ☠
            </span>
          ))}
        {!s.alive && s.ghostVote && (
          <span title="Has a ghost vote" className="absolute -top-[8%] -right-[10%] w-[40%]">
            <ArtImg
              name="ghost-vote"
              fallback="👻"
              className="block w-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]"
            />
          </span>
        )}
        {s.hand?.up && (
          <span
            title={s.hand.locked ? "Voted" : "Hand raised"}
            className="absolute -top-[14%] -left-[12%] w-[48%]"
          >
            <ArtImg
              name={s.hand.locked ? "vote-hand-locked" : "vote-hand"}
              fallback="✋"
              className="block w-full drop-shadow-[0_3px_5px_rgba(0,0,0,0.7)]"
            />
          </span>
        )}
        {s.typing && (
          <span title="Has something to say" className="absolute -bottom-[6%] -left-[10%] w-[40%]">
            <ArtImg
              name="marker-quill"
              fallback="💬"
              className="block w-full animate-bounce [animation-duration:1.6s] drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]"
            />
          </span>
        )}
        {s.connected !== undefined && (
          <span
            aria-hidden
            className={cn(
              "absolute right-[6%] bottom-[6%] h-3 w-3 rounded-full border border-surface-900",
              s.connected ? "bg-emerald-400" : "bg-fg-disabled",
            )}
          />
        )}
      </span>
      {/* Out of the token's box, so the box — and every line drawn to a
          seat (the clock hand, a nomination) — is centred on the token. */}
      <span className="absolute inset-x-0 top-full mt-1 flex flex-col items-center">
        <span className="block max-w-full truncate rounded-ui-md bg-surface-950/75 px-1.5 text-center text-sm font-semibold text-fg-strong shadow-sm">
          {s.name}
          {s.left ? " (gone)" : ""}
        </span>
        {s.notes?.map((n) => (
          <span
            key={n}
            className="mt-0.5 block max-w-full truncate rounded-ui-md bg-surface-950/60 px-1 text-center text-xs text-fg-secondary"
          >
            {n}
          </span>
        ))}
      </span>
    </>
  );
  const label = `${s.name}${s.alive ? "" : ", dead"}${s.connected === false ? ", away" : ""}`;
  return onClick && !s.disabled ? (
    // biome-ignore lint/correctness/noRestrictedElements: a seat token on the board is a game piece
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="relative flex w-full flex-col items-center rounded-ui-md transition-transform hover:scale-[1.04] focus-visible:outline-2 focus-visible:outline-accent-400"
    >
      {body}
    </button>
  ) : (
    <figure aria-label={label} className="relative m-0 flex w-full flex-col items-center">
      {body}
    </figure>
  );
}

/** How far towards the centre a seat's reminders lie (of its distance), and their row's width. */
const REMINDER_PULL = 0.36;
const REMINDER_W = 210;

/** The point `pull` of the way from `p` to the square's centre. */
function toward(p: { x: number; y: number }, pull: number): { x: number; y: number } {
  return { x: p.x + (CENTER - p.x) * pull, y: p.y + (CENTER - p.y) * pull };
}

/** The painted plaza's radius: its ring of flat paving stones falls under the chairs. */
const PLAZA = 468;
/** The clock hand's length; its pivot boss sits at the hand image's bottom 6 %. */
const HAND_H = 300;
const HAND_W = HAND_H / 3;
/** The pointer image's three parts (of its 720 px width): tail, stretchable rod, head. */
const POINTER = { tail: 80, head: 180, width: 720, height: 100 } as const;

/**
 * The angle a rotation should take to reach `deg` the short way round from
 * the last one, so the hand going from the last chair to the first keeps
 * turning clockwise instead of spinning back.
 */
function useTurn(deg: number | null): number | null {
  const last = useRef<number | null>(null);
  if (deg === null) {
    last.current = null;
    return null;
  }
  const prev = last.current;
  let next = deg;
  if (prev !== null) next = prev + ((((deg - prev) % 360) + 540) % 360) - 180;
  last.current = next;
  return next;
}

/** The nomination drawn as the iron pointer: tail, a rod stretched to fit, head (never stretched). */
function Pointer({ from, to }: { from: { x: number; y: number }; to: { x: number; y: number } }) {
  const url = artUrl("pointer-nomination");
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const h = 54;
  const k = h / POINTER.height;
  const tail = POINTER.tail * k;
  const head = POINTER.head * k;
  const rod = Math.max(0, len - tail - head);
  const deg = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  if (!url) return null;
  const part = (sx: number, sw: number, x: number, w: number) => (
    <svg
      aria-hidden="true"
      x={x}
      y={-h / 2}
      width={w}
      height={h}
      viewBox={`${sx} 0 ${sw} ${POINTER.height}`}
      preserveAspectRatio="none"
    >
      <image href={url} width={POINTER.width} height={POINTER.height} />
    </svg>
  );
  return (
    <g
      transform={`translate(${from.x} ${from.y}) rotate(${deg})`}
      style={{ filter: "drop-shadow(0 4px 6px rgba(0,0,0,0.6))" }}
    >
      {part(0, POINTER.tail, 0, tail)}
      {part(POINTER.tail, POINTER.width - POINTER.tail - POINTER.head, tail, rod)}
      {part(POINTER.width - POINTER.head, POINTER.head, tail + rod, head)}
    </g>
  );
}

export function TownSquare({
  seats,
  center,
  onSeatClick,
  clockAt,
  night = false,
  storytellerAtBottom = false,
  arrow = null,
  ariaLabel = "Town square",
}: {
  seats: readonly SquareSeat[];
  /** What sits in the middle of the circle (the phase, the vote, a prompt). */
  center?: ReactNode;
  onSeatClick?: (seat: number) => void;
  /** The vote's clock hand points at this chair index. */
  clockAt?: number | null;
  /** The town sleeps: the square goes dark. */
  night?: boolean;
  /** Seat the circle from the Storyteller's place at the bottom (the table companion). */
  storytellerAtBottom?: boolean;
  /** A nomination drawn across the square: who points (`from`) at whom (`to`), by `seat`. */
  arrow?: { from: number; to: number } | null;
  ariaLabel?: string;
}) {
  const n = seats.length;
  const at = (i: number) => seatPoint(i, n, storytellerAtBottom);
  const hand = clockAt !== null && clockAt !== undefined && n > 0 ? at(clockAt) : null;
  const slot = slotWidth(n);
  const discWidth = `${(TOKEN / slot) * 100}%`;
  const from = arrow ? seats.findIndex((s) => s.seat === arrow.from) : -1;
  const to = arrow ? seats.findIndex((s) => s.seat === arrow.to) : -1;
  const pointing = from >= 0 && to >= 0 && from !== to ? arrowBetween(at(from), at(to)) : null;
  const scrimId = useId();
  const plazaDay = artUrl("square-day");
  const plazaNight = artUrl("square-night");
  const handUrl = artUrl("clock-hand");
  const turn = useTurn(
    hand ? (Math.atan2(hand.y - CENTER, hand.x - CENTER) * 180) / Math.PI + 90 : null,
  );
  return (
    // pb: the bottom chair's name hangs below the circle; the square is sized
    // inside the padding so it never runs off the board's lower edge.
    <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center pb-6 [container-type:size]">
      <BoardSurface
        viewBox={{ x: 0, y: 0, width: SIZE, height: SIZE }}
        aria-label={ariaLabel}
        className="aspect-square size-[min(100cqw,100cqh)] shrink-0"
        overlays={
          <>
            {seats.map((s, i) => (
              <BoardOverlay key={s.seat} at={at(i)} width={slot}>
                <Token
                  s={s}
                  discWidth={discWidth}
                  onClick={onSeatClick ? () => onSeatClick(s.seat) : undefined}
                />
              </BoardOverlay>
            ))}
            {seats.map((s, i) =>
              s.reminders && s.reminders.length > 0 ? (
                <BoardOverlay
                  key={`reminders-${s.seat}`}
                  at={toward(at(i), REMINDER_PULL)}
                  width={REMINDER_W}
                >
                  <Reminders items={s.reminders} />
                </BoardOverlay>
              ) : null,
            )}
            {center && (
              <BoardOverlay at={{ x: CENTER, y: CENTER }} width={440}>
                <CenterScaled>{center}</CenterScaled>
              </BoardOverlay>
            )}
          </>
        }
      >
        <BoardLayer name="square">
          <defs>
            <radialGradient id={scrimId}>
              <stop offset="0%" stopColor="#0b0710" stopOpacity={0.72} />
              <stop offset="70%" stopColor="#0b0710" stopOpacity={0.5} />
              <stop offset="100%" stopColor="#0b0710" stopOpacity={0} />
            </radialGradient>
          </defs>
          {plazaDay && plazaNight ? (
            <>
              <image
                href={plazaDay}
                x={CENTER - PLAZA}
                y={CENTER - PLAZA}
                width={PLAZA * 2}
                height={PLAZA * 2}
              />
              <image
                href={plazaNight}
                x={CENTER - PLAZA}
                y={CENTER - PLAZA}
                width={PLAZA * 2}
                height={PLAZA * 2}
                className="transition-opacity duration-1000"
                opacity={night ? 1 : 0}
              />
            </>
          ) : (
            <circle
              cx={CENTER}
              cy={CENTER}
              r={RADIUS + TOKEN / 2}
              fill="currentColor"
              className={cn(
                "transition-[fill-opacity] duration-1000",
                night ? "text-purple-950" : "text-amber-200",
              )}
              fillOpacity={night ? 0.4 : 0.03}
            />
          )}
          {center && <circle cx={CENTER} cy={CENTER} r={250} fill={`url(#${scrimId})`} />}
          {turn !== null &&
            (handUrl ? (
              <g
                className="transition-transform duration-300 ease-out"
                style={{
                  transform: `rotate(${turn}deg)`,
                  transformOrigin: `${CENTER}px ${CENTER}px`,
                  filter: "drop-shadow(0 6px 8px rgba(0,0,0,0.65))",
                }}
              >
                <image
                  href={handUrl}
                  x={CENTER - HAND_W / 2}
                  y={CENTER - HAND_H * 0.94}
                  width={HAND_W}
                  height={HAND_H}
                />
              </g>
            ) : (
              hand && (
                <line
                  x1={CENTER}
                  y1={CENTER}
                  x2={CENTER + (hand.x - CENTER) * 0.72}
                  y2={CENTER + (hand.y - CENTER) * 0.72}
                  stroke="currentColor"
                  strokeWidth={10}
                  strokeLinecap="round"
                  className="text-amber-300 transition-all duration-300"
                />
              )
            ))}
          {pointing &&
            (artUrl("pointer-nomination") ? (
              <Pointer from={pointing.start} to={pointing.tip} />
            ) : (
              <g className="text-sky-300">
                <line
                  x1={pointing.start.x}
                  y1={pointing.start.y}
                  x2={pointing.end.x}
                  y2={pointing.end.y}
                  stroke="currentColor"
                  strokeWidth={9}
                  strokeLinecap="round"
                />
                <polygon points={pointing.head} fill="currentColor" />
              </g>
            ))}
        </BoardLayer>
      </BoardSurface>
    </div>
  );
}

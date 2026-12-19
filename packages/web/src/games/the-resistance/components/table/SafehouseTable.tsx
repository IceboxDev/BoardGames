import { CHARACTERS } from "@boardgames/core/games/the-resistance/characters";
import { PLOT_CARDS } from "@boardgames/core/games/the-resistance/plot-cards";
import type { ResistancePlayerView } from "@boardgames/core/games/the-resistance/types";
import type { ReactNode } from "react";
import { useMediaQuery, WIDE_BOARD_QUERY } from "../../../../hooks/useMediaQuery";
import { cn } from "../../../../lib/cn";
import { type ArtName, artBg, artUrl, plotArt } from "../../art";

// The safehouse table: the seats on an oval rim around the mission board, you
// at the bottom. Fixed geometry — every seat's place comes from the table's
// size alone, never from what's on it, so nothing moves as the game goes.

export interface SeatMarks {
  /** On the team being picked or the team on the table. */
  readonly team: ReadonlySet<number>;
  /** Seats that may be clicked (the leader picking a team). */
  readonly pickable: boolean;
  /** The last counted vote, shown on every seat until the next proposal. */
  readonly votes: readonly boolean[] | null;
}

function Art({ name, className, alt = "" }: { name: ArtName; className?: string; alt?: string }) {
  const url = artUrl(name);
  return url ? <img src={url} alt={alt} className={className} draggable={false} /> : null;
}

/** A token on a seat's rim: the painted piece, or a small chip while it has no image. */
function Mark({
  art,
  title,
  at,
  chip,
  ring,
  children,
}: {
  art: ArtName;
  title: string;
  at: string;
  chip: string;
  ring?: string;
  children: ReactNode;
}) {
  const painted = artUrl(art) !== undefined;
  return (
    <span
      title={title}
      className={cn(
        "absolute flex aspect-square w-[46%] items-center justify-center rounded-full text-xs font-bold text-white",
        !painted && chip,
        ring,
        at,
      )}
    >
      {painted ? <Art name={art} className="size-full object-contain" alt={title} /> : children}
    </span>
  );
}

/** A seat's place on the rim, as % of the table box; seat `me` sits at the bottom. */
function place(seat: number, n: number, me: number, tall: boolean): { left: string; top: string } {
  const offset = me >= 0 ? me : 0;
  const k = (seat - offset + n) % n;
  // Clockwise from the bottom (the viewer), like sitting at the table.
  const angle = Math.PI / 2 + (2 * Math.PI * k) / n;
  const x = 50 + (tall ? 38 : 41) * Math.cos(angle);
  const y = 50 + (tall ? 41 : 38) * Math.sin(angle);
  return { left: `${x}%`, top: `${y}%` };
}

function Seat({
  view,
  seat,
  name,
  picture,
  marks,
  onPick,
  tall,
}: {
  view: ResistancePlayerView;
  tall: boolean;
  seat: number;
  name: string;
  picture: string | undefined;
  marks: SeatMarks;
  onPick?: (seat: number) => void;
}) {
  const s = view.seats[seat];
  const me = seat === view.seat;
  const knownSpy = view.knownSpies.includes(seat) && !me;
  const leader = seat === view.leader && view.phase !== "game-over";
  const onTeam = marks.team.has(seat);
  const vote = marks.votes?.[seat];
  const last = view.record.rounds.at(-1)?.proposals.at(-1);
  const tokens: { art: ArtName; label: string; glyph: string }[] = [];
  if (last?.sergeant === seat)
    tokens.push({ art: "token-sergeant", label: "Sergeant", glyph: "S" });
  if (last?.investigator === seat)
    tokens.push({ art: "token-investigator", label: "Investigator", glyph: "I" });
  if (last?.watch === seat) tokens.push({ art: "token-watch", label: "Watched", glyph: "W" });
  if (view.inquisitor?.holder === seat)
    tokens.push({ art: "token-inquisitor", label: "Inquisitor", glyph: "Q" });
  const speaking = view.floor?.writing === seat;
  const nextUp = !speaking && view.floor?.available && view.floor.speaker === seat;
  const revealed = s?.revealedAs ? CHARACTERS[s.revealedAs].label : null;
  const finalChar = view.record.characters?.[seat];
  const Tag = marks.pickable && onPick ? "button" : "div";

  return (
    <Tag
      type={Tag === "button" ? "button" : undefined}
      onClick={Tag === "button" ? () => onPick?.(seat) : undefined}
      className={cn(
        "absolute flex max-w-36 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5",
        tall ? "w-[21%]" : "w-[14%]",
        Tag === "button" && "cursor-pointer",
      )}
      style={place(seat, view.playerCount, view.seat, tall)}
      aria-pressed={Tag === "button" ? onTeam : undefined}
      aria-label={`${name}${me ? " (you)" : ""}${onTeam ? ", on the team" : ""}`}
    >
      <div className="relative aspect-square w-[66%]">
        {/* The leader's and the team's glows sit behind the rim. */}
        {(leader || onTeam) &&
          (artUrl("glow-team") ? (
            <Art
              name={onTeam ? "glow-team" : "glow-leader"}
              className="pointer-events-none absolute -inset-[36%] size-[172%] max-w-none"
            />
          ) : (
            <div
              className={cn(
                "absolute -inset-[12%] rounded-full",
                onTeam ? "bg-emerald-400/25 shadow-glow-emerald" : "bg-amber-300/20",
              )}
            />
          ))}
        <div
          className={cn(
            "relative size-full overflow-hidden rounded-full border-3 bg-surface-800",
            me ? "border-accent-400" : knownSpy ? "border-rose-500" : "border-transparent",
            marks.pickable && "transition hover:scale-105",
          )}
        >
          {picture ? (
            <img src={picture} alt="" className="size-full object-cover" draggable={false} />
          ) : (
            <span
              className={cn(
                "flex size-full items-center justify-center bg-cover font-display text-xl",
                artUrl("token-back") ? "text-surface-950" : "bg-surface-700 text-fg-primary",
              )}
              style={{ backgroundImage: artBg("token-back") }}
            >
              {name.slice(0, 1)}
            </span>
          )}
        </div>
        {/* The rim's opening is 77% of its width: it frames the portrait, never covers it. */}
        <Art
          name="seat-rim"
          className="pointer-events-none absolute -inset-[15%] size-[130%] max-w-none"
        />
        {leader && (
          <Mark art="leader-badge" title="Leader" at="-top-[22%] -left-[22%]" chip="bg-amber-400">
            ★
          </Mark>
        )}
        {onTeam && (
          <Mark
            art="team-pin"
            title="On the team"
            at="-top-[20%] -right-[26%]"
            chip="bg-emerald-500"
          >
            ◆
          </Mark>
        )}
        {vote !== undefined && (
          <Mark
            art={vote ? "vote-approve" : "vote-reject"}
            title={vote ? "Approved" : "Rejected"}
            at="-bottom-[16%] -right-[22%]"
            chip={vote ? "bg-emerald-600" : "bg-rose-600"}
            ring={vote ? "ring-2 ring-emerald-400" : "ring-2 ring-rose-500"}
          >
            {vote ? "✓" : "✗"}
          </Mark>
        )}
        {s?.submitted && (view.step.kind === "vote" || view.step.kind === "play") && (
          <Mark
            art={view.step.kind === "play" ? "card-back" : "vote-back"}
            title="Done"
            at="-bottom-[16%] -right-[22%]"
            chip="bg-surface-600"
          >
            ✓
          </Mark>
        )}
        {(speaking || nextUp) && (
          <Mark
            art="marker-speaking"
            title={speaking ? "Speaking…" : "Next to speak"}
            at="-bottom-[16%] -left-[24%]"
            chip="bg-surface-900"
            ring={speaking ? "animate-pulse" : "opacity-80"}
          >
            💬
          </Mark>
        )}
      </div>
      <span
        className={cn(
          "relative mt-1.5 max-w-full truncate rounded-ui-md bg-surface-950/80 px-1.5 text-xs font-semibold",
          me ? "text-accent-200" : "text-fg-primary",
        )}
      >
        {name}
      </span>
      {/* Hung under the name, outside the seat's box: what a seat holds never moves it. */}
      <div className="absolute top-full left-1/2 flex w-max max-w-28 -translate-x-1/2 flex-col items-center gap-0.5 pt-0.5">
        {(revealed || finalChar) && (
          <span className="max-w-full truncate rounded-ui-md bg-surface-950/70 px-1 text-2xs text-fg-secondary">
            {revealed ?? (finalChar ? CHARACTERS[finalChar].label : "")}
          </span>
        )}
        {(tokens.length > 0 || (s?.plotCards.length ?? 0) > 0) && (
          <div className="flex flex-wrap justify-center gap-0.5">
            {tokens.map((t) =>
              artUrl(t.art) ? (
                <Art key={t.label} name={t.art} className="size-7" alt={t.label} />
              ) : (
                <span
                  key={t.label}
                  title={t.label}
                  className="rounded-full bg-sky-700 px-1 text-2xs text-white"
                >
                  {t.glyph}
                </span>
              ),
            )}
            {s?.plotCards.map((c) =>
              artUrl(plotArt(c)) ? (
                <Art key={c} name={plotArt(c)} className="h-9 w-6" alt={PLOT_CARDS[c].label} />
              ) : (
                <span
                  key={c}
                  title={PLOT_CARDS[c].label}
                  className="rounded-ui-md bg-amber-700 px-1 text-2xs text-white"
                >
                  {PLOT_CARDS[c].label
                    .split(" ")
                    .map((w) => w[0])
                    .join("")}
                </span>
              ),
            )}
          </div>
        )}
      </div>
    </Tag>
  );
}

export function SafehouseTable({
  view,
  names,
  pictures,
  marks,
  onPick,
  center,
  over,
}: {
  view: ResistancePlayerView;
  names: readonly string[];
  pictures: readonly (string | undefined)[];
  marks: SeatMarks;
  onPick?: (seat: number) => void;
  center: ReactNode;
  /** Laid over the table's middle for a moment (an announcement). */
  over?: ReactNode;
}) {
  // Phones get a portrait oval: the screen is tall, and the seats need the room.
  const tall = !useMediaQuery(WIDE_BOARD_QUERY);
  return (
    <div
      className={cn("relative mx-auto max-h-full w-full", tall ? "aspect-[3/4]" : "aspect-[3/2]")}
      // The table's width follows the screen's height, so the whole oval always shows.
      style={{
        maxWidth: tall
          ? "min(100%, calc((100dvh - 13rem) * 0.75))"
          : "min(100%, calc((100dvh - 9rem) * 1.5))",
      }}
    >
      {/* The oak table: the painting (turned on its side for a phone), or a wood oval in CSS. */}
      <div
        className="absolute inset-[8%_6%] overflow-hidden"
        style={{
          borderRadius: "50%",
          boxShadow: "0 18px 50px rgba(0,0,0,0.6)",
          backgroundImage:
            "radial-gradient(ellipse at 45% 40%, rgba(200,155,94,0.35), transparent 60%), linear-gradient(135deg, #4a3220, #2c1d12)",
        }}
      >
        <Art
          name="table-top"
          className={cn(
            "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 object-fill",
            // The oval is 0.88 × 1.12 table widths on a phone: the turned image swaps the two.
            tall ? "h-[78.6%] w-[127.3%] max-w-none rotate-90" : "size-full",
          )}
        />
        {/* Dimmer towards the rim, so seats and names stand out from the lamp-lit middle. */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse,rgba(10,8,5,0.25)_30%,rgba(10,8,5,0.6))]" />
      </div>
      <div
        className={cn(
          "absolute flex items-center justify-center",
          tall ? "inset-[32%_21%]" : "inset-[24%_22%]",
        )}
      >
        {center}
      </div>
      {Array.from({ length: view.playerCount }, (_, seat) => (
        <Seat
          // biome-ignore lint/suspicious/noArrayIndexKey: seats are positional
          key={seat}
          view={view}
          seat={seat}
          name={names[seat] ?? `Player ${seat + 1}`}
          picture={pictures[seat]}
          marks={marks}
          onPick={onPick}
          tall={tall}
        />
      ))}
      {over}
    </div>
  );
}

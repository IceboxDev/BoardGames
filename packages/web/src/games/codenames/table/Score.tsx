import { TONE_RING, TONE_TEXT } from "../../../components/ui/tones";
import { cn } from "../../../lib/cn";

// The score at a glance — the clue strip's right end below the wide layout
// (where the rail is a sheet away), and the Companion's header. Shared by
// Codenames and Duet, which both count what is still TO FIND: the race a
// player weighs when deciding to take the extra guess or stop.

/**
 * What a pill says beyond its number:
 * - `turn`: that side is playing now (ringed);
 * - `waiting`: the other side in a race, while one plays (dimmed);
 * - `warn`: running out (Duet's last turns, sudden death — amber ring and ink);
 * - `plain`: nothing to say.
 */
export type ScoreEmphasis = "turn" | "waiting" | "warn" | "plain";

export interface ScoreItem {
  key: string | number;
  /** The dot's fill class (a team's `bg-cn-red`). */
  dotClass: string;
  name: string;
  /** The name's ink class. */
  nameClass: string;
  value: number | string;
  emphasis?: ScoreEmphasis;
  /** The full sentence, for the tooltip. */
  title: string;
}

const EMPHASIS: Record<ScoreEmphasis, string> = {
  turn: "ring-1 ring-fg-strong/40",
  waiting: "opacity-80",
  warn: TONE_RING.amber,
  plain: "",
};

export function ScorePill({ item }: { item: ScoreItem }) {
  const emphasis = item.emphasis ?? "plain";
  return (
    <span
      title={item.title}
      className={cn(
        "flex h-6 items-center gap-1.5 rounded-full bg-fill px-2 text-3xs font-black uppercase tracking-pill",
        EMPHASIS[emphasis],
      )}
    >
      <span className={cn("h-2 w-2 rounded-full", item.dotClass)} aria-hidden />
      <span className={emphasis === "warn" ? TONE_TEXT.amber : item.nameClass}>{item.name}</span>
      <span className="text-xs tabular-nums text-fg-strong">{item.value}</span>
    </span>
  );
}

/** The pills in a row, read out under one label ("Agents left to find:"). */
export function ScoreRow({ label, items }: { label: string; items: readonly ScoreItem[] }) {
  return (
    <>
      <span className="sr-only">{label}</span>
      {items.map((item) => (
        <ScorePill key={item.key} item={item} />
      ))}
    </>
  );
}

import type { SevenWondersPlayerView } from "@boardgames/core/games/7-wonders/machine";
import { useEffect, useState } from "react";
import { Button } from "../../../components/ui";

// Rooms: a person whose connection dropped stalls the draft (every pick waits on
// theirs). After 45 s anyone at the table may hand the seat to Scholar; the person
// takes it back at the next turn after they return (core `presence.ts`).

/** A seat's presence, for its rail row and medallion: away, or the AI playing for them. */
export function AwayMark({ view, seat }: { view: SevenWondersPlayerView; seat: number }) {
  const p = view.presence;
  if (!p) return null;
  const standIn = p.standIns.includes(seat);
  const away = p.away.some((a) => a.seat === seat);
  if (!standIn && !away) return null;
  return (
    <span
      role="img"
      aria-label={standIn ? "The AI is playing this seat" : "Disconnected"}
      title={
        standIn
          ? away
            ? "Disconnected: Scholar is playing this seat until they return"
            : "Back: the seat is theirs again from the next turn"
          : "Disconnected"
      }
      className={
        standIn
          ? "shrink-0 rounded-full bg-sky-500/20 px-1 text-3xs font-bold text-sky-200 ring-1 ring-sky-400/40"
          : "shrink-0 rounded-full bg-fill-strong px-1 text-3xs font-bold text-fg-secondary ring-1 ring-line-strong"
      }
    >
      {standIn ? "AI" : "Away"}
    </span>
  );
}

/** A clock that ticks once a second while `on`. */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}

/**
 * One button per dropped person: counting down, then "Hand X to the AI". Shown only to
 * a person at the table (never to the dropped seat, a stand-in's seat or a spectator).
 */
export function HandOverButtons({
  view,
  myIndex,
  names,
  onHandOver,
}: {
  view: SevenWondersPlayerView;
  myIndex: number;
  names: readonly string[];
  onHandOver: (seat: number) => void;
}) {
  const p = view.presence;
  const waiting =
    p && view.me && !p.standIns.includes(myIndex)
      ? p.away.filter((a) => a.seat !== myIndex && a.handoverAt !== null)
      : [];
  const now = useNow(waiting.length > 0);
  if (waiting.length === 0) return null;
  return (
    <div className="flex items-center justify-center gap-2">
      {waiting.map(({ seat, handoverAt }) => {
        const left = Math.ceil(((handoverAt ?? 0) - now) / 1000);
        return (
          <Button
            key={seat}
            variant="tinted"
            tone="sky"
            size="xs"
            disabled={left > 0}
            onClick={() => onHandOver(seat)}
            title={
              left > 0
                ? `${names[seat]} dropped out. If they aren't back in ${left} s, the AI can play for them`
                : `Let Scholar play for ${names[seat]} until they come back`
            }
          >
            {left > 0 ? `${names[seat]} away · ${left} s` : `Hand ${names[seat]} to the AI`}
          </Button>
        );
      })}
    </div>
  );
}

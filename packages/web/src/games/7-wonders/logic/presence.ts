import type { SevenWondersPlayerView } from "@boardgames/core/games/7-wonders/machine";

// Room presence and turn cues, as words (the parts are in `components/Presence.tsx`).

/** For the person whose seat the AI holds: why the hand is not theirs right now. */
export function standInNotice(view: SevenWondersPlayerView, myIndex: number): string | null {
  const p = view.presence;
  if (!p || !p.standIns.includes(myIndex)) return null;
  return p.reclaiming
    ? "Welcome back — the AI finishes this turn, then the seat is yours again."
    : "The AI is playing your seat.";
}

/** What the table is waiting on this seat for, as a tab title; null when nothing is. */
export function turnAlertLabel(
  view: SevenWondersPlayerView,
  myIndex: number,
  canPick: boolean,
  hasMoves: boolean,
): string | null {
  if (!view.me || view.presence?.standIns.includes(myIndex)) return null;
  if (view.phase === "choosing-sides") return hasMoves ? "Choose your side" : null;
  if (view.phase === "pending") return hasMoves ? "Your choice" : null;
  return canPick && hasMoves ? "Your pick" : null;
}

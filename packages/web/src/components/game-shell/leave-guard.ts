// What leaving a game means, decided in one place for every game.
//
// A SOLO game in progress is never ended by navigation. Going anywhere off it
// — Back, the top nav, a link — first asks (`LeaveGameDialog`): keep playing,
// leave it for now (the server holds it: bound to this page's socket while the
// game's menu is open, parked `SOLO_RECONNECT_GRACE_MS` once the socket
// closes; the menu shows it "In progress" and Singleplayer opens it again), or
// end it. A ROOM seat (lobby or game) asks before leaving the game's pages,
// since leaving gives the seat up. A finished game leaves without asking.

/** The history-state flag on a solo game's entry (`useSoloGameHistory`). */
export const IN_GAME_STATE = "soloGame";

export function isInGameState(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as Record<string, unknown>)[IN_GAME_STATE] === true
  );
}

/** How long the server keeps a solo game nobody is connected to — the dialog's promise. */
export const SOLO_KEPT_MINUTES = 10;

interface Place {
  readonly pathname: string;
  readonly state: unknown;
}

export interface LeaveFacts {
  readonly slug: string;
  /** A solo game is on and not over. */
  readonly soloLive: boolean;
  /** This page holds a room seat (lobby or game). */
  readonly roomHeld: boolean;
  /** The room's game has finished. */
  readonly roomFinished: boolean;
}

export type LeaveKind = "solo" | "room";

function within(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/** Whether going from `current` to `next` needs the player's say, and which question. */
export function leaveKind(facts: LeaveFacts, current: Place, next: Place): LeaveKind | null {
  const root = `/play/${facts.slug}`;
  if (facts.soloLive) {
    const solo = `${root}/solo`;
    // Off the solo pages, or Back from the game onto its setup screen (the
    // entry below it, on the same URL).
    if (!within(next.pathname, solo)) return "solo";
    if (
      next.pathname === current.pathname &&
      isInGameState(current.state) &&
      !isInGameState(next.state)
    )
      return "solo";
    return null;
  }
  if (facts.roomHeld && !facts.roomFinished && !within(next.pathname, root)) return "room";
  return null;
}

/** Leaving for now from the setup-screen entry goes on to the menu, not the setup screen. */
export function leavesToSetup(current: Place, next: Place): boolean {
  return next.pathname === current.pathname && isInGameState(current.state);
}

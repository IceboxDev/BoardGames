import { useCallback, useMemo, useState } from "react";
import type { MoveNav } from "../components/game-layout/move-nav";
import type { ViewFrame } from "../lib/ws-client";

// ── Live look-back ───────────────────────────────────────────────────────
//
// Every live game can step back through what it has shown this player: the
// shell keeps each DISTINCT view the server sent (a frame whose view equals
// the one before — a timer, a presence change, "AI thinking" — adds no step),
// and `useSessionFlow` hands a past one to the game in place of the live one
// while the player looks back. The views are the player's own, so nothing
// they could not already see is ever shown.
//
// The history starts with this page's first frame of the session: after a
// reload or a resumed game it begins at the resume.

/** Views kept per game; the oldest go first past it. */
export const LOOK_BACK_CAP = 600;

export interface LookBack {
  readonly nav: MoveNav;
  /** True while an earlier position is on screen. */
  readonly lookingBack: boolean;
  /** The view on screen while looking back; null when live. */
  readonly pastView: unknown;
}

// One serialisation per frame object, however often the history is rebuilt.
const KEYS = new WeakMap<object, string>();
function keyOf(frame: ViewFrame): string {
  const cached = KEYS.get(frame);
  if (cached !== undefined) return cached;
  let key: string;
  try {
    key = JSON.stringify(frame.view) ?? "";
  } catch {
    key = String(Math.random());
  }
  KEYS.set(frame, key);
  return key;
}

/** The session's distinct views, in order (a repeat of the last adds nothing). */
export function sessionViews(frames: readonly ViewFrame[], sessionId: string | null): unknown[] {
  if (sessionId === null) return [];
  const views: unknown[] = [];
  let last: string | null = null;
  for (const f of frames) {
    if (f.sessionId !== sessionId || f.view === null || f.view === undefined) continue;
    const key = keyOf(f);
    if (key === last) continue;
    last = key;
    views.push(f.view);
  }
  return views.length > LOOK_BACK_CAP ? views.slice(-LOOK_BACK_CAP) : views;
}

export function useLookBack(sessionId: string | null, frames: readonly ViewFrame[]): LookBack {
  const views = useMemo(() => sessionViews(frames, sessionId), [frames, sessionId]);
  // The position on screen, tied to its session; null = live (the newest view).
  // `seen` = the newest position when the player stepped back: anything past
  // it arrived while they were looking away.
  const [shown, setShown] = useState<{ sessionId: string; index: number; seen: number } | null>(
    null,
  );
  const count = Math.max(0, views.length - 1);
  const looking =
    shown !== null && shown.sessionId === sessionId ? Math.min(shown.index, count) : null;
  const index = looking ?? count;

  const go = useCallback(
    (i: number) => {
      const target = Math.min(count, Math.max(0, i));
      setShown((prev) =>
        target >= count || sessionId === null
          ? null
          : {
              sessionId,
              index: target,
              seen: prev !== null && prev.sessionId === sessionId ? prev.seen : count,
            },
      );
    },
    [count, sessionId],
  );
  const step = useCallback((by: 1 | -1) => go(index + by), [go, index]);

  const unseen = looking !== null && shown !== null && count > shown.seen;
  const nav = useMemo<MoveNav>(
    () => ({ index, count, go, step, live: looking === null, unseen, disabled: count === 0 }),
    [index, count, go, step, looking, unseen],
  );

  return {
    nav,
    lookingBack: looking !== null,
    pastView: looking === null ? null : views[looking],
  };
}

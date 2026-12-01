// ── MoveNav ──────────────────────────────────────────────────────────────
//
// The one contract every way of moving through a game's positions adapts to,
// so the phone bar's ‹ › (and ←/→ on a keyboard) work the same everywhere:
// a live game looking back at what it showed, a chess review, a Connect 4
// analysis, a match-history replay. `index` is the position on screen, from
// 0 (the first) to `count` (the last); a source with nothing to step through
// is `count: 0`.

export interface MoveNav {
  /** The position on screen, 0..count. */
  readonly index: number;
  /** The last position's index (the number of steps). */
  readonly count: number;
  readonly step: (by: 1 | -1) => void;
  readonly go: (index: number) => void;
  /** Live games: false while the player looks back at an earlier position. */
  readonly live?: boolean;
  /**
   * Live games: the game went on while the player looked back — a position
   * arrived they haven't seen. The bar marks › with a dot only then.
   */
  readonly unseen?: boolean;
  /** Replays: autoplay running. With `togglePlay`, the review bar's ▶ works. */
  readonly playing?: boolean;
  readonly togglePlay?: () => void;
  /** Stepping is off for now (a practice drill, an analysis still loading). */
  readonly disabled?: boolean;
}

/** A source with nothing to step through: the bar's ‹ › stay, disabled. */
export const NO_MOVE_NAV: MoveNav = {
  index: 0,
  count: 0,
  step: () => {},
  go: () => {},
  disabled: true,
};

/** `useReplayPlayback`'s shape (components/replay) as a MoveNav. */
export function playbackNav(p: {
  readonly stepIndex: number;
  readonly stepCount: number;
  readonly playing: boolean;
  readonly play: () => void;
  readonly stop: () => void;
  readonly goTo: (i: number) => void;
}): MoveNav {
  const last = Math.max(0, p.stepCount - 1);
  return {
    index: p.stepIndex,
    count: last,
    step: (by) => p.goTo(Math.min(last, Math.max(0, p.stepIndex + by))),
    go: (i) => p.goTo(Math.min(last, Math.max(0, i))),
    playing: p.playing,
    togglePlay: p.playing ? p.stop : p.play,
  };
}

/** A plain index over `count + 1` positions (turns, rounds) as a MoveNav. */
export function indexNav(index: number, count: number, set: (i: number) => void): MoveNav {
  const clamp = (i: number) => Math.min(count, Math.max(0, i));
  return {
    index,
    count,
    step: (by) => set(clamp(index + by)),
    go: (i) => set(clamp(i)),
    disabled: count === 0,
  };
}

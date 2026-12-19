/**
 * What the trainer is waiting for while it opens, as one line and a share of
 * the way: the lichess connection, the list of your trees, your tree for the
 * colour on screen (asked → downloading, in MB → read), a first build, then
 * your review schedule. The other colour's tree loads after this one and
 * never holds the screen up.
 */

type Color = "w" | "b";

/** One colour's stored tree on its way (`useColourTrees`). */
export interface TreeLoad {
  /**
   * none: nothing stored yet · queued: waits for the other colour's ·
   * waiting: asked, no answer yet · downloading · reading: parsing it ·
   * ready · failed.
   */
  readonly stage: "none" | "queued" | "waiting" | "downloading" | "reading" | "ready" | "failed";
  /** Bytes of the answer so far. */
  readonly received: number;
  /** The stored tree's size in bytes, 0 when unknown. */
  readonly total: number;
  /** When the first byte arrived, and the latest (ms). */
  readonly startedAt: number | null;
  readonly at: number | null;
  /** Failed attempts so far (the query tries again by itself before giving up). */
  readonly failures: number;
}

export interface TrainerLoad {
  /** Checking the lichess connection (or finishing a sign-in). */
  readonly link: boolean;
  /** Finding your trees. */
  readonly list: boolean;
  readonly trees: Record<Color, TreeLoad>;
  readonly retry: (color: Color) => void;
}

export const NO_TREE_LOAD: TreeLoad = {
  stage: "none",
  received: 0,
  total: 0,
  startedAt: null,
  at: null,
  failures: 0,
};

export interface LoadStatus {
  /** What is happening, in words ("Downloading your White tree"). */
  readonly line: string;
  /** Its numbers, when there are any ("2.1 of 7.3 MB · about 3 s"). */
  readonly detail: string | null;
  /** The same for a narrow screen. */
  readonly short: string;
  /** How far along the whole opening is, 0–1. */
  readonly fraction: number;
  readonly failed: boolean;
}

const NAME: Record<Color, string> = { w: "White", b: "Black" };

export const mb = (bytes: number): string => (bytes / 1e6).toFixed(1);

/** Time left at the pace so far; null until there is a pace worth quoting. */
export function timeLeft(t: TreeLoad): string | null {
  if (t.startedAt === null || t.at === null || t.total <= 0) return null;
  const spent = t.at - t.startedAt;
  // The answer runs a little past the tree itself: no countdown in the last stretch.
  if (spent < 600 || t.received < t.total * 0.05 || t.received >= t.total * 0.97) return null;
  const left = ((t.total - t.received) / t.received) * spent;
  if (left <= 0) return null;
  const s = Math.ceil(left / 1000);
  return s < 90 ? `about ${s} s` : `about ${Math.round(s / 60)} min`;
}

export function loadStatus({
  load,
  color,
  building,
  scheduleLoading,
}: {
  load: TrainerLoad;
  color: Color;
  /** A tree is on its way for this colour but not here yet (first build). */
  building: boolean;
  scheduleLoading: boolean;
}): LoadStatus | null {
  const name = NAME[color];
  if (load.link)
    return {
      line: "Checking your lichess connection…",
      detail: null,
      short: "Connecting…",
      fraction: 0.03,
      failed: false,
    };
  if (load.list)
    return {
      line: "Finding your opening trees…",
      detail: null,
      short: "Finding your trees…",
      fraction: 0.08,
      failed: false,
    };
  const t = load.trees[color];
  const size = t.total > 0 ? `${mb(t.total)} MB` : null;
  const again = t.failures > 0;
  switch (t.stage) {
    case "failed":
      return {
        line: `Couldn't download your ${name} tree`,
        detail: null,
        short: "Failed",
        fraction: t.total > 0 ? 0.15 + 0.7 * Math.min(1, t.received / t.total) : 0.12,
        failed: true,
      };
    case "queued":
    case "waiting":
      return {
        line: again
          ? `The download stopped · asking again for your ${name} tree…`
          : `Asking for your ${name} tree…`,
        detail: size,
        short: again ? "Trying again…" : `${name} tree…`,
        fraction: 0.12,
        failed: false,
      };
    case "downloading": {
      const so =
        t.total > 0
          ? `${mb(Math.min(t.received, t.total))} of ${mb(t.total)} MB`
          : `${mb(t.received)} MB`;
      const left = timeLeft(t);
      return {
        line: again ? `Downloading your ${name} tree again` : `Downloading your ${name} tree`,
        detail: left ? `${so} · ${left}` : so,
        short:
          t.total > 0
            ? `${name} · ${mb(Math.min(t.received, t.total))}/${mb(t.total)} MB`
            : `${name} · ${mb(t.received)} MB`,
        fraction: t.total > 0 ? 0.15 + 0.7 * Math.min(1, t.received / t.total) : 0.5,
        failed: false,
      };
    }
    case "reading":
      return {
        line: `Reading your ${name} tree…`,
        detail: size,
        short: `Reading ${name}…`,
        fraction: 0.88,
        failed: false,
      };
    default:
      break;
  }
  if (building)
    return {
      line: `Getting your ${name} tree ready…`,
      detail: null,
      short: `${name} tree…`,
      fraction: 0.9,
      failed: false,
    };
  if (scheduleLoading)
    return {
      line: "Loading your review schedule…",
      detail: null,
      short: "Your schedule…",
      fraction: 0.95,
      failed: false,
    };
  return null;
}

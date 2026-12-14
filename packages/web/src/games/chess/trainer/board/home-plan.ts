/**
 * What the trainer's Home suggests, folder by folder. A folder is always
 * studied whole, so a folder has a state, never a count of moves to do:
 *
 *   due        a move of yours there is due: the folder comes back whole
 *   updated    you've studied it, and new moves of yours have landed in it
 *   new        nothing in it studied yet
 *   resting    studied, nothing due yet (it comes back on its own)
 *   analysing  nothing learnable yet; the farm is still working on it
 *   waiting    nothing learnable, and nothing on the farm (needs your move)
 *
 * The suggestions: due folders first (most overdue moves first), then the
 * folders to learn, ranked by how often you'll meet them. A folder the farm
 * may still add to goes after every finished one (`settled`): studying a
 * folder and then seeing it come back "updated" for one new line is what the
 * order avoids.
 */
import {
  analysedComplete,
  type Learning,
  learnable,
  stillComing,
} from "@boardgames/core/games/chess/trainer/drill";
import type { TrainerFolder } from "@boardgames/core/games/chess/trainer/folders";
import { type Placed, splitName } from "./folder-tree";

export type FolderState = "due" | "updated" | "new" | "resting" | "analysing" | "waiting";

export interface HomeFolder {
  readonly placed: Placed;
  readonly l: Learning;
  /** Lichess games playing the folder's entering move, when known. */
  readonly games: number | null;
}

export function stateOf(l: Learning): FolderState {
  if (learnable(l) === 0) return stillComing(l) > 0 ? "analysing" : "waiting";
  if (l.due > 0) return "due";
  const started = l.learnt + l.learning > 0;
  if (l.fresh > 0) return started ? "updated" : "new";
  return "resting";
}

/** Nothing more will be added here: every position analysed, extensions too. */
export const settled = (l: Learning): boolean => analysedComplete(l);

const weight = (f: HomeFolder) => f.games ?? learnable(f.l);

/** The folders worth studying now, best first (see the file's header). */
export function suggestions(folders: readonly HomeFolder[]): HomeFolder[] {
  const due = folders
    .filter((f) => stateOf(f.l) === "due")
    .sort((a, b) => b.l.due - a.l.due || weight(b) - weight(a));
  const learn = folders
    .filter((f) => {
      const s = stateOf(f.l);
      return s === "updated" || s === "new";
    })
    .sort(
      (a, b) =>
        Number(settled(b.l)) - Number(settled(a.l)) ||
        // A folder you've started comes before an untouched one of the same standing.
        Number(stateOf(b.l) === "updated") - Number(stateOf(a.l) === "updated") ||
        weight(b) - weight(a),
    );
  return [...due, ...learn];
}

/** "Main Line", "Exchange" and the like say nothing alone: they lead with the nearest named folder above. */
const GENERIC = new Set([
  "Main Line",
  "Normal",
  "Exchange",
  "Classical",
  "Retreat",
  "Advance",
  "Knight Line",
]);

/** Said in brackets, these add nothing: the line simply goes on. */
const FILLER = new Set(["Main Line", "Normal"]);

/** A name from the lichess opening list (no note, or a note quoting lichess), not one looked up or coined. */
const official = (f: TrainerFolder): boolean =>
  !f.note || f.note.startsWith("lichess") || f.note.startsWith("A transposition");

const labelOf = (f: TrainerFolder): string => splitName(f.name).label;

/** The folder's line from the start, and where in it the nearest official name stands (-1: none). */
function anchor(p: Placed): { path: readonly TrainerFolder[]; at: number } {
  const path = [...p.parents, p.folder];
  let at = path.length - 1;
  while (
    at >= 0 &&
    !(official(path[at] as TrainerFolder) && !GENERIC.has(labelOf(path[at] as TrainerFolder)))
  )
    at--;
  return { path, at };
}

/**
 * A folder's name as Home shows it: the nearest official opening name on its
 * line (going as far up as it takes), then the opponent's continuations since
 * in brackets — "Averbakh (Castles)" rather than a bare "Castles", which a
 * dozen folders share. A folder with an official name of its own is just that.
 */
export function displayName(p: Placed, color: "w" | "b"): string {
  const { path, at } = anchor(p);
  if (at < 0) return labelOf(p.folder);
  // Black's moves carry the ellipsis ("7…O-O"): the opponent's when you're White.
  const theirs = (f: TrainerFolder) => splitName(f.name).move.includes("…") === (color === "w");
  const after = path
    .slice(at + 1)
    .filter(theirs)
    .map(labelOf)
    .filter((l) => !FILLER.has(l));
  const base = labelOf(path[at] as TrainerFolder);
  return after.length > 0 ? `${base} (${after.join(", ")})` : base;
}

/** Where a folder sits, for telling same-named folders apart: the next named folder above its name's. */
export function placeOf(p: Placed): string | null {
  const { path, at } = anchor(p);
  if (at < 1) return null;
  const base = labelOf(path[at] as TrainerFolder);
  const up = path
    .slice(0, at)
    .reverse()
    .find((f) => official(f) && !GENERIC.has(labelOf(f)) && !base.startsWith(labelOf(f)));
  return up ? labelOf(up) : null;
}

/** The moves into the folder, as the folder names spell them: "1.e4 › 1…e5 › 2.Nf3". */
export function lineOf(p: Placed): string {
  return [...p.parents, p.folder].map((f) => splitName(f.name).move).join(" › ");
}

/** Folders under one parent with at most this many deepest folders make one shelf. */
const SHELF_MAX = 30;

export interface Shelf {
  readonly id: string;
  readonly name: string;
  readonly folders: readonly HomeFolder[];
}

/**
 * The deepest folders gathered by opening: each goes under its highest folder
 * holding no more than `SHELF_MAX` of them (the Ruy Lopez, the Philidor, the
 * Caro-Kann), biggest shelves first. Folders that would sit alone gather in
 * one shelf of their own.
 */
export function shelves(folders: readonly HomeFolder[], otherName: string): Shelf[] {
  const count = new Map<TrainerFolder, number>();
  for (const f of folders)
    for (const up of f.placed.parents) count.set(up, (count.get(up) ?? 0) + 1);
  const groups = new Map<TrainerFolder | null, HomeFolder[]>();
  for (const f of folders) {
    // The highest folder small enough; of a chain holding the same folders
    // (2…Nc6 Normal › 3.Bb5 Ruy Lopez), the deepest named one.
    const ups = f.placed.parents;
    const first = ups.findIndex((up) => (count.get(up) ?? 0) <= SHELF_MAX);
    const same =
      first < 0
        ? []
        : ups.slice(first).filter((up) => count.get(up) === count.get(ups[first] as TrainerFolder));
    const home =
      same.filter((up) => !GENERIC.has(splitName(up.name).label)).at(-1) ?? same.at(-1) ?? null;
    const key = home && (count.get(home) ?? 0) > 1 ? home : null;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const size = (fs: readonly HomeFolder[]) => fs.reduce((t, f) => t + learnable(f.l), 0);
  const byWeight = (fs: readonly HomeFolder[]) => [...fs].sort((a, b) => weight(b) - weight(a));
  const named = [...groups.entries()]
    .flatMap(([home, fs]) =>
      home ? [{ id: home.id, name: splitName(home.name).label, folders: byWeight(fs) }] : [],
    )
    .sort((a, b) => size(b.folders) - size(a.folders));
  const rest = groups.get(null) ?? [];
  return rest.length > 0
    ? [...named, { id: "other", name: otherName, folders: byWeight(rest) }]
    : named;
}

// ── Back from the farm ───────────────────────────────────────────────

export interface QueuePlace {
  readonly status: "queued" | "running";
  /** Jobs the farm takes before it. */
  readonly ahead: number;
  /** A running search: seconds since a lane took it (unknown from an older server). */
  readonly runningSeconds?: number;
}

/**
 * How long a folder still waits on the farm.
 * - `eta`: every position it waits on is queued, or running for less than an
 *   average job — `seconds` until the last of them is in, at the earliest.
 * - `long`: at least one is a search already running longer than an average
 *   job. Such a search (nearly always a decided position) may end in an hour or
 *   take weeks, so there is no estimate, only how long it has run.
 */
export type FarmWait =
  | { readonly kind: "eta"; readonly seconds: number }
  | { readonly kind: "long"; readonly searches: number; readonly runningSeconds: number };

/**
 * The wait for a folder's `waiting` positions, from where they stand at the
 * farm (`places`), its busy lanes (`lanes`, of which `longLanes` hold a search
 * past the average job) and the average job's seconds.
 *
 * A running search is done in what's left of an average job (half of one when
 * its start is unknown). A queued one waits for its place in the line, worked
 * through a job at a time by the lanes that are not held by long searches. A
 * position the farm holds no job for is left out (its result is in, waiting
 * for the next rebuild). Null when there is no rate to go by (no lane running,
 * no finished job yet) or nothing left to wait on. The farm adds positions as
 * it goes (a finished one queues what follows it), so an `eta` is a lower bound.
 */
export function farmWait(
  waiting: readonly { fen: string }[],
  places: Readonly<Record<string, QueuePlace>>,
  lanes: number,
  longLanes: number,
  avgSeconds: number | null,
): FarmWait | null {
  if (!avgSeconds || lanes === 0) return null;
  const free = Math.max(1, lanes - longLanes);
  let eta: number | null = null;
  let long = 0;
  let longest = 0;
  for (const w of waiting) {
    const place = places[w.fen];
    if (!place) continue;
    if (place.status === "running") {
      const ran = place.runningSeconds;
      if (ran !== undefined && ran > avgSeconds) {
        long++;
        longest = Math.max(longest, ran);
        continue;
      }
      const left = ran === undefined ? avgSeconds / 2 : avgSeconds - ran;
      eta = Math.max(eta ?? 0, left);
    } else {
      const t = avgSeconds / 2 + (Math.floor(place.ahead / free) + 1) * avgSeconds;
      eta = Math.max(eta ?? 0, t);
    }
  }
  if (long > 0) return { kind: "long", searches: long, runningSeconds: longest };
  return eta === null ? null : { kind: "eta", seconds: eta };
}

/** Soonest first; the folders held by a long search last, the shortest-running of them first. */
export function byFarmWait(a: FarmWait, b: FarmWait): number {
  if (a.kind !== b.kind) return a.kind === "eta" ? -1 : 1;
  return a.kind === "eta"
    ? a.seconds - (b as Extract<FarmWait, { kind: "eta" }>).seconds
    : a.runningSeconds - (b as Extract<FarmWait, { kind: "long" }>).runningSeconds;
}

/** "40 min", "3 h", "2 days". */
export function spanText(seconds: number): string {
  const h = seconds / 3600;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 36) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} days`;
}

/** "about 40 min", "about 3 h", "about 2 days". */
export function aboutTime(seconds: number): string {
  return `about ${spanText(seconds)}`;
}

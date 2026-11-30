// Quiz Capture, music round: pure song logic — identity, votes, pass alignment, strict scoring.
// No I/O and no models; the server's reveal pipeline and the eval share it.

export interface SongAnswer {
  title: string;
  artist?: string;
  searched?: boolean;
  sources?: { title: string; uri: string }[];
}

// ── Identity ─────────────────────────────────────────────────────────────

/** Lower case, no "(Remastered 2011)" / " - Live" / "feat. X", no punctuation, no leading "the". */
export function normTitle(t: string | null | undefined): string {
  return String(t ?? "")
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/\s[-–—]\s.*$/, " ")
    .replace(/\b(feat|ft|featuring)\b.*$/, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/^the\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

const ARTIST_FILLER = new Set([
  "the",
  "and",
  "feat",
  "ft",
  "featuring",
  "with",
  "band",
  "revolution",
  "his",
  "her",
  "orchestra",
]);

/** The words that name an artist ("Lady Gaga & Bruno Mars" → lady, gaga, bruno, mars). */
export function artistWords(a: string | null | undefined): Set<string> {
  return new Set(
    String(a ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !ARTIST_FILLER.has(w)),
  );
}

/**
 * Same song: equal normalised title AND the artists share a word (or one side names none).
 * "Forever Young — Alphaville" and "Forever Young — Rod Stewart" are different songs.
 */
export function sameSong(
  a: SongAnswer | null | undefined,
  b: SongAnswer | null | undefined,
): boolean {
  if (!a?.title || !b?.title) return false;
  if (normTitle(a.title) !== normTitle(b.title)) return false;
  const A = artistWords(a.artist);
  const B = artistWords(b.artist);
  if (!A.size || !B.size) return true;
  for (const w of A) if (B.has(w)) return true;
  return false;
}

export const isAnswer = (a: SongAnswer | null | undefined): a is SongAnswer =>
  Boolean(a && typeof a.title === "string" && normTitle(a.title) && a.title !== "?");

// ── Votes ────────────────────────────────────────────────────────────────

export interface Vote {
  source: string;
  weight: number;
  title: string;
  artist: string;
  searched: boolean;
  sources: { title: string; uri: string }[];
}
export interface TallyEntry {
  answer: { title: string; artist: string };
  weight: number;
  votes: Vote[];
}
export interface TallyLeader extends TallyEntry {
  /** The leader's share of all vote weight: agreement between sources, not a calibrated probability. */
  share: number;
  /** Distinct kinds of source behind the leader ("take", "slot", "check"). */
  independent: number;
}

/** Candidate songs with every vote kept, so a run file shows exactly why a slot got its answer. */
export class Tally {
  entries: TallyEntry[] = [];

  add(answer: SongAnswer | null | undefined, weight: number, source: string): TallyEntry | null {
    if (!isAnswer(answer) || !(weight > 0)) return null;
    let e = this.entries.find((x) => sameSong(x.answer, answer));
    if (!e) {
      e = { answer: { title: answer.title, artist: answer.artist ?? "" }, weight: 0, votes: [] };
      this.entries.push(e);
    }
    if (!e.answer.artist && answer.artist) e.answer.artist = answer.artist;
    e.weight += weight;
    e.votes.push({
      source,
      weight,
      title: answer.title,
      artist: answer.artist ?? "",
      searched: Boolean(answer.searched),
      sources: answer.sources ?? [],
    });
    return e;
  }

  ranked(): TallyEntry[] {
    return [...this.entries].sort((x, y) => y.weight - x.weight || y.votes.length - x.votes.length);
  }

  total(): number {
    return this.entries.reduce((s, e) => s + e.weight, 0);
  }

  leader(): TallyLeader | null {
    const r = this.ranked();
    const top = r[0];
    if (!top) return null;
    const total = this.total();
    return {
      ...top,
      share: total ? top.weight / total : 0,
      independent: new Set(top.votes.map((v) => v.source.split(":")[0])).size,
    };
  }
}

// ── Lyric overlap: a model-free signal for "the same clip heard twice" ───

const STOP = new Set(
  "the and you your that this with for but are was all can just when what they she her him his its it's i'm don't know like baby yeah ooh oh".split(
    " ",
  ),
);
export function lyricWords(t: string | null | undefined): Set<string> {
  return new Set(
    String(t ?? "")
      .toLowerCase()
      .replace(/\(\?\)/g, " ")
      .replace(/[^a-z' ]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}
/** Share of the smaller word set found in the other; 0 when either side has fewer than 4 words. */
export function lyricOverlap(a: string | null | undefined, b: string | null | undefined): number {
  const A = lyricWords(a);
  const B = lyricWords(b);
  if (A.size < 4 || B.size < 4) return 0;
  let k = 0;
  for (const w of A) if (B.has(w)) k++;
  return k / Math.min(A.size, B.size);
}

// ── Pass alignment ───────────────────────────────────────────────────────

export interface AlignTake {
  start: number;
  end: number;
  id?: SongAnswer | null;
  heardText?: string;
}
export const OVERLAP_MATCH = 0.4;
export function takesMatch(x: AlignTake, y: AlignTake): boolean {
  if (x.id && y.id && sameSong(x.id, y.id)) return true;
  return lyricOverlap(x.heardText, y.heardText) >= OVERLAP_MATCH;
}

/** Needleman–Wunsch (match +2, mismatch −1, gap −1.5): "same slot, takes disagree" beats two gaps. */
export function align<T>(
  A: T[],
  B: T[],
  match: (x: T, y: T) => boolean,
): { score: number; cols: T[][] } {
  const m = A.length;
  const q = B.length;
  const S = Array.from({ length: m + 1 }, () => new Float64Array(q + 1));
  const at = (i: number, j: number): number => S[i]?.[j] ?? 0;
  const put = (i: number, j: number, v: number) => {
    const row = S[i];
    if (row) row[j] = v;
  };
  for (let i = 1; i <= m; i++) put(i, 0, -1.5 * i);
  for (let j = 1; j <= q; j++) put(0, j, -1.5 * j);
  const sub = (i: number, j: number) => (match(A[i - 1] as T, B[j - 1] as T) ? 2 : -1);
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= q; j++)
      put(i, j, Math.max(at(i - 1, j - 1) + sub(i, j), at(i - 1, j) - 1.5, at(i, j - 1) - 1.5));
  const cols: T[][] = [];
  let i = m;
  let j = q;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && at(i, j) === at(i - 1, j - 1) + sub(i, j)) {
      cols.push([A[i - 1] as T, B[j - 1] as T]);
      i--;
      j--;
    } else if (i > 0 && at(i, j) === at(i - 1, j) - 1.5) {
      cols.push([A[i - 1] as T]);
      i--;
    } else {
      cols.push([B[j - 1] as T]);
      j--;
    }
  }
  return { score: at(m, q), cols: cols.reverse() };
}

/** Takes → slots (one column per song), with the structural facts a run should report. */
export function slotsFromTakes<T extends AlignTake>(
  takes: T[],
  n: number,
  match: (x: T, y: T) => boolean = takesMatch,
): { slots: T[][]; split: number | null; notes: string[] } {
  const X = [...takes].sort((x, y) => x.start - y.start);
  const notes: string[] = [];
  let slots: T[][];
  let split: number | null = null;
  if (X.length >= Math.round(n * 1.5)) {
    let best: { score: number; cols: T[][]; split: number } | null = null;
    const lo = Math.max(2, Math.floor(X.length / 2) - 4);
    const hi = Math.min(X.length - 2, Math.ceil(X.length / 2) + 4);
    for (let s = lo; s <= hi; s++) {
      const a = align(X.slice(0, s), X.slice(s), match);
      if (!best || a.score > best.score) best = { ...a, split: s };
    }
    slots = best ? best.cols : X.map((t) => [t]);
    split = best?.split ?? null;
  } else {
    slots = X.map((t) => [t]);
    notes.push(`only ${X.length} takes for ${n} songs: treated as a single pass`);
  }
  if (slots.length > n) {
    const weight = (c: T[]) => {
      const first = c[0] as T;
      return (
        (c.length === 2 ? 10 : 0) + (first.id ? 1 : 0) + Math.min(1, (first.end - first.start) / 30)
      );
    };
    const drop = new Set(
      [...slots].sort((x, y) => weight(x) - weight(y)).slice(0, slots.length - n),
    );
    notes.push(
      `${slots.length} aligned slots for ${n} songs: dropped ${drop.size} single-take slot(s) at ${[
        ...drop,
      ]
        .map((c) => `${Math.round((c[0] as T).start)} s`)
        .join(", ")} — later songs may be renumbered`,
    );
    slots = slots.filter((c) => !drop.has(c));
  }
  if (slots.length < n)
    notes.push(
      `${slots.length} slots for ${n} songs: slots ${slots.length + 1}–${n} stay empty, and a missing song in the middle shifts every later number`,
    );
  return { slots, split, notes };
}

// ── Strict scoring against a truth list ("Title — Artist") ───────────────

export function parseTruth(s: string): { title: string; artist: string } {
  const [title = "", ...rest] = String(s).split(" — ");
  return { title: title.trim(), artist: rest.join(" — ").trim() };
}
export interface ScoredRow {
  n: number;
  want: { title: string; artist: string };
  got: { title: string; artist?: string; confidence?: number | null } | null;
  ok: boolean;
  titleOk: boolean;
}
/** Title equal after normalising AND a shared artist word. */
export function scoreAnswers(
  answers: { n: number; title: string; artist?: string; confidence?: number }[],
  truth: Record<string, string>,
): { rows: ScoredRow[]; score: number; titleOnly: number; of: number } {
  const rows = Object.keys(truth)
    .map(Number)
    .sort((a, b) => a - b)
    .map((n): ScoredRow => {
      const want = parseTruth(truth[String(n)] ?? "");
      const got = answers.find((a) => a.n === n) ?? null;
      const titleOk = Boolean(got) && normTitle(got?.title) === normTitle(want.title);
      return {
        n,
        want,
        got: got
          ? { title: got.title, artist: got.artist, confidence: got.confidence ?? null }
          : null,
        ok: titleOk && sameSong(got, want),
        titleOk,
      };
    });
  return {
    rows,
    score: rows.filter((r) => r.ok).length,
    titleOnly: rows.filter((r) => r.titleOk).length,
    of: rows.length,
  };
}

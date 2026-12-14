// Wrapped editions: build a draft (compute + freeze every member's story),
// publish it, retract it; serve a member their own story; track how far they
// got. A published story is never recomputed — rebuilding is refused once an
// edition is live, so what a member saw is what stays.

import {
  type WrappedAdminCardsResponse,
  type WrappedEditionStatus,
  type WrappedEditionSummary,
  WrappedEditionSummarySchema,
  WrappedSlideSchema,
  type WrappedStory,
  WrappedStorySchema,
} from "@boardgames/core/protocol";
import { awardBlurb } from "@boardgames/core/wrapped/awards";
import {
  composeWrapped,
  curatedIds,
  curateStory,
  storyFactLines,
  type WrappedCuration,
  withVerdict,
} from "@boardgames/core/wrapped/compose";
import { addDays } from "@boardgames/core/wrapped/time";
import type { Client } from "@libsql/client";
import { z } from "zod";
import { jsonColumn, parseRow, parseRows } from "../db-rows.ts";
import { loadWrappedInputs } from "./load.ts";
import { writeVerdict } from "./verdict.ts";

/** "Later" brings the greeting back this many times; then it waits on the profile. */
export const WRAPPED_LATER_LIMIT = 3;
const VERDICT_CONCURRENCY = 4;

export class WrappedError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
  }
}

const EditionRow = z.object({
  id: z.number(),
  year: z.number(),
  period_start: z.string(),
  period_end: z.string(),
  status: z.enum(["draft", "published", "retracted"]),
  computed_at: z.string(),
  published_at: z.string().nullable(),
  stories: z.number(),
  seen: z.number(),
  finished: z.number(),
});

const EDITION_SELECT = `SELECT e.id, e.year, e.period_start, e.period_end, e.status, e.computed_at,
         e.published_at,
         (SELECT COUNT(*) FROM wrapped_stories s WHERE s.edition_id = e.id) AS stories,
         (SELECT COUNT(*) FROM wrapped_stories s WHERE s.edition_id = e.id
            AND s.first_seen_at IS NOT NULL) AS seen,
         (SELECT COUNT(*) FROM wrapped_stories s WHERE s.edition_id = e.id
            AND s.finished_at IS NOT NULL) AS finished
    FROM wrapped_editions e`;

function toSummary(r: z.infer<typeof EditionRow>): WrappedEditionSummary {
  return WrappedEditionSummarySchema.parse({
    id: r.id,
    year: r.year,
    start: r.period_start,
    end: r.period_end,
    status: r.status,
    computedAt: r.computed_at,
    publishedAt: r.published_at,
    stories: r.stories,
    seen: r.seen,
    finished: r.finished,
  });
}

export async function listEditions(db: Client): Promise<WrappedEditionSummary[]> {
  const { rows } = await db.execute(`${EDITION_SELECT} ORDER BY e.year DESC`);
  return parseRows(EditionRow, rows, "wrapped_editions").map(toSummary);
}

async function editionByYear(db: Client, year: number): Promise<WrappedEditionSummary | null> {
  const { rows } = await db.execute({ sql: `${EDITION_SELECT} WHERE e.year = ?`, args: [year] });
  return rows[0] ? toSummary(parseRow(EditionRow, rows[0], "wrapped_editions")) : null;
}

/** Where a year's period starts: the day after last year's cutoff, else 1 January. */
async function periodStart(db: Client, year: number): Promise<string> {
  const { rows } = await db.execute({
    sql: "SELECT period_end FROM wrapped_editions WHERE year = ? AND status <> 'retracted'",
    args: [year - 1],
  });
  const prevEnd = rows[0]?.period_end;
  const jan1 = `${year}-01-01`;
  if (typeof prevEnd !== "string") return jan1;
  const next = addDays(prevEnd, 1);
  return next > jan1 ? next : jan1;
}

// ── Build ──────────────────────────────────────────────────────────────

export type BuildResult = { edition: WrappedEditionSummary; verdicts: number };

async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (t: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

const KeptRow = z.object({
  user_id: z.string(),
  ai_verdict: z.string().nullable(),
  verdict_edited: z.number(),
  added_json: jsonColumn(z.array(z.string())),
  removed_json: jsonColumn(z.array(z.string())),
});

/**
 * Compute every member's story for `year` (through `end`) and store it as the
 * year's draft. Re-running replaces the draft; an admin's hand-edited verdict
 * and hand-picked cards survive. Refused while the edition is published.
 */
export async function buildDraft(
  db: Client,
  args: { year: number; end: string; verdicts: boolean },
): Promise<BuildResult> {
  const existing = await editionByYear(db, args.year);
  if (existing?.status === "published") {
    throw new WrappedError("This edition is published — retract it before rebuilding.", 409);
  }
  const start = await periodStart(db, args.year);
  if (args.end < start)
    throw new WrappedError(`The period would end before it starts (${start}).`, 400);

  const kept = new Map<string, string>();
  const curation: Record<string, WrappedCuration> = {};
  if (existing) {
    const { rows } = await db.execute({
      sql: `SELECT user_id, ai_verdict, verdict_edited, added_json, removed_json
              FROM wrapped_stories WHERE edition_id = ?`,
      args: [existing.id],
    });
    for (const r of parseRows(KeptRow, rows, "wrapped_stories.kept")) {
      if (r.verdict_edited === 1 && r.ai_verdict) kept.set(r.user_id, r.ai_verdict);
      if (r.added_json.length || r.removed_json.length) {
        curation[r.user_id] = { added: r.added_json, removed: r.removed_json };
      }
    }
  }

  const inputs = await loadWrappedInputs(db, { year: args.year, start, end: args.end });
  const result = composeWrapped(inputs, { curation });
  // Only members who actually had a year: a dormant account gets no story.
  const members = inputs.members.filter((m) => {
    const x = result.metrics.members[m.id];
    return (
      x.nightsAttended + x.matches + x.votes + x.onlineGames + x.trainerReviews + x.activeDays > 0
    );
  });

  let written = 0;
  const verdicts = await mapLimit(members, VERDICT_CONCURRENCY, async (m) => {
    const hand = kept.get(m.id);
    if (hand) return hand;
    if (!args.verdicts) return null;
    const composed = result.members[m.id];
    const line = await writeVerdict({
      name: m.name,
      year: args.year,
      archetype: composed.archetype.name,
      facts: composed.factLines,
    });
    if (line) written += 1;
    return line;
  });

  const now = new Date().toISOString();
  const statements: { sql: string; args: (string | number | null)[] }[] = [
    {
      sql: `INSERT INTO wrapped_editions (year, period_start, period_end, status, computed_at, awards_json)
            VALUES (?, ?, ?, 'draft', ?, ?)
            ON CONFLICT(year) DO UPDATE SET period_start = excluded.period_start,
              period_end = excluded.period_end, status = 'draft', computed_at = excluded.computed_at,
              published_at = NULL, awards_json = excluded.awards_json`,
      args: [args.year, start, args.end, now, JSON.stringify(result.awards)],
    },
    {
      sql: `DELETE FROM wrapped_stories
             WHERE edition_id = (SELECT id FROM wrapped_editions WHERE year = ?)`,
      args: [args.year],
    },
  ];
  members.forEach((m, i) => {
    const composed = result.members[m.id];
    statements.push({
      sql: `INSERT INTO wrapped_stories
              (edition_id, user_id, story_json, archetype, fact_lines_json, ai_verdict, verdict_edited,
               candidates_json, defaults_json, added_json, removed_json)
            VALUES ((SELECT id FROM wrapped_editions WHERE year = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        args.year,
        m.id,
        JSON.stringify(WrappedStorySchema.parse(composed.story)),
        composed.archetype.name,
        JSON.stringify(composed.factLines),
        verdicts[i],
        kept.has(m.id) ? 1 : 0,
        JSON.stringify(composed.candidates),
        JSON.stringify(composed.defaults),
        JSON.stringify(curation[m.id]?.added ?? []),
        JSON.stringify(curation[m.id]?.removed ?? []),
      ],
    });
  });
  await db.batch(statements, "write");
  const edition = await editionByYear(db, args.year);
  if (!edition) throw new Error("wrapped: edition vanished after build");
  return { edition, verdicts: written };
}

export async function setStatus(
  db: Client,
  year: number,
  status: Exclude<WrappedEditionStatus, "draft">,
): Promise<WrappedEditionSummary> {
  const edition = await editionByYear(db, year);
  if (!edition) throw new WrappedError("No edition for that year.", 404);
  if (status === "published" && edition.stories === 0) {
    throw new WrappedError("This edition has no stories to publish.", 409);
  }
  await db.execute({
    sql: `UPDATE wrapped_editions
             SET status = ?, published_at = CASE WHEN ? = 'published' THEN ? ELSE published_at END
           WHERE year = ?`,
    args: [status, status, new Date().toISOString(), year],
  });
  const after = await editionByYear(db, year);
  if (!after) throw new Error("wrapped: edition vanished");
  return after;
}

// ── Stories ────────────────────────────────────────────────────────────

const StoryRow = z.object({
  story_json: jsonColumn(WrappedStorySchema),
  ai_verdict: z.string().nullable(),
  last_slide: z.number(),
  finished_at: z.string().nullable(),
  status: z.enum(["draft", "published", "retracted"]),
});

export type StoredStory = {
  story: WrappedStory;
  lastSlide: number;
  finished: boolean;
  status: WrappedEditionStatus;
};

/** A member's story for `year`, verdict applied; null when they have none. */
export async function readStory(
  db: Client,
  year: number,
  userId: string,
): Promise<StoredStory | null> {
  const { rows } = await db.execute({
    sql: `SELECT s.story_json, s.ai_verdict, s.last_slide, s.finished_at, e.status
            FROM wrapped_stories s JOIN wrapped_editions e ON e.id = s.edition_id
           WHERE e.year = ? AND s.user_id = ?`,
    args: [year, userId],
  });
  if (!rows[0]) return null;
  const r = parseRow(StoryRow, rows[0], "wrapped_stories");
  const story = withVerdict(r.story_json, r.ai_verdict);
  return {
    story,
    lastSlide: Math.min(r.last_slide, story.slides.length - 1),
    finished: r.finished_at !== null,
    status: r.status,
  };
}

const IndexRow = z.object({ year: z.number(), finished_at: z.string().nullable() });

/** The published editions the member has a story in, newest first. */
export async function publishedFor(
  db: Client,
  userId: string,
): Promise<{ year: number; finished: boolean }[]> {
  const { rows } = await db.execute({
    sql: `SELECT e.year, s.finished_at FROM wrapped_stories s
            JOIN wrapped_editions e ON e.id = s.edition_id
           WHERE s.user_id = ? AND e.status = 'published' ORDER BY e.year DESC`,
    args: [userId],
  });
  return parseRows(IndexRow, rows, "wrapped_stories.index").map((r) => ({
    year: r.year,
    finished: r.finished_at !== null,
  }));
}

/**
 * Record how far the member got. Opening the story counts as seeing it (the
 * greeting stops); the slide only moves forward; `finished` and `shared`
 * stamp once. Returns which stamps were new, for the activity log.
 */
export async function saveProgress(
  db: Client,
  year: number,
  userId: string,
  body: { slide: number; finished?: boolean; shared?: boolean },
): Promise<{ newlyFinished: boolean; newlyShared: boolean; slides: number } | null> {
  const current = await db.execute({
    sql: `SELECT s.finished_at, s.shared_at, json_array_length(s.story_json, '$.slides') AS slides
            FROM wrapped_stories s JOIN wrapped_editions e ON e.id = s.edition_id
           WHERE e.year = ? AND s.user_id = ? AND e.status = 'published'`,
    args: [year, userId],
  });
  const row = current.rows[0];
  if (!row) return null;
  const now = new Date().toISOString();
  await db.execute({
    sql: `UPDATE wrapped_stories
             SET first_seen_at = COALESCE(first_seen_at, ?),
                 last_slide = MAX(last_slide, ?),
                 finished_at = CASE WHEN ? = 1 THEN COALESCE(finished_at, ?) ELSE finished_at END,
                 shared_at = CASE WHEN ? = 1 THEN COALESCE(shared_at, ?) ELSE shared_at END
           WHERE user_id = ? AND edition_id = (SELECT id FROM wrapped_editions WHERE year = ?)`,
    args: [now, body.slide, body.finished ? 1 : 0, now, body.shared ? 1 : 0, now, userId, year],
  });
  return {
    newlyFinished: body.finished === true && row.finished_at === null,
    newlyShared: body.shared === true && row.shared_at === null,
    slides: Number(row.slides ?? 0),
  };
}

// ── Greeting ───────────────────────────────────────────────────────────

/** The newest published edition the member hasn't opened (and hasn't put off too often). */
export async function pendingWrapped(db: Client, userId: string): Promise<{ year: number } | null> {
  const { rows } = await db.execute({
    sql: `SELECT e.year FROM wrapped_stories s JOIN wrapped_editions e ON e.id = s.edition_id
           WHERE s.user_id = ? AND e.status = 'published' AND s.first_seen_at IS NULL
             AND s.later_count < ?
           ORDER BY e.year DESC LIMIT 1`,
    args: [userId, WRAPPED_LATER_LIMIT],
  });
  const year = rows[0]?.year;
  return typeof year === "number" ? { year } : null;
}

/** "cta" = they started it (seen); "later" = put off once more. Idempotent per answer. */
export async function ackWrapped(
  db: Client,
  userId: string,
  year: number,
  action: "cta" | "later",
): Promise<void> {
  await db.execute({
    sql:
      action === "cta"
        ? `UPDATE wrapped_stories SET first_seen_at = COALESCE(first_seen_at, ?)
            WHERE user_id = ? AND edition_id = (SELECT id FROM wrapped_editions WHERE year = ?)`
        : `UPDATE wrapped_stories SET later_count = later_count + 1
            WHERE user_id = ? AND first_seen_at IS NULL
              AND edition_id = (SELECT id FROM wrapped_editions WHERE year = ?)`,
    args: action === "cta" ? [new Date().toISOString(), userId, year] : [userId, year],
  });
}

// ── Admin ──────────────────────────────────────────────────────────────

const AdminRow = z.object({
  user_id: z.string(),
  name: z.string().nullable(),
  image: z.string().nullable(),
  slides: z.number(),
  archetype: z.string(),
  ai_verdict: z.string().nullable(),
  verdict_edited: z.number(),
  first_seen_at: z.string().nullable(),
  finished_at: z.string().nullable(),
  added: z.number(),
  removed: z.number(),
});
const AwardsSchema = z.array(
  z.object({ awardId: z.string(), name: z.string(), userId: z.string() }),
);

const PublishedAwardsRow = z.object({ year: z.number().int(), awards_json: z.string() });
const WinnerSchema = z.object({
  awardId: z.string(),
  name: z.string(),
  userId: z.string(),
  valueLabel: z.string(),
  top: z.boolean().optional(),
});

/**
 * The awards a member won in every PUBLISHED edition, newest year first — the
 * profile's trophies. Draft and retracted editions never show. The line under
 * each is `awardBlurb`: "most" only for a winner who topped the field outright.
 */
export async function publishedAwardsFor(
  db: Client,
  userId: string,
): Promise<{ year: number; awardId: string; name: string; valueLabel: string; blurb: string }[]> {
  const res = await db.execute(
    "SELECT year, awards_json FROM wrapped_editions WHERE status = 'published' ORDER BY year DESC",
  );
  const out: { year: number; awardId: string; name: string; valueLabel: string; blurb: string }[] =
    [];
  for (const row of parseRows(PublishedAwardsRow, res.rows, "wrapped_editions.awards")) {
    const winners = z.array(WinnerSchema).safeParse(JSON.parse(row.awards_json));
    if (!winners.success) continue;
    for (const w of winners.data) {
      if (w.userId !== userId) continue;
      out.push({
        year: row.year,
        awardId: w.awardId,
        name: w.name,
        valueLabel: w.valueLabel,
        blurb: awardBlurb(w.awardId, w.top) ?? "",
      });
    }
  }
  return out;
}

export async function adminMembers(db: Client, year: number) {
  const [stories, edition] = await Promise.all([
    db.execute({
      sql: `SELECT s.user_id, u.name, u.image, json_array_length(s.story_json, '$.slides') AS slides,
                   s.archetype, s.ai_verdict, s.verdict_edited, s.first_seen_at, s.finished_at,
                   json_array_length(s.added_json) AS added, json_array_length(s.removed_json) AS removed
              FROM wrapped_stories s JOIN wrapped_editions e ON e.id = s.edition_id
              LEFT JOIN "user" u ON u.id = s.user_id
             WHERE e.year = ? ORDER BY u.name COLLATE NOCASE`,
      args: [year],
    }),
    db.execute({ sql: "SELECT awards_json FROM wrapped_editions WHERE year = ?", args: [year] }),
  ]);
  const awardsRaw = edition.rows[0]?.awards_json;
  const awards = AwardsSchema.safeParse(typeof awardsRaw === "string" ? JSON.parse(awardsRaw) : []);
  return parseRows(AdminRow, stories.rows, "wrapped_stories.admin").map((r) => ({
    userId: r.user_id,
    name: r.name ?? "(deleted)",
    image: r.image,
    slides: r.slides,
    archetype: r.archetype,
    awards: awards.success
      ? awards.data.filter((a) => a.userId === r.user_id).map((a) => a.name)
      : [],
    verdict: r.ai_verdict,
    verdictEdited: r.verdict_edited === 1,
    seenAt: r.first_seen_at,
    finishedAt: r.finished_at,
    cardsAdded: r.added,
    cardsRemoved: r.removed,
  }));
}

const FactsRow = z.object({
  fact_lines_json: jsonColumn(z.array(z.string())),
  archetype: z.string(),
  name: z.string().nullable(),
});

/** Set a hand-written verdict, or (text null) have the AI write it again. */
export async function setVerdict(
  db: Client,
  year: number,
  userId: string,
  text: string | null,
): Promise<string | null> {
  const { rows } = await db.execute({
    sql: `SELECT s.fact_lines_json, s.archetype, u.name FROM wrapped_stories s
            JOIN wrapped_editions e ON e.id = s.edition_id LEFT JOIN "user" u ON u.id = s.user_id
           WHERE e.year = ? AND s.user_id = ?`,
    args: [year, userId],
  });
  if (!rows[0]) throw new WrappedError("No story for that member.", 404);
  let line = text;
  if (line === null) {
    const r = parseRow(FactsRow, rows[0], "wrapped_stories.facts");
    line = await writeVerdict({
      name: r.name ?? "",
      year,
      archetype: r.archetype,
      facts: r.fact_lines_json,
    });
  }
  await db.execute({
    sql: `UPDATE wrapped_stories SET ai_verdict = ?, verdict_edited = ?
           WHERE user_id = ? AND edition_id = (SELECT id FROM wrapped_editions WHERE year = ?)`,
    args: [line, text === null ? 0 : 1, userId, year],
  });
  return line;
}

// ── Cards ──────────────────────────────────────────────────────────────

const CardsRow = z.object({
  story_json: jsonColumn(WrappedStorySchema),
  ai_verdict: z.string().nullable(),
  candidates_json: jsonColumn(z.array(WrappedSlideSchema)),
  defaults_json: jsonColumn(z.array(z.string())),
  added_json: jsonColumn(z.array(z.string())),
  removed_json: jsonColumn(z.array(z.string())),
  status: z.enum(["draft", "published", "retracted"]),
});

async function cardsRow(db: Client, year: number, userId: string) {
  const { rows } = await db.execute({
    sql: `SELECT s.story_json, s.ai_verdict, s.candidates_json, s.defaults_json, s.added_json,
                 s.removed_json, e.status
            FROM wrapped_stories s JOIN wrapped_editions e ON e.id = s.edition_id
           WHERE e.year = ? AND s.user_id = ?`,
    args: [year, userId],
  });
  if (!rows[0]) throw new WrappedError("No story for that member.", 404);
  return parseRow(CardsRow, rows[0], "wrapped_stories.cards");
}

/** Every personal card a member's story could tell, and which it tells now. */
export async function readCards(
  db: Client,
  year: number,
  userId: string,
): Promise<WrappedAdminCardsResponse> {
  const r = await cardsRow(db, year, userId);
  const auto = new Set(r.defaults_json);
  const chosen = curatedIds(r.candidates_json, r.defaults_json, {
    added: r.added_json,
    removed: r.removed_json,
  });
  return {
    story: withVerdict(r.story_json, r.ai_verdict),
    cards: r.candidates_json.map((slide) => ({
      slide,
      included: chosen.has(slide.id),
      automatic: auto.has(slide.id),
    })),
    editable: r.status !== "published",
  };
}

/**
 * Put one card into a member's story or take it out. Stored as a hand edit
 * against the automatic cut (so it survives a rebuild); the story is
 * re-told at once. Refused while the edition is published.
 */
export async function setCard(
  db: Client,
  year: number,
  userId: string,
  body: { id: string; on: boolean },
): Promise<WrappedAdminCardsResponse> {
  const r = await cardsRow(db, year, userId);
  if (r.status === "published") {
    throw new WrappedError("This edition is published — retract it to change cards.", 409);
  }
  if (!r.candidates_json.some((c) => c.id === body.id)) {
    throw new WrappedError("That card isn't one this story can tell.", 400);
  }
  const automatic = r.defaults_json.includes(body.id);
  const added = new Set(r.added_json);
  const removed = new Set(r.removed_json);
  added.delete(body.id);
  removed.delete(body.id);
  if (body.on && !automatic) added.add(body.id);
  if (!body.on && automatic) removed.add(body.id);
  const curation = { added: [...added], removed: [...removed] };
  const story = WrappedStorySchema.parse(
    curateStory(
      r.story_json,
      r.candidates_json,
      curatedIds(r.candidates_json, r.defaults_json, curation),
    ),
  );
  await db.execute({
    sql: `UPDATE wrapped_stories
             SET story_json = ?, fact_lines_json = ?, added_json = ?, removed_json = ?,
                 last_slide = 0
           WHERE user_id = ? AND edition_id = (SELECT id FROM wrapped_editions WHERE year = ?)`,
    args: [
      JSON.stringify(story),
      JSON.stringify(storyFactLines(story)),
      JSON.stringify(curation.added),
      JSON.stringify(curation.removed),
      userId,
      year,
    ],
  });
  return readCards(db, year, userId);
}

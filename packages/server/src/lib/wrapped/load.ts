// Wrapped's loaders: every source table read once for a period and folded into
// the plain rows `@boardgames/core/wrapped` computes from. Read-only.
//
// Times are normalised in SQL (`strftime('%s', …)` reads both SQLite's
// `datetime('now')` text and ISO stamps) to epoch ms; the core buckets them
// into local days in the calendar's zone.

import { bggSnapshot } from "@boardgames/core/bgg";
import { CATALOG } from "@boardgames/core/games/catalog";
import { GAME_MANIFESTS } from "@boardgames/core/games/manifests";
import { expandOwnedSlugs } from "@boardgames/core/games/ownership";
import { DIFFICULTY_TIERS } from "@boardgames/core/machines/manifest";
import { MatchOutcomeSchema } from "@boardgames/core/protocol";
import type {
  WrappedActivityInput,
  WrappedGameInfo,
  WrappedInputs,
  WrappedStrategyInfo,
} from "@boardgames/core/wrapped/inputs";
import { localDateKey } from "@boardgames/core/wrapped/time";
import type { Client } from "@libsql/client";
import { z } from "zod";
import { jsonColumn, parseRows } from "../db-rows.ts";
import { avatarUrlFor } from "../player-avatars.ts";

export const WRAPPED_TIME_ZONE = process.env.CALENDAR_TIME_ZONE ?? "Europe/Berlin";

/**
 * Venues the group meets at that aren't anyone's home, by street address:
 * their name reads better than the street (and isn't "Mantas's place" just
 * because he booked the room).
 */
export const WRAPPED_VENUES: readonly { street: RegExp; name: string }[] = [
  { street: /^dietlindenstra(ß|ss)e\s+5\b/i, name: "Moenania" },
  { street: /^friedrichstra(ß|ss)e\s+34\b/i, name: "Vandalia" },
];

export function venueName(address: string | null): string | null {
  const street = address?.split(",")[0]?.trim();
  if (!street) return null;
  return WRAPPED_VENUES.find((v) => v.street.test(street))?.name ?? null;
}

const ms = (col: string) => `CAST(strftime('%s', ${col}) AS INTEGER) * 1000`;

/** Activity types Wrapped reads; everything else stays in the log. */
const ACTIVITY_TYPES = [
  "login",
  "visit",
  "page-view",
  "game-vote",
  "availability",
  "rsvp",
  "theme-update",
  "avatar-save",
  "greeting-response",
] as const;

// ── Static lookups ─────────────────────────────────────────────────────

function genreOf(slug: string): string | null {
  const ranks = bggSnapshot[slug]?.subdomainRanks ?? [];
  const best = [...ranks].sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9))[0];
  if (!best) return null;
  return best.friendlyName.replace(/\s*(Game)?\s*Rank$/i, "").replace(/s$/, "") || null;
}

export function wrappedGameInfo(): Record<string, WrappedGameInfo> {
  const out: Record<string, WrappedGameInfo> = {};
  for (const entry of CATALOG) {
    const bgg = bggSnapshot[entry.slug];
    const display = (entry as { displayTitle?: unknown }).displayTitle;
    out[entry.slug] = {
      title: typeof display === "string" ? display : (bgg?.name ?? entry.slug),
      minutes: bgg?.playingTime ?? bgg?.maxPlayTime ?? null,
      weight: bgg?.averageWeight ?? null,
      genre: genreOf(entry.slug),
      hiddenRoles: (bgg?.mechanics ?? []).some((m) => /^hidden roles$/i.test(m)),
    };
  }
  return out;
}

export function wrappedStrategies(): Record<string, WrappedStrategyInfo> {
  const out: Record<string, WrappedStrategyInfo> = {};
  for (const manifest of GAME_MANIFESTS) {
    for (const s of manifest.strategies) {
      out[`${manifest.slug}:${s.id}`] = {
        label: s.label,
        tier: DIFFICULTY_TIERS.indexOf(s.difficulty),
        tierName: s.difficulty,
      };
    }
  }
  return out;
}

// ── Row schemas ────────────────────────────────────────────────────────

const Bool = z.union([z.number(), z.boolean()]).transform((v) => v === true || v === 1);
const Ms = z.union([z.number(), z.bigint()]).transform((v) => Number(v));
const NullableMs = Ms.nullable();

const UserRow = z.object({
  id: z.string(),
  name: z.string(),
  image: z.string().nullable(),
  created_ms: NullableMs,
  guest: z.number().nullable(),
  internal: z.number().nullable(),
  accent_hex: z.string().nullable(),
});
const NightRow = z.object({
  date_key: z.string(),
  host_user_id: z.string().nullable(),
  host_name: z.string().nullable(),
  address: z.string().nullable(),
  host_at_home: Bool.nullable(),
  private: Bool.nullable(),
  expected_user_ids_json: jsonColumn(z.array(z.string())),
  locked_ms: NullableMs,
  opened_ms: NullableMs,
});
const RsvpRow = z.object({
  date_key: z.string(),
  user_id: z.string(),
  status: z.enum(["yes", "no"]),
  at_ms: NullableMs,
  auto: Bool.nullable(),
});
const VoteRow = z.object({
  date_key: z.string(),
  user_id: z.string(),
  game_slug: z.string(),
  reaction: z.enum(["hype", "teach", "learn"]),
  at_ms: NullableMs,
});
const DayRow = z.object({
  user_id: z.string(),
  date_key: z.string(),
  status: z.enum(["can", "maybe"]),
});
const ActivityRow = z.object({
  user_id: z.string(),
  type: z.string(),
  meta_json: z.string().nullable(),
  sort_ms: Ms,
});
const MatchRow = z.object({
  id: z.number(),
  date_key: z.string().nullable(),
  played_at: z.string(),
  game_slug: z.string().nullable(),
  game_title: z.string(),
  outcome_json: jsonColumn(MatchOutcomeSchema),
});
const SeatRow = z.object({
  replay_id: z.number(),
  game_slug: z.string(),
  at_ms: NullableMs,
  kind: z.enum(["human", "ai"]),
  user_id: z.string().nullable(),
  strategy: z.string().nullable(),
  result: z.enum(["win", "loss", "draw", "moderator"]).nullable(),
});
const TrainerRow = z.object({
  user_id: z.string(),
  deck: z.string(),
  local_date: z.string(),
  reviews: z.number(),
  fresh: z.number().nullable(),
  kept: z.number().nullable(),
});
const DuetRow = z.object({
  campaign_id: z.string(),
  city: z.string(),
  won: z.number(),
  at_ms: NullableMs,
});
const MemberRow = z.object({ campaign_id: z.string(), user_id: z.string() });
const CompanionRow = z.object({ user_id: z.string(), game_slug: z.string(), at_ms: NullableMs });
const InventoryRow = z.object({
  user_id: z.string(),
  game_slugs_json: jsonColumn(z.array(z.string())),
});
const AcquiredRow = z.object({ user_id: z.string(), slug: z.string(), acquired_on: z.string() });
const CountRow = z.object({ user_id: z.string(), n: z.number() });
const PollRow = z.object({
  id: z.number(),
  closed_ms: NullableMs,
  winner_slug: z.string().nullable(),
});
const PollVoteRow = z.object({ poll_id: z.number(), user_id: z.string(), slug: z.string() });
const ChessRow = z.object({ user_id: z.string(), games: z.number(), wins: z.number().nullable() });
const ExitRow = z.object({ user_id: z.string(), date_key: z.string() });

// ── Activity meta ──────────────────────────────────────────────────────

const MetaSchema = z
  .object({
    page: z.string().optional(),
    added: z.record(z.string(), z.unknown()).optional(),
    changed: z.record(z.string(), z.unknown()).optional(),
    removed: z.array(z.unknown()).optional(),
    status: z.string().optional(),
    previous: z.string().optional(),
    date: z.string().optional(),
    on: z.boolean().optional(),
  })
  .partial();

function toActivity(row: z.infer<typeof ActivityRow>): WrappedActivityInput {
  let meta: z.infer<typeof MetaSchema> = {};
  if (row.meta_json) {
    try {
      const parsed = MetaSchema.safeParse(JSON.parse(row.meta_json));
      if (parsed.success) meta = parsed.data;
    } catch {
      // A malformed meta row still counts as presence.
    }
  }
  return {
    userId: row.user_id,
    type: row.type,
    atMs: row.sort_ms,
    page: meta.page,
    dates: meta.added ? Object.keys(meta.added) : undefined,
    status: meta.status,
    previous: meta.previous,
    corrections:
      row.type === "availability"
        ? Object.keys(meta.changed ?? {}).length + (meta.removed?.length ?? 0)
        : undefined,
    date: meta.date,
    on: meta.on,
  };
}

// ── The load ───────────────────────────────────────────────────────────

export type WrappedPeriodArgs = { year: number; start: string; end: string };

export async function loadWrappedInputs(
  db: Client,
  period: WrappedPeriodArgs,
): Promise<WrappedInputs> {
  const { start, end } = period;
  // Night keys may carry `_2`; '~' sorts after it, so `<= end~` keeps the day's second night.
  const endKey = `${end}~`;
  // A generous ms window (a day either side) — the core trims to local days.
  const fromMs = Date.parse(`${start}T00:00:00Z`) - 86_400_000;
  const toMs = Date.parse(`${end}T23:59:59Z`) + 86_400_000;

  const q = (sql: string, args: (string | number)[] = []) => db.execute({ sql, args });
  const [
    users,
    nights,
    rsvps,
    votes,
    days,
    activity,
    matches,
    seats,
    trainer,
    duet,
    duetMembers,
    companion,
    inventories,
    acquired,
    announcements,
    polls,
    pollVotes,
    chess,
    exits,
  ] = await Promise.all([
    q(`SELECT u.id, u.name, u.image, ${ms('u."createdAt"')} AS created_ms, u.guest, u.internal,
              p.accent_hex
         FROM "user" u LEFT JOIN user_profiles p ON p.user_id = u.id`),
    q(
      `SELECT l.date_key, l.host_user_id, l.host_name, l.address, l.host_at_home, l.private,
              l.expected_user_ids_json, ${ms("l.locked_at")} AS locked_ms,
              (SELECT MIN(a.sort_ms) FROM activity_log a
                WHERE a.type = 'night-locked' AND json_extract(a.meta_json, '$.date') = l.date_key)
                AS opened_ms
         FROM locked_dates l
        WHERE l.unlocked_at IS NULL AND l.date_key >= ? AND l.date_key <= ?`,
      [start, endKey],
    ),
    q(
      `SELECT date_key, user_id, status, ${ms("rsvped_at")} AS at_ms, auto FROM rsvps
        WHERE date_key >= ? AND date_key <= ?`,
      [start, endKey],
    ),
    q(
      `SELECT date_key, user_id, game_slug, reaction, ${ms("created_at")} AS at_ms FROM game_requests
        WHERE date_key >= ? AND date_key <= ?`,
      [start, endKey],
    ),
    q(
      `SELECT user_id, date_key, status FROM user_availability_days
        WHERE date_key >= ? AND date_key <= ?`,
      [start, end],
    ),
    q(
      `SELECT user_id, type, meta_json, sort_ms FROM activity_log
        WHERE sort_ms >= ? AND sort_ms <= ?
          AND type IN (${ACTIVITY_TYPES.map(() => "?").join(", ")})`,
      [fromMs, toMs, ...ACTIVITY_TYPES],
    ),
    // Every match up to the period's end: first-ever plays need what came before.
    q(
      `SELECT id, date_key, played_at, game_slug, game_title, outcome_json FROM match_results
        WHERE substr(COALESCE(date_key, played_at), 1, 10) <= ? ORDER BY id`,
      [end],
    ),
    q(
      `SELECT s.replay_id, r.game_slug, ${ms("r.created_at")} AS at_ms, s.kind, s.user_id,
              s.strategy, s.result
         FROM replay_seats s JOIN session_replays r ON r.id = s.replay_id
        WHERE r.created_at >= ? AND r.created_at <= ?`,
      [`${start}`, `${end}~`],
    ),
    q(
      `SELECT user_id, deck, local_date, COUNT(*) AS reviews,
              SUM(CASE WHEN prev_state = 'new' THEN 1 ELSE 0 END) AS fresh,
              SUM(CASE WHEN grade <> 'again' THEN 1 ELSE 0 END) AS kept
         FROM trainer_reviews WHERE local_date >= ? AND local_date <= ?
        GROUP BY user_id, deck, local_date`,
      [start, end],
    ),
    q(
      `SELECT campaign_id, city, won, ${ms("played_at")} AS at_ms FROM duet_campaign_games
        WHERE played_at >= ? AND played_at <= ?`,
      [start, `${end}~`],
    ),
    q("SELECT campaign_id, user_id FROM duet_campaign_members"),
    q(
      `SELECT user_id, game_slug, ${ms("ended_at")} AS at_ms FROM companion_records
        WHERE ended_at >= ? AND ended_at <= ?`,
      [start, `${end}~`],
    ),
    q("SELECT user_id, game_slugs_json FROM user_inventory"),
    q(
      `SELECT user_id, slug, acquired_on FROM collection_items
        WHERE acquired_on >= ? AND acquired_on <= ?`,
      [start, end],
    ),
    q(
      `SELECT user_id, COUNT(*) AS n FROM ownership_announcements
        WHERE created_at >= ? AND created_at <= ? GROUP BY user_id`,
      [start, `${end}~`],
    ),
    q(
      `SELECT id, ${ms("closed_at")} AS closed_ms, winner_slug FROM purchase_polls
        WHERE created_at >= ? AND created_at <= ?`,
      [start, `${end}~`],
    ),
    q("SELECT poll_id, user_id, slug FROM purchase_poll_votes"),
    q(
      `SELECT user_id, COUNT(*) AS games, SUM(CASE WHEN result = 'win' THEN 1 ELSE 0 END) AS wins
         FROM chess_imported_games WHERE played_at_ms >= ? AND played_at_ms <= ?
        GROUP BY user_id`,
      [fromMs, toMs],
    ),
    q("SELECT user_id, date_key FROM exit_game_votes WHERE date_key >= ? AND date_key <= ?", [
      start,
      endKey,
    ]),
  ]);

  const userRows = parseRows(UserRow, users.rows, "wrapped.user");
  // Pictures travel as the avatar endpoint's URL, never the stored data URI:
  // a story names a dozen people and must stay small.
  const people: WrappedInputs["people"] = Object.fromEntries(
    userRows.map((u) => [u.id, { name: u.name, image: avatarUrlFor(u.id, u.image) }]),
  );
  const members = userRows
    .filter((u) => u.guest !== 1 && u.internal !== 1)
    .map((u) => ({
      id: u.id,
      name: u.name,
      image: avatarUrlFor(u.id, u.image),
      createdAtMs: u.created_ms ?? Date.parse(`${start}T00:00:00Z`),
      accentHex: u.accent_hex && /^#[0-9a-fA-F]{6}$/.test(u.accent_hex) ? u.accent_hex : null,
    }));

  const onlineById = new Map<number, WrappedInputs["online"][number]>();
  for (const s of parseRows(SeatRow, seats.rows, "wrapped.replay_seats")) {
    let game = onlineById.get(s.replay_id);
    if (!game) {
      game = { id: s.replay_id, slug: s.game_slug, atMs: s.at_ms ?? 0, seats: [] };
      onlineById.set(s.replay_id, game);
    }
    (game.seats as WrappedInputs["online"][number]["seats"][number][]).push({
      userId: s.user_id,
      kind: s.kind,
      strategy: s.strategy,
      result: s.result,
    });
  }

  const membersByCampaign = new Map<string, string[]>();
  for (const m of parseRows(MemberRow, duetMembers.rows, "wrapped.duet_members")) {
    const list = membersByCampaign.get(m.campaign_id) ?? [];
    list.push(m.user_id);
    membersByCampaign.set(m.campaign_id, list);
  }

  const acquiredRows = parseRows(AcquiredRow, acquired.rows, "wrapped.collection_items");
  const announcementCounts = new Map(
    parseRows(CountRow, announcements.rows, "wrapped.announcements").map((r) => [r.user_id, r.n]),
  );
  const collections = parseRows(InventoryRow, inventories.rows, "wrapped.user_inventory").map(
    (inv) => {
      const owned = expandOwnedSlugs(new Set(inv.game_slugs_json));
      return {
        userId: inv.user_id,
        owned: [...owned],
        // Rows outlive the copy: only what is still on the shelf.
        acquired: acquiredRows
          .filter((a) => a.user_id === inv.user_id && owned.has(a.slug))
          .map((a) => ({ slug: a.slug, on: a.acquired_on.slice(0, 10) })),
        announcements: announcementCounts.get(inv.user_id) ?? 0,
      };
    },
  );

  const votesByPoll = new Map<number, { userId: string; slug: string }[]>();
  for (const v of parseRows(PollVoteRow, pollVotes.rows, "wrapped.purchase_poll_votes")) {
    const list = votesByPoll.get(v.poll_id) ?? [];
    list.push({ userId: v.user_id, slug: v.slug });
    votesByPoll.set(v.poll_id, list);
  }

  return {
    period: {
      year: period.year,
      start,
      end,
      asOf: [end, localDateKey(Date.now(), WRAPPED_TIME_ZONE)].sort()[0],
      timeZone: WRAPPED_TIME_ZONE,
    },
    members,
    nights: parseRows(NightRow, nights.rows, "wrapped.locked_dates").map((n) => ({
      dateKey: n.date_key,
      hostUserId: n.host_user_id,
      hostName: n.host_name,
      address: n.address,
      // Older nights never set the flag: those were all at the host's home.
      hostAtHome: n.host_at_home !== false,
      placeName: venueName(n.address),
      private: n.private === true,
      expectedUserIds: n.expected_user_ids_json,
      openedAtMs: n.opened_ms ?? n.locked_ms,
    })),
    rsvps: parseRows(RsvpRow, rsvps.rows, "wrapped.rsvps").map((r) => ({
      dateKey: r.date_key,
      userId: r.user_id,
      status: r.status,
      atMs: r.at_ms ?? 0,
      auto: r.auto === true,
    })),
    votes: parseRows(VoteRow, votes.rows, "wrapped.game_requests").map((v) => ({
      dateKey: v.date_key,
      userId: v.user_id,
      slug: v.game_slug,
      reaction: v.reaction,
      atMs: v.at_ms ?? 0,
    })),
    availability: parseRows(DayRow, days.rows, "wrapped.availability").map((d) => ({
      userId: d.user_id,
      dateKey: d.date_key,
      status: d.status,
    })),
    activity: parseRows(ActivityRow, activity.rows, "wrapped.activity_log").map(toActivity),
    matches: parseRows(MatchRow, matches.rows, "wrapped.match_results").map((m) => ({
      id: m.id,
      dateKey: m.date_key,
      playedAt: m.played_at,
      slug: m.game_slug,
      title: m.game_title,
      outcome: m.outcome_json,
    })),
    online: [...onlineById.values()],
    trainerDays: parseRows(TrainerRow, trainer.rows, "wrapped.trainer_reviews").map((t) => ({
      userId: t.user_id,
      deck: t.deck,
      dateKey: t.local_date,
      reviews: t.reviews,
      introduced: t.fresh ?? 0,
      correct: t.kept ?? 0,
    })),
    duet: parseRows(DuetRow, duet.rows, "wrapped.duet_games").map((d) => ({
      userIds: membersByCampaign.get(d.campaign_id) ?? [],
      city: d.city,
      won: d.won === 1,
      atMs: d.at_ms ?? 0,
    })),
    companion: parseRows(CompanionRow, companion.rows, "wrapped.companion_records").map((c) => ({
      userId: c.user_id,
      slug: c.game_slug,
      atMs: c.at_ms ?? 0,
    })),
    collections,
    purchasePolls: parseRows(PollRow, polls.rows, "wrapped.purchase_polls").map((p) => ({
      id: p.id,
      closedAtMs: p.closed_ms,
      winnerSlug: p.winner_slug,
      votes: votesByPoll.get(p.id) ?? [],
    })),
    chessImports: parseRows(ChessRow, chess.rows, "wrapped.chess_imported_games").map((c) => ({
      userId: c.user_id,
      games: c.games,
      wins: c.wins ?? 0,
    })),
    exitVotes: parseRows(ExitRow, exits.rows, "wrapped.exit_game_votes").map((e) => ({
      userId: e.user_id,
      dateKey: e.date_key,
    })),
    games: wrappedGameInfo(),
    strategies: wrappedStrategies(),
    people,
  };
}

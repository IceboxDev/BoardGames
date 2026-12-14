// Public user profiles: an aggregate read over existing tables plus the small
// editable `user_profiles` row. Every logged-in member can view every profile
// (no per-section privacy); only the owner may edit their own.
//
//   GET  /api/profiles                 → directory (browse everyone)
//   GET  /api/profiles/:userId         → full aggregated profile
//   GET  /api/profiles/:userId/matches → that user's match history (paginated)
//   PUT  /api/profiles/:userId         → update own editable profile (self only)
//
// Per-user match filtering joins `match_participants` (migration 0024), the
// materialized index of `extractParticipantIds`. It replaced an unindexable
// `outcome_json LIKE '%"userId":"<id>"%'` — a full scan of every match ever
// recorded on every profile view — plus a JS re-check of membership that, on the
// paginated route, ran AFTER the LIMIT and so under-filled pages. Win/loss
// derivation stays the shared core helper so stats and the web's result badges
// never disagree.

import { ownedCatalogSlugs } from "@boardgames/core/games/ownership";
import { extractParticipantIds } from "@boardgames/core/history/participant-results";
import { lowScoreWinsForSlug } from "@boardgames/core/history/score-config";
import {
  HistoryListResponseSchema,
  ProfileDirectoryResponseSchema,
  type ProfileEditable,
  ProfileEditableSchema,
  ProfileLinkSchema,
  type ProfilePerGameStat,
  ProfileUpdateInputSchema,
  PublicProfileSchema,
  SkillChartSchema,
  SlugListSchema,
  type ThemeConfig,
  ThemeConfigSchema,
} from "@boardgames/core/protocol";
import { z } from "zod";
import { authedApp } from "../auth/index.ts";
import { getDb } from "../db.ts";
import { logActivity } from "../lib/activity-log.ts";
import { computeAvailableGamesPayload } from "../lib/available-games.ts";
import { jsonColumn, parseRow, parseRows, RowParseError } from "../lib/db-rows.ts";
import { errorResponse, zJsonBody } from "../lib/error-response.ts";
import { matchCursor, userMatchesQuery } from "../lib/match-participants.ts";
import { groupMatchUnits, unitResult } from "../lib/match-units.ts";
import { fetchNewSlugs } from "../lib/new-acquisitions.ts";
import {
  findNextNightDateKeysForUsers,
  findNextNightForUser,
  todayDateKey,
} from "../lib/next-night.ts";
import { countNightsAttended } from "../lib/nights-attended.ts";
import { safeAccent } from "../lib/user-refs.ts";
import { publishedAwardsFor } from "../lib/wrapped/store.ts";
import { fetchNameMap, MatchResultRowSchema, rowToMatchRecord } from "./match-history.ts";

export const profileRoutes = authedApp();

const DEFAULT_MATCH_LIMIT = 50;
const MAX_MATCH_LIMIT = 200;
const RECENT_MATCH_COUNT = 10;
const PER_GAME_MAX = 30;

// ── Row projections ────────────────────────────────────────────────────

/** `SELECT date_key FROM …` — shared shape for the nights-attended sets. */
const DateKeyOnlyRowSchema = z.object({ date_key: z.string() });

const UserRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  image: z.string().nullable(),
  role: z.string().nullable(),
  // CAST to TEXT in the SELECT so better-auth's `date` column (string or epoch)
  // arrives as one type regardless of how it was stored.
  created_at: z.string().nullable(),
});

const DirectoryUserRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  image: z.string().nullable(),
});

const ProfileRowSchema = z.object({
  tagline: z.string().nullable(),
  bio: z.string().nullable(),
  pronouns: z.string().nullable(),
  location: z.string().nullable(),
  accent_hex: z.string().nullable(),
  favorite_game_slugs_json: jsonColumn(SlugListSchema),
  wishlist_game_slugs_json: jsonColumn(SlugListSchema),
  links_json: jsonColumn(z.array(ProfileLinkSchema)),
  skill_json: z.string().nullable(),
  theme_json: z.string().nullable(),
});

const DirectoryProfileRowSchema = z.object({
  user_id: z.string(),
  tagline: z.string().nullable(),
  accent_hex: z.string().nullable(),
});

const InventoryRowSchema = z.object({
  user_id: z.string(),
  game_slugs_json: jsonColumn(SlugListSchema),
});

const ViewerInventoryRowSchema = z.object({
  game_slugs_json: jsonColumn(SlugListSchema),
});

const EMPTY_EDITABLE: ProfileEditable = {
  tagline: null,
  bio: null,
  pronouns: null,
  location: null,
  accentHex: null,
  favorites: [],
  wishlist: [],
  links: [],
  theme: null,
};

// ── Helpers ────────────────────────────────────────────────────────────

/** Normalize better-auth's `createdAt` (string or epoch) to an ISO-8601 string. */
function toIso(value: string | null): string {
  if (!value) return new Date(0).toISOString();
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    const ms = Number(trimmed);
    const d = new Date(ms < 1e12 ? ms * 1000 : ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? trimmed : d.toISOString();
}

function clampLimit(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_MATCH_LIMIT) : DEFAULT_MATCH_LIMIT;
}

function readEditableRow(row: z.infer<typeof ProfileRowSchema>): {
  editable: ProfileEditable;
  skill: z.infer<typeof SkillChartSchema>;
} {
  let skill: z.infer<typeof SkillChartSchema> = null;
  if (row.skill_json) {
    try {
      skill = SkillChartSchema.parse(JSON.parse(row.skill_json));
    } catch {
      skill = null; // generated later by a trusted job; tolerate bad/absent data
    }
  }
  let theme: ThemeConfig | null = null;
  if (row.theme_json) {
    try {
      theme = ThemeConfigSchema.parse(JSON.parse(row.theme_json));
    } catch {
      theme = null; // validated on write; a stale/incompatible blob reads as Classic
    }
  }
  return {
    editable: {
      tagline: row.tagline,
      bio: row.bio,
      pronouns: row.pronouns,
      location: row.location,
      accentHex: safeAccent(row.accent_hex),
      favorites: row.favorite_game_slugs_json,
      wishlist: row.wishlist_game_slugs_json,
      links: row.links_json,
      theme,
    },
    skill,
  };
}

function normalizeEditable(input: ProfileEditable): ProfileEditable {
  const trimToNull = (s: string | null): string | null => {
    if (s === null) return null;
    const t = s.trim();
    return t.length === 0 ? null : t;
  };
  const dedupe = (slugs: string[]): string[] => [...new Set(slugs)];
  return {
    tagline: trimToNull(input.tagline),
    bio: trimToNull(input.bio),
    pronouns: trimToNull(input.pronouns),
    location: trimToNull(input.location),
    accentHex: input.accentHex,
    favorites: dedupe(input.favorites),
    wishlist: dedupe(input.wishlist),
    links: input.links,
    // `undefined` (field absent) is meaningful: preserve the stored theme.
    theme: input.theme,
  };
}

// ── GET /api/profiles  (directory) ─────────────────────────────────────

profileRoutes.get("/", async (c) => {
  const viewer = c.get("user");
  const db = getDb();
  const userResult = await db.execute(
    `SELECT id, name, image FROM "user"
     WHERE internal = 0 AND guest = 0
     ORDER BY name COLLATE NOCASE ASC`,
  );
  const users = parseRows(DirectoryUserRowSchema, userResult.rows, "user");
  const ids = users.map((u) => u.id);

  const [profileResult, inventoryResult, nextByUser] = await Promise.all([
    db.execute("SELECT user_id, tagline, accent_hex FROM user_profiles"),
    db.execute("SELECT user_id, game_slugs_json FROM user_inventory"),
    // A private night only shows up for members who are on its guest list
    // (or the admin) — even a bare date would give away who is attending.
    findNextNightDateKeysForUsers(db, ids, {
      viewerId: viewer.id,
      viewerIsAdmin: viewer.role === "admin",
    }),
  ]);

  const profileByUser = new Map<string, { tagline: string | null; accent: string | null }>();
  for (const row of parseRows(DirectoryProfileRowSchema, profileResult.rows, "user_profiles")) {
    profileByUser.set(row.user_id, { tagline: row.tagline, accent: safeAccent(row.accent_hex) });
  }
  const ownedByUser = new Map<string, number>();
  for (const row of inventoryResult.rows) {
    try {
      const inv = parseRow(InventoryRowSchema, row, "user_inventory");
      // Count catalog games, not stored rows: a deck counts as the games it
      // unlocks, EXIT boxes collapse into the one "exit" entry. Matches the
      // profile page's library, which renders the same derived set.
      ownedByUser.set(inv.user_id, ownedCatalogSlugs(inv.game_slugs_json).size);
    } catch (err) {
      if (!(err instanceof RowParseError)) throw err;
    }
  }

  const players = users.map((u) => ({
    id: u.id,
    name: u.name,
    image: u.image,
    tagline: profileByUser.get(u.id)?.tagline ?? null,
    accentHex: profileByUser.get(u.id)?.accent ?? null,
    gamesOwned: ownedByUser.get(u.id) ?? 0,
    nextNightDateKey: nextByUser.get(u.id) ?? null,
  }));
  return c.json(ProfileDirectoryResponseSchema.parse({ players }));
});

// ── GET /api/profiles/:userId/matches  (paginated) ─────────────────────

profileRoutes.get("/:userId/matches", async (c) => {
  const userId = c.req.param("userId");
  const limit = clampLimit(c.req.query("limit"));
  const before = c.req.query("before");
  const db = getDb();

  const { rows } = await db.execute(userMatchesQuery({ userId, before, limit: limit + 1 }));
  const parsed = parseRows(MatchResultRowSchema, rows, "match_results");
  const hasMore = parsed.length > limit;
  const page = hasMore ? parsed.slice(0, limit) : parsed;

  const nameIds = new Set<string>();
  for (const r of page) for (const id of extractParticipantIds(r.outcome_json)) nameIds.add(id);
  const nameById = await fetchNameMap(db, nameIds);
  const matches = page.map((r) => rowToMatchRecord(r, nameById));
  const last = matches.at(-1);
  const nextBefore = hasMore && last ? matchCursor(last) : null;

  return c.json(HistoryListResponseSchema.parse({ matches, nextBefore }));
});

// ── GET /api/profiles/:userId  (full aggregate) ────────────────────────

profileRoutes.get("/:userId", async (c) => {
  const userId = c.req.param("userId");
  const viewer = c.get("user");
  // No activity row here: this read serves every profile sub-page and a
  // spotlight card's accent colour, so logging it invented "Viewed X's
  // profile" lines. Visits are the client's `profile` page view.
  const db = getDb();
  const today = todayDateKey();

  const [
    userResult,
    profileResult,
    inventoryResult,
    matchResult,
    rsvpYesNightsResult,
    pastNightsResult,
    matchNightsResult,
    nextRef,
  ] = await Promise.all([
    db.execute({
      sql: `SELECT id, name, image, role, CAST(createdAt AS TEXT) AS created_at
              FROM "user" WHERE id = ? LIMIT 1`,
      args: [userId],
    }),
    db.execute({
      sql: `SELECT tagline, bio, pronouns, location, accent_hex,
                     favorite_game_slugs_json, wishlist_game_slugs_json, links_json, skill_json,
                     theme_json
              FROM user_profiles WHERE user_id = ? LIMIT 1`,
      args: [userId],
    }),
    db.execute({
      sql: "SELECT game_slugs_json FROM user_inventory WHERE user_id = ?",
      args: [userId],
    }),
    // Unbounded by design — see userMatchesQuery: the stats below aggregate
    // over this user's entire history.
    db.execute(userMatchesQuery({ userId })),
    db.execute({
      sql: `SELECT r.date_key FROM rsvps r
              JOIN locked_dates l ON l.date_key = r.date_key AND l.unlocked_at IS NULL
              WHERE r.user_id = ? AND r.status = 'yes' AND r.date_key < ?`,
      args: [userId, today],
    }),
    // The denominator of "nights attended": every past night this member
    // could have been at. A private night they were never invited to is not
    // one of those.
    db.execute({
      sql: `SELECT date_key FROM locked_dates
              WHERE date_key < ? AND unlocked_at IS NULL
                AND (private = 0 OR host_user_id = ?
                     OR EXISTS (SELECT 1 FROM json_each(expected_user_ids_json) WHERE value = ?))`,
      args: [today, userId, userId],
    }),
    db.execute({
      sql: "SELECT DISTINCT date_key FROM match_results WHERE date_key IS NOT NULL",
      args: [],
    }),
    findNextNightForUser(
      db,
      userId,
      { viewerId: viewer.id, viewerIsAdmin: viewer.role === "admin" },
      today,
    ),
  ]);

  if (userResult.rows.length === 0) {
    return errorResponse(c, 404, "user not found", "NOT_FOUND");
  }
  const userRow = parseRow(UserRowSchema, userResult.rows[0], "user");

  const { editable, skill } = profileResult.rows[0]
    ? readEditableRow(parseRow(ProfileRowSchema, profileResult.rows[0], "user_profiles"))
    : { editable: EMPTY_EDITABLE, skill: null };

  // Library = the catalog games the stored inventory amounts to: a card deck
  // shows as its games, EXIT boxes fold into the "exit" entry, and the deck /
  // box pseudo-slugs never reach the wire.
  const library = inventoryResult.rows[0]
    ? [
        ...ownedCatalogSlugs(
          parseRow(ViewerInventoryRowSchema, inventoryResult.rows[0], "user_inventory")
            .game_slugs_json,
        ),
      ].sort()
    : [];
  // Trophies from published Board Games Wrapped editions (public via the
  // group's awards board already).
  const wrappedAwards = await publishedAwardsFor(db, userId);
  // The per-user New frame: dated, unplayed copies still on the shelf.
  const newSlugs = library.length > 0 ? await fetchNewSlugs(db, userId, new Set(library)) : [];

  const matchRows = parseRows(MatchResultRowSchema, matchResult.rows, "match_results");

  // Nights attended: played-a-match beats RSVP; an RSVP only stands when the
  // night has no matches to contradict it. See lib/nights-attended.ts.
  const dateKeyRows = (result: { rows: Parameters<typeof parseRows>[1] }, table: string) =>
    parseRows(DateKeyOnlyRowSchema, result.rows, table).map((r) => r.date_key);
  const pastNights = dateKeyRows(pastNightsResult, "locked_dates");
  const nightsAttended = countNightsAttended({
    pastNights,
    rsvpYesNights: new Set(dateKeyRows(rsvpYesNightsResult, "rsvps")),
    nightsWithMatches: new Set(dateKeyRows(matchNightsResult, "match_results")),
    playedNights: new Set(matchRows.map((r) => r.date_key).filter((d): d is string => d !== null)),
  });
  let wins = 0;
  let losses = 0;
  // Drawn win/draw/loss duels (chess, Connect 4). Out of the win rate; their
  // 0.5 performance credit flows through `credit` below.
  let draws = 0;
  // Non-W/L plays, counted explicitly so the client never has to infer them
  // from a remainder (which used to mislabel an unresolved D&D session as
  // "moderated"): the moderator slot (Storyteller / DM) vs an unresolved
  // campaign session that simply has no result yet.
  let moderated = 0;
  let ongoing = 0;
  let scored = 0;
  // Scheme-A performance: placement-weighted credit averaged over competitive
  // matches (moderator + scored co-ops excluded — they return null).
  let perfSum = 0;
  let perfCount = 0;
  const distinctSlugs = new Set<string>();
  type PerGameAgg = {
    title: string;
    plays: number;
    wins: number;
    losses: number;
    draws: number;
    moderated: number;
    ongoing: number;
    perfSum: number;
    perfCount: number;
    coopSum: number;
    coopCount: number;
  };
  const playsBySlug = new Map<string, PerGameAgg>();
  // A multi-session campaign is ONE game spanning several nights: sessions
  // group into a unit represented by the concluding session (or, when the
  // user missed the finale, the back-filled `campaignResult` stands in). All
  // counting below is per unit, so W+L+ran+ongoing+scored sums to gamesPlayed.
  const units = groupMatchUnits(matchRows);
  for (const unit of units) {
    const r = unit.rep;
    // Direction matters: penalty games (Phase 10 / Bandit) are lowest-wins, so
    // pass the slug's direction or the highest-score player is wrongly credited.
    const lowestWins = lowScoreWinsForSlug(r.game_slug);
    const { result, credit } = unitResult(r.outcome_json, userId, lowestWins, r.game_slug);
    if (credit !== null) {
      perfSum += credit;
      perfCount += 1;
    }
    // Residual "played" splits two ways: a scored co-op (Just One) or a
    // campaign still genuinely awaiting its conclusion.
    const o = r.outcome_json;
    const isScoredCoop = result === "played" && o.kind === "coop" && o.score !== undefined;
    const isOngoing = result === "played" && o.kind === "coop" && o.score === undefined;
    if (result === "win") wins += 1;
    else if (result === "loss") losses += 1;
    else if (result === "draw") draws += 1;
    else if (result === "moderator") moderated += 1;
    else if (isScoredCoop) scored += 1;
    else if (isOngoing) ongoing += 1;
    if (r.game_slug) {
      distinctSlugs.add(r.game_slug);
      let agg = playsBySlug.get(r.game_slug);
      if (!agg) {
        agg = {
          title: r.game_title,
          plays: 0,
          wins: 0,
          losses: 0,
          draws: 0,
          moderated: 0,
          ongoing: 0,
          perfSum: 0,
          perfCount: 0,
          coopSum: 0,
          coopCount: 0,
        };
        playsBySlug.set(r.game_slug, agg);
      }
      agg.plays += 1;
      if (result === "win") agg.wins += 1;
      else if (result === "loss") agg.losses += 1;
      else if (result === "draw") agg.draws += 1;
      else if (result === "moderator") agg.moderated += 1;
      else if (isOngoing) agg.ongoing += 1;
      if (credit !== null) {
        agg.perfSum += credit;
        agg.perfCount += 1;
      }
      // Scored co-op (Just One): banks a team score with no win/loss. Tracked
      // separately so the panel shows "avg x / max" instead of a 0W record.
      if (o.kind === "coop" && o.outcome === undefined && o.score !== undefined) {
        agg.coopSum += o.score;
        agg.coopCount += 1;
      }
    }
  }
  // Sorted by plays so `favoriteGameSlug` (perGame[0]) stays "most played"; the
  // profile panel re-sorts by performance for display.
  const perGame: ProfilePerGameStat[] = [...playsBySlug.entries()]
    .map(([slug, a]) => ({
      slug,
      title: a.title,
      plays: a.plays,
      wins: a.wins,
      losses: a.losses,
      draws: a.draws,
      moderated: a.moderated,
      ongoing: a.ongoing,
      performance: a.perfCount > 0 ? a.perfSum / a.perfCount : null,
      coopScoreAvg: a.coopCount > 0 ? a.coopSum / a.coopCount : null,
      coopPlays: a.coopCount,
    }))
    .sort((x, y) => y.plays - x.plays || y.wins - x.wins || x.slug.localeCompare(y.slug))
    .slice(0, PER_GAME_MAX);

  const recent = matchRows.slice(0, RECENT_MATCH_COUNT);
  const nameIds = new Set<string>();
  for (const r of recent) for (const id of extractParticipantIds(r.outcome_json)) nameIds.add(id);
  const nameById = await fetchNameMap(db, nameIds);
  const recentMatches = recent.map((r) => rowToMatchRecord(r, nameById));

  // Enrich the next night with headcount/host via the shared calendar payload.
  let nextNight = null;
  if (nextRef) {
    const view = await computeAvailableGamesPayload({
      db,
      date: nextRef.dateKey,
      viewerId: userId,
    });
    nextNight = {
      dateKey: nextRef.dateKey,
      eventTime: view?.lock.eventTime ?? null,
      address: view?.lock.address ?? null,
      hostName: view?.lock.hostName ?? null,
      status: nextRef.status,
      attendeeCount: view
        ? view.wire.definiteCount + view.wire.extraGuests + view.wire.tentativeCount
        : 0,
      isPrivate: view?.lock.isPrivate ?? false,
    };
  }

  const stats = {
    gamesPlayed: units.length,
    wins,
    losses,
    draws,
    winRate: wins + losses > 0 ? wins / (wins + losses) : null,
    performance: perfCount > 0 ? perfSum / perfCount : null,
    moderated,
    ongoing,
    scored,
    gamesOwned: library.length,
    distinctGames: distinctSlugs.size,
    nightsAttended,
    nightsTotal: pastNights.length,
    favoriteGameSlug: perGame[0]?.slug ?? null,
    perGame,
  };

  return c.json(
    PublicProfileSchema.parse({
      user: {
        id: userRow.id,
        name: userRow.name,
        image: userRow.image,
        role: userRow.role,
        memberSince: toIso(userRow.created_at),
      },
      profile: editable,
      library,
      newSlugs,
      skill,
      stats,
      recentMatches,
      nextNight,
      wrappedAwards,
    }),
  );
});

// ── PUT /api/profiles/:userId  (self only) ─────────────────────────────

profileRoutes.put("/:userId", zJsonBody(ProfileUpdateInputSchema), async (c) => {
  const userId = c.req.param("userId");
  const user = c.get("user");
  if (user.id !== userId) {
    return errorResponse(c, 403, "cannot edit another user's profile", "FORBIDDEN");
  }
  const normalized = normalizeEditable(c.req.valid("json"));

  // `theme` is the one field where "absent" ≠ "null" on this full-replace
  // route: writers that predate the theme (the profile editor modal) omit it,
  // and must not wipe a saved theme. The CASE keeps the stored value unless
  // the body carried the field explicitly (object or null).
  const themeProvided = normalized.theme !== undefined;
  const themeJson = normalized.theme ? JSON.stringify(normalized.theme) : null;

  const db = getDb();

  // A theme edit rides this same full-replace route, and the appearance page
  // saves on every 800ms pause — so logging unconditionally turned one
  // colour-tweaking session into a dozen identical `profile-update` rows in
  // the admin activity feed. Read the current row first and log only when a
  // field OTHER than the theme actually moved. One PK lookup on a rare write.
  //
  // The theme still earns its own trail entry, keyed on the PRESET rather than
  // the config: that is the part worth reading back ("switched to Ocean"), and
  // it self-throttles — dragging a colour slider re-saves a dozen times but
  // lands on `custom` once. A null theme is Classic, the stock look.
  const presetOf = (p: ProfileEditable): string => p.theme?.preset ?? "classic";
  let contentChanged = true;
  let themePresetLog: string | null = null;
  if (themeProvided) {
    const existing = await db.execute({
      sql: `SELECT tagline, bio, pronouns, location, accent_hex,
                     favorite_game_slugs_json, wishlist_game_slugs_json, links_json, skill_json,
                     theme_json
              FROM user_profiles WHERE user_id = ? LIMIT 1`,
      args: [userId],
    });
    if (existing.rows[0]) {
      try {
        const before = readEditableRow(
          parseRow(ProfileRowSchema, existing.rows[0], "user_profiles"),
        ).editable;
        const withoutTheme = ({ theme: _theme, ...rest }: ProfileEditable) => rest;
        contentChanged =
          JSON.stringify(withoutTheme(before)) !== JSON.stringify(withoutTheme(normalized));
        if (presetOf(before) !== presetOf(normalized)) themePresetLog = presetOf(normalized);
      } catch (err) {
        if (!(err instanceof RowParseError)) throw err;
        // Unreadable row — fall back to logging, which is the safe default.
      }
    } else if (presetOf(normalized) !== "classic") {
      // First-ever save. Classic is where everyone starts, so it is not news.
      themePresetLog = presetOf(normalized);
    }
  }

  await db.execute({
    sql: `INSERT INTO user_profiles
            (user_id, tagline, bio, pronouns, location, accent_hex,
             favorite_game_slugs_json, wishlist_game_slugs_json, links_json, theme_json, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
          ON CONFLICT(user_id) DO UPDATE SET
            tagline = excluded.tagline,
            bio = excluded.bio,
            pronouns = excluded.pronouns,
            location = excluded.location,
            accent_hex = excluded.accent_hex,
            favorite_game_slugs_json = excluded.favorite_game_slugs_json,
            wishlist_game_slugs_json = excluded.wishlist_game_slugs_json,
            links_json = excluded.links_json,
            theme_json = CASE WHEN ? THEN excluded.theme_json ELSE user_profiles.theme_json END,
            updated_at = datetime('now')`,
    args: [
      userId,
      normalized.tagline,
      normalized.bio,
      normalized.pronouns,
      normalized.location,
      normalized.accentHex,
      JSON.stringify(normalized.favorites),
      JSON.stringify(normalized.wishlist),
      JSON.stringify(normalized.links),
      themeJson,
      themeProvided ? 1 : 0,
    ],
  });
  if (contentChanged) logActivity(user.id, "profile-update", {});
  if (themePresetLog) logActivity(user.id, "theme-update", { preset: themePresetLog });

  return c.json(ProfileEditableSchema.parse(normalized));
});

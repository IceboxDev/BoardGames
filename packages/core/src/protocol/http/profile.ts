import { z } from "zod";
import { GameSlugSchema, NightKeyStringSchema } from "../common.ts";
import { MatchRecordSchema } from "./history.ts";

// User profiles aggregate data that already lives in other tables (inventory,
// match_results, calendar) plus a small editable profile row (`user_profiles`).
// Everything here is visible to any logged-in member — there is no per-section
// privacy. See `server/src/auth-routes/profile.ts` for the read/write routes.

// ── Caps (shared by schema + server write validation) ──────────────────
export const PROFILE_TAGLINE_MAX = 120;
export const PROFILE_BIO_MAX = 1000;
export const PROFILE_PRONOUNS_MAX = 40;
export const PROFILE_LOCATION_MAX = 80;
export const PROFILE_FAVORITES_MAX = 12;
export const PROFILE_WISHLIST_MAX = 50;
export const PROFILE_LINKS_MAX = 6;

// ── Primitives ─────────────────────────────────────────────────────────

/** `#rrggbb` hex used for the profile's accent (banner gradient + chart fill). */
export const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Expected #rrggbb hex color");
export type HexColor = z.infer<typeof HexColorSchema>;

export const ProfileLinkSchema = z.object({
  label: z.string().min(1).max(40),
  url: z.string().url().max(200),
});
export type ProfileLink = z.infer<typeof ProfileLinkSchema>;

// ── Skill chart (generated later; data-driven) ─────────────────────────
// Axis labels AND values come from a future generator. The web renders a
// ghosted placeholder while this is null. Never user-editable.
export const SkillAxisSchema = z.object({
  label: z.string().min(1).max(24),
  value: z.number().min(0).max(1),
  /**
   * True when the axis rests on too little evidence to rank confidently
   * (exposure below the engine's `minExposure`). Renderers grey the axis;
   * absent means confident.
   */
  provisional: z.boolean().optional(),
  /** Win probability (%) vs an average-rated member — hover tooltips only. */
  winChance: z.number().int().min(1).max(99).optional(),
});
export type SkillAxis = z.infer<typeof SkillAxisSchema>;

export const SkillChartSchema = z
  .object({ axes: z.array(SkillAxisSchema).min(3).max(8) })
  .nullable();
export type SkillChart = z.infer<typeof SkillChartSchema>;

// ── Site theme (appearance personalization) ────────────────────────────
// The full site-wide theme a member can compose on /settings: surface ramp,
// foreground ramp, one accent (the 100..500 shades are derived client-side),
// neon flourishes, background pattern, shape/typography knobs and the ambient
// layer. Stored as one JSON blob (`user_profiles.theme_json`), mirrored in
// localStorage for pre-paint application. `preset`/`pattern`/`fontFamily`/
// `ambientEffect` are registry KEYS (the web resolves them; unknown keys
// degrade gracefully), so they are capped strings, not enums.
const ThemeKeySchema = z.string().min(1).max(40);

export const THEME_BASE_FONT_SIZE_MIN = 12;
export const THEME_BASE_FONT_SIZE_MAX = 20;

export const ThemeConfigSchema = z.object({
  preset: ThemeKeySchema,
  surface950: HexColorSchema,
  surface900: HexColorSchema,
  surface800: HexColorSchema,
  surface700: HexColorSchema,
  surface600: HexColorSchema,
  fgPrimary: HexColorSchema,
  fgSecondary: HexColorSchema,
  fgMuted: HexColorSchema,
  fgDisabled: HexColorSchema,
  accent: HexColorSchema,
  neonCyan: HexColorSchema,
  neonPurple: HexColorSchema,
  neonPink: HexColorSchema,
  /** Pattern registry key, or "none" for no pattern layer. */
  pattern: ThemeKeySchema,
  patternColor: HexColorSchema,
  patternOpacity: z.number().min(0).max(1),
  /** Wallpaper image data itself never hits the wire — it stays in localStorage. */
  wallpaper: z.boolean(),
  radiusCard: z.number().min(0).max(32),
  radiusUi: z.number().min(0).max(24),
  selectionStyle: z.enum(["bar", "glow", "border", "fill", "underline"]),
  /** Font registry key (e.g. "inter"), not a raw CSS stack. */
  fontFamily: ThemeKeySchema,
  baseFontSize: z.number().int().min(THEME_BASE_FONT_SIZE_MIN).max(THEME_BASE_FONT_SIZE_MAX),
  ambientMode: z.enum(["auto", "on", "off"]),
  ambientEffect: ThemeKeySchema.nullable(),
  accentMode: z.enum(["custom", "night-sync"]),
});
export type ThemeConfig = z.infer<typeof ThemeConfigSchema>;

// ── Editable profile (read shape == PUT body) ──────────────────────────
export const ProfileEditableSchema = z.object({
  tagline: z.string().max(PROFILE_TAGLINE_MAX).nullable(),
  bio: z.string().max(PROFILE_BIO_MAX).nullable(),
  pronouns: z.string().max(PROFILE_PRONOUNS_MAX).nullable(),
  location: z.string().max(PROFILE_LOCATION_MAX).nullable(),
  accentHex: HexColorSchema.nullable(),
  favorites: z.array(GameSlugSchema).max(PROFILE_FAVORITES_MAX),
  wishlist: z.array(GameSlugSchema).max(PROFILE_WISHLIST_MAX),
  links: z.array(ProfileLinkSchema).max(PROFILE_LINKS_MAX),
  /**
   * Site theme; null = Classic (stock look). OPTIONAL on the wire so that
   * pre-theme full-replace writers (the profile editor modal) can keep
   * omitting it — the server preserves the stored theme when the field is
   * absent and only overwrites on an explicit value/null. Reads always
   * include it.
   */
  theme: ThemeConfigSchema.nullable().optional(),
});
export type ProfileEditable = z.infer<typeof ProfileEditableSchema>;

/** `PUT /api/profiles/:userId` body. Full-replace, identical to the read shape. */
export const ProfileUpdateInputSchema = ProfileEditableSchema;
export type ProfileUpdateInput = z.infer<typeof ProfileUpdateInputSchema>;

// ── Aggregated public profile ──────────────────────────────────────────
export const ProfileUserSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  image: z.string().nullable(),
  role: z.string().nullable(),
  /** `user.createdAt`, normalized to an ISO-8601 string. */
  memberSince: z.string(),
});
export type ProfileUserSummary = z.infer<typeof ProfileUserSummarySchema>;

export const ProfilePerGameStatSchema = z.object({
  slug: GameSlugSchema,
  title: z.string(),
  plays: z.number().int().nonnegative(),
  wins: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  /** Drawn win/draw/loss duels (chess, Connect 4). Defaulted for cached payloads. */
  draws: z.number().int().nonnegative().default(0),
  /**
   * Scheme-A performance (0..1) over this game's COMPETITIVE plays — wins plus
   * placement-graded free-for-all losses (other losses = 0). Null when the game
   * has no competitive plays: a scored co-op (Just One — see `coopScoreAvg`) or
   * a game the user only moderated.
   */
  performance: z.number().min(0).max(1).nullable(),
  /** Average team score across this game's scored-coop plays (Just One); null otherwise. */
  coopScoreAvg: z.number().nonnegative().nullable(),
  /** Number of scored-coop plays (the denominator behind `coopScoreAvg`). */
  coopPlays: z.number().int().nonnegative(),
  /** Plays in the non-competing moderator slot (Storyteller, D&D DM). */
  moderated: z.number().int().nonnegative(),
  /** Unresolved campaign sessions (D&D "continues next time") — no result yet. */
  ongoing: z.number().int().nonnegative(),
});
export type ProfilePerGameStat = z.infer<typeof ProfilePerGameStatSchema>;

export const ProfileStatsSchema = z.object({
  /** Matches the user took part in (includes non-competing moderator slots). */
  gamesPlayed: z.number().int().nonnegative(),
  wins: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  /** Drawn win/draw/loss duels (chess, Connect 4). Defaulted for cached payloads. */
  draws: z.number().int().nonnegative().default(0),
  /**
   * wins / (wins + losses); null when the user has no decisive results. Draws
   * sit out of both sides — their half-win credit shows up in `performance`.
   */
  winRate: z.number().min(0).max(1).nullable(),
  /**
   * Placement-weighted "performance" in [0,1] (Scheme A): wins = 1, free-for-all
   * losses get linear placement credit `(N-place)/(N-1)` (a close 2nd is worth
   * more than dead last), every other loss = 0; moderator + scored co-ops are
   * excluded. The headline rate shown on the profile. Null with no competitive
   * results.
   */
  performance: z.number().min(0).max(1).nullable(),
  /** Plays in the non-competing moderator slot (Storyteller, D&D DM). */
  moderated: z.number().int().nonnegative(),
  /**
   * Campaign sessions still awaiting a result. Sessions of a campaign that has
   * SINCE concluded (`campaignResult` back-filled) count in no bucket — the
   * campaign's single win/loss lives on its concluding session.
   */
  ongoing: z.number().int().nonnegative(),
  /** Scored-coop plays (Just One) — a team score, no win/loss. */
  scored: z.number().int().nonnegative(),
  gamesOwned: z.number().int().nonnegative(),
  distinctGames: z.number().int().nonnegative(),
  /** Organized (locked) past nights the user RSVP'd yes to. */
  nightsAttended: z.number().int().nonnegative(),
  /** Total board-game nights organized so far (past locked dates). */
  nightsTotal: z.number().int().nonnegative(),
  favoriteGameSlug: GameSlugSchema.nullable(),
  perGame: z.array(ProfilePerGameStatSchema),
});
export type ProfileStats = z.infer<typeof ProfileStatsSchema>;

export const NextNightSchema = z
  .object({
    dateKey: NightKeyStringSchema,
    eventTime: z.string().nullable(),
    address: z.string().nullable(),
    hostName: z.string().nullable(),
    status: z.enum(["definite", "tentative"]),
    attendeeCount: z.number().int().nonnegative(),
    /** Private (invitation-only) night — the card badges it. Defaulted for older payloads. */
    isPrivate: z.boolean().default(false),
  })
  .nullable();
export type NextNight = z.infer<typeof NextNightSchema>;

/**
 * A Board Games Wrapped award the member won, from a PUBLISHED edition only.
 * Awards are public already (every story's group chapter shows the whole
 * board), so the profile may show them to every member.
 */
export const ProfileWrappedAwardSchema = z.object({
  year: z.number().int().min(2000).max(3000),
  awardId: z.string().min(1).max(40),
  name: z.string().min(1).max(60),
  /** The number it was won on, e.g. "88 games won". */
  valueLabel: z.string().max(60),
  /** One line about the holder — "most" only when they topped the field outright. */
  blurb: z.string().max(120).default(""),
});
export type ProfileWrappedAward = z.infer<typeof ProfileWrappedAwardSchema>;

export const PublicProfileSchema = z.object({
  user: ProfileUserSummarySchema,
  profile: ProfileEditableSchema,
  /** Owned-games library (slugs) from `user_inventory`. */
  library: z.array(GameSlugSchema),
  /**
   * The subset of `library` that is NEW to this member: acquired (dated
   * `collection_items` row), not played through, and not yet played since —
   * the per-user New frame on the profile grid. Defaulted so a persisted
   * profile from before the field parses.
   */
  newSlugs: z.array(GameSlugSchema).default([]),
  skill: SkillChartSchema,
  stats: ProfileStatsSchema,
  recentMatches: z.array(MatchRecordSchema),
  nextNight: NextNightSchema,
  /** Wrapped awards, newest year first. Defaulted so a persisted profile from before the field parses. */
  wrappedAwards: z.array(ProfileWrappedAwardSchema).max(64).default([]),
});
export type PublicProfile = z.infer<typeof PublicProfileSchema>;

// ── Directory (browse all members) ─────────────────────────────────────
export const ProfileDirectoryEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  image: z.string().nullable(),
  tagline: z.string().nullable(),
  accentHex: HexColorSchema.nullable(),
  gamesOwned: z.number().int().nonnegative(),
  nextNightDateKey: NightKeyStringSchema.nullable(),
});
export type ProfileDirectoryEntry = z.infer<typeof ProfileDirectoryEntrySchema>;

export const ProfileDirectoryResponseSchema = z.object({
  players: z.array(ProfileDirectoryEntrySchema),
});
export type ProfileDirectoryResponse = z.infer<typeof ProfileDirectoryResponseSchema>;

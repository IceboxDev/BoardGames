import { z } from "zod";
import {
  DECRYPTO_RECORD_MAX_ROUNDS,
  describeDecryptoRecordError,
} from "../../history/decrypto-tokens";
import {
  describeRoundScoresError,
  MAX_ROUND_SCORES,
  MIN_ROUND_SCORES,
} from "../../history/round-scores";
import { describeRaceRoundsError, SCORE_RACE_MAX_ROUNDS } from "../../history/score-race";
import { describeWedgesError, FULL_PIE, WedgeSchema } from "../../history/trivial-pursuit";

import { NightKeyStringSchema } from "../common.ts";

/**
 * A match's variant tag (`scenario`): every axis a game records joined with
 * " · " — Durak's six table rules run to ~85 characters. Was 64 until 2026-11-30.
 */
export const SCENARIO_MAX = 128;

// ── Primitives ─────────────────────────────────────────────────────────
// `playedAt` is the user-supplied wall-clock time the match happened.
// Looser than `IsoTimestampSchema` in `../common.ts` (which mandates
// seconds + timezone) because the form may submit `2026-05-10T19:30Z` or
// `2026-05-10T19:30:00.000+02:00`. Keep symmetric for read + write.
const PlayedAtSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?$/,
    "Expected ISO-8601 datetime",
  );

// `dateKey` and `gameSlug` validated UNBRANDED (`NightKeyStringSchema` from
// common.ts, an inline slug regex — not the branded `NightKeySchema` /
// `GameSlugSchema`) so that the inferred types stay plain `string` and remain
// interchangeable with the existing declarations in
// `@boardgames/core/history/types`. A match's `dateKey` names a NIGHT: the
// date, or `date_2` for a second night on the same date.
const GameSlugStringSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,63}$/, "Expected kebab-case slug, max 64 chars");

// ── Participants ──────────────────────────────────────────────────────
export const ParticipantSchema = z.object({
  userId: z.string().min(1).max(100),
  displayName: z.string().min(1).max(200),
});
export type Participant = z.infer<typeof ParticipantSchema>;

// ── Outcome variants ──────────────────────────────────────────────────
// Keep each variant as a plain `z.object` so `z.discriminatedUnion` can
// see the literal `kind` discriminator. Cross-field rules (winner index
// in range, last-standing has a survivor) live on the union below.

const FreeForAllPlayerSchema = ParticipantSchema.extend({
  score: z.number().finite(),
  rank: z.number().int().optional(),
  // Optional per-player role/character label. Motivating case: Villainous,
  // a point-less free-for-all where each player plays a named villain
  // (Maleficent, Jafar, …); the sole winner is marked with `rank: 1` and every
  // score stays 0. Same shape and intent as `TeamMember.role`.
  role: z.string().max(64).optional(),
  // Best-of-three round record (Jaipur): the rupees banked per round, 2–3
  // rounds. When present, `score` is the summed total and `rank` carries the
  // match result — the round-win ("seal") leader must be rank 1, which is NOT
  // always the rupee-total leader. Cross-field rules live in the superRefine
  // below via `describeRoundScoresError`.
  roundScores: z.array(z.number().finite()).min(MIN_ROUND_SCORES).max(MAX_ROUND_SCORES).optional(),
  // Score-limit race record (Take 5, Bandit): the points from every hand,
  // played until a total crosses the game's limit. When present, `score` is
  // the summed total and every player holds the same number of hands — see
  // history/score-race.ts (the limit itself is checked where the slug is known).
  raceRounds: z.array(z.number().finite()).min(1).max(SCORE_RACE_MAX_ROUNDS).optional(),
  // Table-voted end-of-match award ids (Publish or Perish: Snarkiest
  // Reviewer, …). Ties put the same id on several players. The award points
  // are already folded into `score` — see history/awards.ts.
  awards: z.array(z.string().min(1).max(64)).max(8).optional(),
  // Secondary count that settles a tied `score` — Sensō's cubes on the map at
  // game end. The recording form derives `rank` from score, then this, then
  // the Emperor's throne (core `senso-battle-for-japan/standings`), so the
  // winner is never free-picked; the card names the rung that decided it.
  tiebreak: z.number().int().min(0).max(1000).optional(),
  // Trivial Pursuit: the pie wedges this player held at the end. The winner is
  // still the `rank: 1` player — several can hold a full pie (see
  // history/trivial-pursuit.ts).
  wedges: z.array(WedgeSchema).max(FULL_PIE).optional(),
});

// Jaipur-only: one rupee-tied round settled the rulebook's way — the most
// BONUS tokens takes the seal, still tied the most GOODS tokens. `round` is
// the 0-based index into `roundScores`; the token arrays index-align with
// `players` (only the tied leaders' entries matter). `goodsTokens` is legal
// exactly when the bonus tokens tie too — enforced with the rest of the
// round-record rules in the superRefine below.
const RoundTiebreakSchema = z.object({
  round: z
    .number()
    .int()
    .min(0)
    .max(MAX_ROUND_SCORES - 1),
  bonusTokens: z.array(z.number().int().min(0).max(100)).min(2).max(20),
  goodsTokens: z.array(z.number().int().min(0).max(100)).min(2).max(20).optional(),
});

const MatchOutcomeFreeForAllSchema = z.object({
  kind: z.literal("free-for-all"),
  players: z.array(FreeForAllPlayerSchema).min(2).max(20),
  // Optional per-game variant tag (e.g. 7 Wonders expansions). Same shape and
  // intent as the `scenario` field on teams matches.
  scenario: z.string().max(SCENARIO_MAX).optional(),
  // Drawn game marker for win/draw/loss duels (chess, Connect 4 — see
  // `isWinDrawLossFfa` in history/score-config): the match ended with no
  // winner. Point-less by construction — every score stays 0 and no player may
  // carry a rank alongside it (enforced on the union below).
  draw: z.literal(true).optional(),
  // Jaipur-only: tiebreakers for rupee-tied rounds. When present, every tied
  // round must be settled by its entry — the seal is DERIVED, never
  // free-picked (enforced on the union below via `describeRoundScoresError`).
  roundTiebreaks: z.array(RoundTiebreakSchema).max(MAX_ROUND_SCORES).optional(),
});
export type MatchOutcomeFreeForAll = z.infer<typeof MatchOutcomeFreeForAllSchema>;

const TeamMemberSchema = ParticipantSchema.extend({
  role: z.string().max(64).optional(),
  // Marker for team games where individual members can be killed/voted out
  // mid-game (One Night Werewolf, Werewolf-style games). Optional and purely
  // descriptive — the team's win/loss is still expressed via
  // `winnerTeamIndices`.
  eliminated: z.boolean().optional(),
});

const TeamSchema = z.object({
  members: z.array(TeamMemberSchema).min(1),
  score: z.number().finite().optional(),
  rank: z.number().int().optional(),
  // The same secondary count at team level (Sensō 2v2: the partners' combined
  // cubes on the map) — see `FreeForAllPlayerSchema.tiebreak`.
  tiebreak: z.number().int().min(0).max(1000).optional(),
  // The same pie wedges at team level (Trivial Pursuit played in teams).
  wedges: z.array(WedgeSchema).max(FULL_PIE).optional(),
});

// Optional non-competing slot — Blood on the Clocktower's Storyteller is the
// motivating case (host runs the game, never wins/loses, may take a Fabled
// "character"). Generic enough to fit other moderator-led games later.
const ModeratorSchema = ParticipantSchema.extend({
  role: z.string().max(64).optional(),
});

// Decrypto-only: one round's token awards, indexed by team (0 = White,
// 1 = Black). interception = the physical WHITE token, miscommunication = the
// BLACK one. A team can earn both in the same round (they intercepted the
// enemy AND misread their own encryptor).
const DecryptoRoundSchema = z.object({
  interception: z.tuple([z.boolean(), z.boolean()]),
  miscommunication: z.tuple([z.boolean(), z.boolean()]),
});

const MatchOutcomeTeamsSchema = z.object({
  kind: z.literal("teams"),
  teams: z.array(TeamSchema).min(2).max(8),
  winnerTeamIndices: z.array(z.number().int().min(0)).min(1),
  moderator: ModeratorSchema.optional(),
  // Optional display tag — Clocktower edition label ("Trouble Brewing"),
  // Werewolf scenario label ("Moonstruck"), etc. Free-text so games can use
  // it however they need; capped at 64 chars for the same reason `role` is.
  scenario: z.string().max(SCENARIO_MAX).optional(),
  // Decrypto: the round-by-round token record. When present it must derive
  // `winnerTeamIndices` exactly (enforced by the superRefine below) — the
  // winner is never free-entered for Decrypto, it falls out of the tokens.
  decryptoRounds: z.array(DecryptoRoundSchema).min(1).max(DECRYPTO_RECORD_MAX_ROUNDS).optional(),
  // Answer to the keyword-guess tiebreaker (team index or a shared victory);
  // legal exactly when the token walk ends on tied points.
  decryptoTiebreak: z.union([z.literal(0), z.literal(1), z.literal("shared")]).optional(),
});
export type MatchOutcomeTeams = z.infer<typeof MatchOutcomeTeamsSchema>;

const LastStandingPlayerSchema = ParticipantSchema.extend({
  eliminationOrder: z.number().int().optional(),
  // Optional per-player role/character label. Motivating case: Dungeon Mayhem,
  // an elimination game where each player plays a named hero (Sutha, Azzan, …);
  // last hero un-eliminated wins. Same shape and intent as `FreeForAllPlayer.role`
  // / `TeamMember.role`.
  role: z.string().max(64).optional(),
  // Optional 1-based standing among the SURVIVORS (1 = best). Motivating case:
  // poker — a night can end with several players still holding chips, and this
  // orders them by final chip count. Only meaningful on players without an
  // `eliminationOrder` (enforced on the union below). Survivors all still count
  // as winners; this is purely a finishing order among them.
  survivorRank: z.number().int().min(1).optional(),
});

const MatchOutcomeLastStandingSchema = z.object({
  kind: z.literal("last-standing"),
  players: z.array(LastStandingPlayerSchema).min(2).max(20),
  // Optional per-game variant tag (e.g. Exploding Kittens death/revival modes).
  scenario: z.string().max(SCENARIO_MAX).optional(),
});
export type MatchOutcomeLastStanding = z.infer<typeof MatchOutcomeLastStandingSchema>;

// A co-op participant. `condition` is D&D-specific: whether this character went
// down during the session — "unconscious" (dropped to 0 HP but survived) or
// "dead" (permanent character death). Absent = came through unscathed. `role`
// marks the one player who led the table (The Crew's captain — see
// `coopLeaderRole` in web's match-kinds). The win/loss is shared by the table.
export const CoopParticipantSchema = ParticipantSchema.extend({
  condition: z.enum(["unconscious", "dead"]).optional(),
  role: z.string().max(64).optional(),
});
export type CoopParticipant = z.infer<typeof CoopParticipantSchema>;

const MatchOutcomeCoopSchema = z.object({
  kind: z.literal("coop"),
  participants: z.array(CoopParticipantSchema).min(1).max(20),
  // win/loss for binary co-ops (Pandemic, etc.). Optional because some co-ops are
  // SCORED, not won/lost — Just One banks 0–13 points that map to a flavour tier
  // with no winner — and because a D&D `campaign` session may be UNRESOLVED (see
  // below). A coop match must carry at least one of `outcome` / `score` /
  // `campaign` (enforced on the union below).
  outcome: z.enum(["win", "loss"]).optional(),
  // Shared team score for scored co-ops (Just One), where it stands alone —
  // OR the team's tally in a margin co-op (Quiztopia buildings won), where it
  // accompanies `outcome` so the rating engine can weigh HOW strongly the
  // team won or lost.
  score: z.number().int().min(0).max(1000).optional(),
  // The game's own tally against the team (Quiztopia: buildings claimed by
  // the dark side). Only meaningful next to `score`; `score - opponentScore`
  // is the session's win margin (see history/coop-challenge.ts).
  opponentScore: z.number().int().min(0).max(1000).optional(),
  difficulty: z.string().max(64).optional(),
  details: z.string().max(1000).optional(),
  // Optional per-game variant tag (e.g. Codenames Duet language).
  scenario: z.string().max(SCENARIO_MAX).optional(),
  // D&D campaign / one-shot name. A "campaign session" is the one co-op shape
  // allowed to carry no `outcome` and no `score`: an UNRESOLVED session the
  // party continues next time (a two-shot's first sitting). When the story
  // concludes, the final session is recorded with `outcome` win/loss. The
  // refinement below accepts `campaign` in lieu of an outcome/score.
  campaign: z.string().min(1).max(120).optional(),
  // How this session's CAMPAIGN eventually ended, back-filled onto unresolved
  // sessions once a later session of the same campaign records an `outcome`
  // (see admin-match-history's resolveCampaignSessions + migration 0024). Keeps
  // an early sitting from reading "Ongoing" forever after the story concluded,
  // without double-counting the campaign's single win/loss (which stays on the
  // concluding session's `outcome`). Only meaningful when `outcome` is absent.
  campaignResult: z.enum(["win", "loss"]).optional(),
  // D&D Dungeon Master — the non-competing player who runs the game, exactly
  // like Blood on the Clocktower's Storyteller (`moderator` on `teams`). NOT one
  // of the `participants`, so the party count excludes them. Reuses the same
  // shape/field name as teams for a single moderator concept across kinds.
  moderator: ModeratorSchema.optional(),
});
export type MatchOutcomeCoop = z.infer<typeof MatchOutcomeCoopSchema>;

const OneVsManySoloSchema = ParticipantSchema.extend({
  roleLabel: z.string().max(64).optional(),
});

const MatchOutcomeOneVsManySchema = z.object({
  kind: z.literal("one-vs-many"),
  solo: OneVsManySoloSchema,
  team: z.object({
    roleLabel: z.string().max(64).optional(),
    members: z.array(ParticipantSchema).min(1),
  }),
  winnerSide: z.enum(["solo", "team"]),
});
export type MatchOutcomeOneVsMany = z.infer<typeof MatchOutcomeOneVsManySchema>;

export const MatchOutcomeSchema = z
  .discriminatedUnion("kind", [
    MatchOutcomeFreeForAllSchema,
    MatchOutcomeTeamsSchema,
    MatchOutcomeLastStandingSchema,
    MatchOutcomeCoopSchema,
    MatchOutcomeOneVsManySchema,
  ])
  .superRefine((v, ctx) => {
    if (v.kind === "free-for-all") {
      if (v.draw) {
        const ranked = v.players.findIndex((p) => p.rank !== undefined);
        if (ranked !== -1) {
          ctx.addIssue({
            code: "custom",
            path: ["players", ranked, "rank"],
            message: "a drawn match cannot have a ranked winner",
          });
        }
      }
      const roundError = describeRoundScoresError(v);
      if (roundError) {
        ctx.addIssue({ code: "custom", path: ["players"], message: roundError });
      }
      const raceError = describeRaceRoundsError(v);
      if (raceError) {
        ctx.addIssue({ code: "custom", path: ["players"], message: raceError });
      }
      v.players.forEach((p, i) => {
        const wedgeError = p.wedges && describeWedgesError(p.wedges);
        if (wedgeError) {
          ctx.addIssue({ code: "custom", path: ["players", i, "wedges"], message: wedgeError });
        }
      });
    } else if (v.kind === "teams") {
      for (const idx of v.winnerTeamIndices) {
        if (idx >= v.teams.length) {
          ctx.addIssue({
            code: "custom",
            path: ["winnerTeamIndices"],
            message: `winner index ${idx} out of range`,
          });
          return;
        }
      }
      const decryptoError = describeDecryptoRecordError(v);
      if (decryptoError) {
        ctx.addIssue({ code: "custom", path: ["decryptoRounds"], message: decryptoError });
      }
      v.teams.forEach((t, i) => {
        const wedgeError = t.wedges && describeWedgesError(t.wedges);
        if (wedgeError) {
          ctx.addIssue({ code: "custom", path: ["teams", i, "wedges"], message: wedgeError });
        }
      });
    } else if (v.kind === "last-standing") {
      if (v.players.every((p) => p.eliminationOrder !== undefined)) {
        ctx.addIssue({
          code: "custom",
          path: ["players"],
          message: "at least one player must survive",
        });
      }
      const eliminatedWithRank = v.players.findIndex(
        (p) => p.eliminationOrder !== undefined && p.survivorRank !== undefined,
      );
      if (eliminatedWithRank !== -1) {
        ctx.addIssue({
          code: "custom",
          path: ["players", eliminatedWithRank, "survivorRank"],
          message: "survivorRank is only allowed on surviving players",
        });
      }
      const ranks = v.players
        .map((p) => p.survivorRank)
        .filter((r): r is number => r !== undefined);
      if (new Set(ranks).size !== ranks.length) {
        ctx.addIssue({
          code: "custom",
          path: ["players"],
          message: "survivorRank values must be unique",
        });
      }
    } else if (v.kind === "coop") {
      // A D&D `campaign` session may be unresolved (no outcome yet — it
      // continues next time). Every other co-op needs a win/loss or a score.
      if (v.outcome === undefined && v.score === undefined && v.campaign === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["outcome"],
          message: "coop match needs a win/loss outcome or a score",
        });
      }
    }
  });
export type MatchOutcome = z.infer<typeof MatchOutcomeSchema>;
export type MatchKind = MatchOutcome["kind"];

export const MATCH_KINDS = [
  "free-for-all",
  "teams",
  "last-standing",
  "coop",
  "one-vs-many",
] as const satisfies readonly MatchKind[];

// ── Records & request/response shapes ─────────────────────────────────

export const MatchRecordSchema = z.object({
  id: z.number().int(),
  dateKey: NightKeyStringSchema.nullable(),
  playedAt: PlayedAtSchema,
  gameSlug: GameSlugStringSchema.nullable(),
  gameTitle: z.string().min(1).max(200),
  outcome: MatchOutcomeSchema,
  notes: z.string().nullable(),
  recordedBy: z.string(),
  // `recordedAt` and `updatedAt` are SQLite `datetime('now')` strings
  // ("YYYY-MM-DD HH:MM:SS") — opaque server tokens, not ISO. Keep as plain
  // strings so cached payloads stay parseable.
  recordedAt: z.string(),
  updatedAt: z.string().nullable(),
  // Server-managed ordering within a night (lower = nearer the top). Admins
  // reorder via the `/reorder` endpoint; the client sorts each night by it.
  // May be negative (a newly-recorded match is slotted above the rest).
  sortOrder: z.number().int(),
});
export type MatchRecord = z.infer<typeof MatchRecordSchema>;

export const MatchCreateInputSchema = z.object({
  dateKey: NightKeyStringSchema.nullable(),
  playedAt: PlayedAtSchema,
  gameSlug: GameSlugStringSchema.nullable(),
  gameTitle: z.string().min(1).max(200),
  outcome: MatchOutcomeSchema,
  notes: z.string().nullable(),
  // Optional client-generated idempotency key. A retried/double-clicked submit
  // reuses it so the server records the match once (partial unique index on
  // match_results.client_id). Only meaningful on create; ignored by the PATCH
  // update path, which shares this schema.
  clientId: z.string().min(1).max(100).optional(),
});
export type MatchCreateInput = z.infer<typeof MatchCreateInputSchema>;

// The server's PATCH endpoint re-runs the full create-input parser today,
// so the wire body for an update is identical to a create. Kept as an
// alias so callers can keep using the `MatchUpdateInput` name.
export type MatchUpdateInput = MatchCreateInput;

export const HistoryListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  before: z.string().optional(),
  /** Only this game's matches (a campaign's sessions). */
  game: z.string().min(1).max(100).optional(),
});
export type HistoryListQuery = z.infer<typeof HistoryListQuerySchema>;

export const HistoryListResponseSchema = z.object({
  matches: z.array(MatchRecordSchema),
  nextBefore: z.string().nullable(),
});
export type HistoryListResponse = z.infer<typeof HistoryListResponseSchema>;

export const MatchByNightResponseSchema = z.object({
  matches: z.array(MatchRecordSchema),
});
export type MatchByNightResponse = z.infer<typeof MatchByNightResponseSchema>;

// ── D&D open campaigns ────────────────────────────────────────────────
// Campaign / one-shot names that have at least one recorded session but no
// resolved one yet. Feeds the record-match form's campaign dropdown so an
// ongoing campaign doesn't have to be retyped each session; a name drops off
// the list once any of its sessions is recorded with a win/loss.
export const DndOpenCampaignsResponseSchema = z.object({
  campaigns: z.array(z.string().min(1).max(120)),
});
export type DndOpenCampaignsResponse = z.infer<typeof DndOpenCampaignsResponseSchema>;

export const DeleteMatchResponseSchema = z.object({ ok: z.literal(true) });
export type DeleteMatchResponse = z.infer<typeof DeleteMatchResponseSchema>;

// ── Last attended night (admin) ───────────────────────────────────────
// The latest locked game night each user was at — the date key of the most
// recent match recorded AGAINST A NIGHT with them in it (any slot, moderators
// included); users with none are absent. Feeds the admin page's inactivity
// clock: being at a night resets "days at 0% availability" exactly like a
// marked calendar day, so people who show up and play but never plan ahead
// in the app don't read as gone. A match with no night attached (a game
// played elsewhere, entered by an admin) is deliberately not counted.
export const AdminLastAttendedResponseSchema = z.object({
  lastAttendedNightByUser: z.record(z.string(), NightKeyStringSchema),
});
export type AdminLastAttendedResponse = z.infer<typeof AdminLastAttendedResponseSchema>;

// ── Reorder (admin) ───────────────────────────────────────────────────
// Re-sort the matches inside one board game night. `orderedIds` is the full
// set of match ids for `dateKey`, top-to-bottom; the server rejects an
// incomplete or foreign set and assigns `sort_order = index`.
export const MatchReorderInputSchema = z.object({
  // The lock night's dateKey, or null to reorder a standalone day-bucket — those
  // matches have no dateKey, so the server scopes them by `date_key IS NULL`.
  dateKey: NightKeyStringSchema.nullable(),
  orderedIds: z.array(z.number().int().positive()).min(1),
});
export type MatchReorderInput = z.infer<typeof MatchReorderInputSchema>;

export const MatchReorderResponseSchema = z.object({ ok: z.literal(true) });
export type MatchReorderResponse = z.infer<typeof MatchReorderResponseSchema>;

import { z } from "zod";

/**
 * Play on Board Game Arena from our site: our server signs in to BGA for a
 * member (keeping only BGA's session cookies, encrypted — never the
 * password), queues them for a real-time Connect Four game, relays the table
 * into their BGA bridge stream (`bga.ts`) and sends their moves.
 */

export const BgaLoginRequestSchema = z.object({
  /** BGA username or email. */
  username: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(200),
});
export type BgaLoginRequest = z.infer<typeof BgaLoginRequestSchema>;

export const BgaAccountStatusSchema = z.object({
  /** Play on BGA is set up on this server (it needs an encryption key). */
  available: z.boolean(),
  linked: z.boolean(),
  bgaUserId: z.string().nullable(),
  bgaUsername: z.string().nullable(),
  /** BGA ended the session: sign in again. */
  expired: z.boolean(),
});
export type BgaAccountStatus = z.infer<typeof BgaAccountStatusSchema>;

export const BGA_PLAY_BOARDS = ["7x6", "9x8", "8x9", "9x9", "10x10"] as const;

/**
 * Real-time matchmaking preferences, as BGA's lobby sets them: each option has
 * a choice and a Flexible / Locked switch — flexible ("flex") may join a table
 * with another value, locked ("strict") only one that matches exactly.
 */
export const BgaPreferencesSchema = z.object({
  board: z.enum(BGA_PLAY_BOARDS).default("7x6"),
  boardFlexible: z.boolean().default(true),
  opening: z.enum(["none", "pie", "swap"]).default("none"),
  openingFlexible: z.boolean().default(true),
});
export type BgaPreferences = z.infer<typeof BgaPreferencesSchema>;

/** Queueing sends the preferences it queues with. */
export const BgaQueueRequestSchema = BgaPreferencesSchema;
export type BgaQueueRequest = BgaPreferences;

/** The member's saved BGA preferences, and BGA's wait estimate for them. */
export const BgaPreferencesResponseSchema = z.object({
  preferences: BgaPreferencesSchema,
  /** BGA's expected wait with these settings, seconds (null when it gave none). */
  estimatedSeconds: z.number().nullable(),
});
export type BgaPreferencesResponse = z.infer<typeof BgaPreferencesResponseSchema>;

/** A matched table waiting for both players to accept. */
export const BgaMatchSchema = z.object({
  tableId: z.string(),
  opponent: z.object({ name: z.string(), rank: z.number().nullable() }).nullable(),
  /** BGA's options for the table (it may differ from a flexible preference). */
  board: z.string().nullable(),
  opening: z.enum(["none", "pie", "swap"]).nullable(),
  accepted: z.boolean(),
  opponentAccepted: z.boolean(),
  /** When BGA proposed it (epoch ms), for a "found Ns ago" line. */
  foundAt: z.number(),
});
export type BgaMatch = z.infer<typeof BgaMatchSchema>;

export const BgaRematchSchema = z.object({
  /** The new table BGA opened for it. */
  tableId: z.string(),
  by: z.enum(["you", "opponent"]),
  opponent: z.string().nullable(),
  /** The opponent sat down at your rematch table. */
  opponentJoined: z.boolean(),
});
export type BgaRematch = z.infer<typeof BgaRematchSchema>;

export const BgaPlayStateSchema = z.object({
  /**
   * idle → queued → accepting (a table was found: accept or refuse it) →
   * starting (both accepted) → playing → finished; after a game, rematch
   * (a rematch table waits for both players) → starting → playing.
   */
  state: z.enum([
    "idle",
    "queued",
    "accepting",
    "starting",
    "playing",
    "finished",
    "rematch",
    "error",
  ]),
  /** BGA's estimate while queued, seconds. */
  estimatedSeconds: z.number().nullable(),
  queuedAt: z.number().nullable(),
  tableId: z.string().nullable(),
  /** The bridge session the table streams into (`/api/bga/sessions/:id/stream`). */
  sessionId: z.string().nullable(),
  /** The proposed table while accepting / starting. */
  match: BgaMatchSchema.nullable().default(null),
  /** A rematch after the game: offered by the opponent, or proposed by you and waiting. */
  rematch: BgaRematchSchema.nullable().default(null),
  error: z.string().nullable(),
});
export type BgaPlayState = z.infer<typeof BgaPlayStateSchema>;

export const BgaMoveRequestSchema = z.union([
  z.object({ tableId: z.string().min(1), column: z.number().int().min(0).max(11) }),
  z.object({ tableId: z.string().min(1), switch: z.boolean() }),
]);
export type BgaMoveRequest = z.infer<typeof BgaMoveRequestSchema>;

/** Answers BGA's "a game was found" proposal. */
export const BgaAcceptRequestSchema = z.object({
  tableId: z.string().min(1).max(20),
  accept: z.boolean(),
});
export type BgaAcceptRequest = z.infer<typeof BgaAcceptRequestSchema>;

/** Concedes the game in progress. */
export const BgaResignRequestSchema = z.object({ tableId: z.string().min(1).max(20) });
export type BgaResignRequest = z.infer<typeof BgaResignRequestSchema>;

/**
 * After a game: propose a rematch, answer the opponent's offer, or call off
 * your own proposal.
 */
export const BgaRematchRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("propose"), tableId: z.string().min(1).max(20) }),
  z.object({ action: z.literal("accept"), tableId: z.string().min(1).max(20) }),
  z.object({ action: z.literal("decline"), tableId: z.string().min(1).max(20) }),
  z.object({ action: z.literal("cancel"), tableId: z.string().min(1).max(20) }),
]);
export type BgaRematchRequest = z.infer<typeof BgaRematchRequestSchema>;

/** Picks a table back up after our server restarted (BGA's game went on). */
export const BgaResumeRequestSchema = z.object({ tableId: z.string().min(1).max(20) });
export type BgaResumeRequest = z.infer<typeof BgaResumeRequestSchema>;

/**
 * The Resistance game record — ONE shape for three readers:
 *
 *   - the engine's history (and so the replay log, with roles, characters,
 *     cards and every secret look),
 *   - a seat's player view (public: votes once revealed, card COUNTS only, its
 *     own looks; `public.ts:publicRecord` strips the rest),
 *   - the Solver's manual tabletop entry (whatever the table saw).
 *
 * The Solver reads nothing else, so a physical game, a finished online match
 * and a live seat are analysed by the same code.
 *
 * v2 (2026-12-17) adds The Plot Thickens, the eight modules and table talk.
 * Every v2 field is optional or defaulted, so a v1 record parses unchanged.
 */

import { z } from "zod";
import { CharacterIdSchema } from "./characters";
import { PlotCardIdSchema } from "./plot-cards";

export const ROLES = ["resistance", "spy"] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

/** Every mission card. Base games only ever hold the first two. */
export const MissionCardSchema = z.enum([
  "success",
  "fail",
  "rogue-success",
  "reverse",
  "chief-fail",
]);
export type MissionCard = z.infer<typeof MissionCardSchema>;

// ---------------------------------------------------------------------------
// Setup: variants, plot cards, modules
// ---------------------------------------------------------------------------

export const AssassinOptionsSchema = z.object({
  bodyGuard: z.boolean().default(false),
  deepCover: z.boolean().default(false),
  blindSpy: z.boolean().default(false),
  falseCommander: z.boolean().default(false),
});

export const SidesSchema = z.enum(["resistance", "spy", "both"]);
export type Sides = z.infer<typeof SidesSchema>;

export const HunterOptionsSchema = z.object({
  dummyAgent: z.boolean().default(false),
  coordinator: z.boolean().default(false),
  deepAgent: z.boolean().default(false),
  pretender: z.boolean().default(false),
  /** Optional Blame rule (needs Deep Agent + Pretender). */
  blame: z.boolean().default(false),
});

export const ModulesSchema = z.object({
  /** `null` = off. */
  assassin: AssassinOptionsSchema.nullable().default(null),
  trapper: z.boolean().default(false),
  /** `know`: the two Defectors know each other (the variant). */
  defector: z
    .object({ know: z.boolean().default(false) })
    .nullable()
    .default(null),
  rogue: z
    .object({ sides: SidesSchema.default("both") })
    .nullable()
    .default(null),
  sergeant: z.boolean().default(false),
  inquisitor: z.boolean().default(false),
  /** `spyHidden`: the optional rule — the spy Reverser isn't in the spy reveal. */
  reverser: z
    .object({ sides: SidesSchema.default("both"), spyHidden: z.boolean().default(false) })
    .nullable()
    .default(null),
  hunter: HunterOptionsSchema.nullable().default(null),
});
export type Modules = z.infer<typeof ModulesSchema>;

export const VariantsSchema = z.object({
  /** The leader picks which mission to attempt; mission 5 opens after two successes. */
  targeting: z.boolean().default(false),
  /** No spy reveal: spies don't know each other. */
  blindSpies: z.boolean().default(false),
  /** The Plot Thickens. */
  plotCards: z.boolean().default(false),
  modules: ModulesSchema.default(ModulesSchema.parse({})),
});
export type Variants = z.infer<typeof VariantsSchema>;
export type VariantsInput = z.input<typeof VariantsSchema>;

const Seat = z.number().int().min(0).max(9);
const MissionIndex = z.number().int().min(0).max(4);

// ---------------------------------------------------------------------------
// Proposals and missions
// ---------------------------------------------------------------------------

export const ProposalRecordSchema = z.object({
  leader: Seat,
  /** Which mission the team is for (always the next one without Targeting). */
  mission: MissionIndex,
  /** Seat indices, ascending. One more than the mission needs with Trapper. */
  team: z.array(Seat).min(2).max(6),
  /** `votes[seat]` = approved; `null` while the vote is open or when nobody wrote it down. */
  votes: z.array(z.boolean()).nullable(),
  /** Opinion Makers: seats whose votes were shown before the others voted. */
  earlyVoters: z.array(Seat).optional(),
  /** Sergeant module: the team member the leader made Sergeant. */
  sergeant: Seat.optional(),
  /** Hunter module: who holds the Investigator token. */
  investigator: Seat.optional(),
  /** Rogue module: who the leader gave the Watch token after approval. */
  watch: Seat.optional(),
  /** No Confidence: the seat that overturned this approved team. */
  overturnedBy: Seat.optional(),
  /** Talk lines said when it was proposed / when the votes came in (the feed's order). */
  talk: z.number().int().min(0).optional(),
  votedTalk: z.number().int().min(0).optional(),
});
export type ProposalRecord = z.infer<typeof ProposalRecordSchema>;

export const MissionResultSchema = z.object({
  /** Talk lines said when it was revealed (the feed's order). */
  talk: z.number().int().min(0).optional(),
  mission: MissionIndex,
  /** Whose cards counted (Trapper's set-aside member is not here). */
  team: z.array(Seat).min(2).max(6),
  /** Fail cards revealed, Chief Fails included. */
  fails: z.number().int().min(0).max(6),
  /** The revealed result (after any Reverse); `flips` change it afterwards. */
  success: z.boolean(),
  /** The other revealed cards, when a module adds them. */
  chiefFails: z.number().int().min(0).max(6).optional(),
  reverses: z.number().int().min(0).max(6).optional(),
  rogueSuccesses: z.number().int().min(0).max(6).optional(),
  /** Trapper: whose played card the leader set aside unseen by the rest. */
  setAside: Seat.optional(),
  /** In the Spotlight: a card played face up, public. */
  spotlight: z.object({ seat: Seat, card: MissionCardSchema }).optional(),
  /** Hunter accusations that turned this result over (each one flips it). */
  flips: z.number().int().min(0).max(4).optional(),
  /**
   * `cards[seat]` — who played what (after a Sergeant's switch), where known
   * (the replay log; a peek in a tabletop game). `null` for seats off the team
   * or unknown. Never present in a player view.
   */
  cards: z.array(MissionCardSchema.nullable()).optional(),
});
export type MissionResult = z.infer<typeof MissionResultSchema>;

// ---------------------------------------------------------------------------
// Module events (in play order within a round)
// ---------------------------------------------------------------------------

const Loyalty = RoleSchema;
/** What a Hunter Loyalty card shows. */
export const ChiefCardSchema = z.enum(["chief", "resistance-chief", "spy-chief", "not-a-chief"]);
export type ChiefCard = z.infer<typeof ChiefCardSchema>;

/**
 * `at` = how many proposals of this round had been made when it happened, so
 * readers can interleave events with proposals. Secret parts (`seen`, `shown`,
 * the switched card) are kept only for their viewer in a player view.
 */
export const RoundEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("loyalty-flip"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    change: z.boolean(),
  }),
  z.object({
    type: z.literal("plot-draw"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    leader: Seat,
    cards: z.array(PlotCardIdSchema),
  }),
  z.object({
    type: z.literal("plot-give"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    from: Seat,
    to: Seat,
    card: PlotCardIdSchema,
  }),
  /** A plot card used (discarded unless Opinion Maker). */
  z.object({
    type: z.literal("plot-play"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    seat: Seat,
    card: PlotCardIdSchema,
    /** Who it named (looked at / shown to / spotlit / taken from). */
    target: Seat.optional(),
    /** Take Responsibility: the card taken. */
    took: PlotCardIdSchema.optional(),
    /** Looks: the loyalty or mission card seen — secret to `viewer`. */
    seen: z.union([Loyalty, MissionCardSchema]).optional(),
    /** Who saw `seen` (the player, or for Establish Confidence / Open Up the target). */
    viewer: Seat.optional(),
  }),
  z.object({
    type: z.literal("plot-pass"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    seat: Seat,
    card: PlotCardIdSchema,
  }),
  z.object({
    type: z.literal("sergeant"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    sergeant: Seat,
    /** `null` = the Sergeant didn't switch anyone. */
    target: Seat.nullable(),
    /** The card the target had chosen — secret to the Sergeant. */
    seen: MissionCardSchema.optional(),
  }),
  z.object({
    type: z.literal("trapper"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    leader: Seat,
    target: Seat,
    seen: MissionCardSchema.optional(),
  }),
  z.object({
    type: z.literal("inquisitor"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    holder: Seat,
    target: Seat,
    seen: Loyalty.optional(),
  }),
  z.object({
    type: z.literal("investigation"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    investigator: Seat,
    target: Seat,
    shown: ChiefCardSchema.optional(),
  }),
  z.object({
    type: z.literal("accusation"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    hunter: Seat,
    /** The accusing side. */
    side: RoleSchema,
    target: Seat,
    correct: z.boolean(),
    early: z.boolean(),
  }),
  z.object({
    type: z.literal("blame"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    seat: Seat,
    target: Seat,
    correct: z.boolean(),
  }),
  z.object({
    type: z.literal("assassination"),
    at: z.number(),
    talk: z.number().int().min(0).optional(),
    assassin: Seat,
    target: Seat,
    correct: z.boolean(),
  }),
]);
export type RoundEvent = z.infer<typeof RoundEventSchema>;

export const RoundRecordSchema = z.object({
  /** Every proposal this round, in order; the approved one (if any) is last. */
  proposals: z.array(ProposalRecordSchema),
  /** The mission's result once it has been run. */
  result: MissionResultSchema.nullable(),
  /** Module and plot events, in order. */
  events: z.array(RoundEventSchema).optional(),
});
export type RoundRecord = z.infer<typeof RoundRecordSchema>;

/** One thing said at the table. Public. */
export const TalkLineSchema = z.object({
  seat: Seat,
  text: z.string().min(1).max(300),
  /** Round index and proposals made in it when said. */
  round: z.number().int().min(0),
  at: z.number().int().min(0),
});
export type TalkLine = z.infer<typeof TalkLineSchema>;

export const WinReasonSchema = z.enum([
  "three-successes",
  "three-fails",
  "five-rejections",
  /** Assassin module: the Commander was named / survived. */
  "commander-assassinated",
  "commander-survived",
  /** Hunter module: a correct accusation. */
  "chief-accused",
  /** Rogue module: a Rogue won alone. */
  "rogue",
]);
export type WinReason = z.infer<typeof WinReasonSchema>;

export const ResistanceRecordSchema = z.object({
  playerCount: z.number().int().min(5).max(10),
  /** Display names by seat, when known. */
  names: z.array(z.string().max(40)).optional(),
  variants: VariantsSchema,
  firstLeader: Seat,
  rounds: z.array(RoundRecordSchema),
  /** Everyone's DEALT loyalty — the replay log, or a tabletop game's end-of-game reveal. */
  roles: z.array(RoleSchema).nullable().optional(),
  /** Everyone's dealt character (v2). */
  characters: z.array(CharacterIdSchema).nullable().optional(),
  /** Everyone's loyalty at the end, after Defector switches and Blame (v2). */
  finalRoles: z.array(RoleSchema).nullable().optional(),
  winner: RoleSchema.nullable().optional(),
  winReason: WinReasonSchema.nullable().optional(),
  /** Rogue module: the Rogue who won alone. */
  rogueWinner: Seat.nullable().optional(),
  /** Table talk (v2). */
  talk: z.array(TalkLineSchema).optional(),
});
export type ResistanceRecord = z.infer<typeof ResistanceRecordSchema>;

/** The replay log: the full record plus its format tag and the deal's seed. */
export const ResistanceReplayLogSchema = ResistanceRecordSchema.extend({
  formatVersion: z.union([z.literal(1), z.literal(2)]),
  seed: z.number().int(),
  /** v2: per-decision AI notes (`ai/types.ts`), free-form at this level. */
  ai: z.unknown().optional(),
  /** The AI operatives' bill: model answers and what they cost (USD). */
  aiCost: z.object({ calls: z.number().int().min(0), usd: z.number().min(0) }).optional(),
});
export type ResistanceReplayLog = z.infer<typeof ResistanceReplayLogSchema>;

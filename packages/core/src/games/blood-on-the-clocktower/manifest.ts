import { z } from "zod";
import { defineManifest } from "../../machines/manifest";
import { BOTC_TIERS, type BotcTier } from "./online/ai/types.ts";
import { DemonSkillSchema, EditionSchema } from "./schema.ts";
import { MAX_PLAYERS, MIN_PLAYERS } from "./setup.ts";

/** Travellers a table may seat on top of its residents (owner, 2026-12-14: 16 + 4 + the Storyteller = 21 seats). */
export const MAX_TRAVELLERS = 4;

/** Room seat 0 is always the Storyteller. */
export const STORYTELLER_SEAT = 0;

/**
 * The scripted stand-in (`online/bots.ts`). Retired from the ladder: it is
 * what an AI seat falls back to (no AI key, a slow model, Bad Moon Rising),
 * and old games still name it.
 */
export const STAND_IN_STRATEGY = "dummy";

/** The AI ladder (`online/ai/`): a model per tier, chosen by the server. */
export const BOT_TIERS = BOTC_TIERS;
export const DEFAULT_BOT_TIER: BotcTier = "botc-regular";

export const BotcConfigSchema = z.object({
  edition: EditionSchema.default("trouble-brewing"),
  /** Bluff weighting for the Demon (a practised one gets bolder bluffs). */
  demonSkill: DemonSkillSchema.default("new"),
  /** How long the clock hand rests on each voter, in ms. */
  voteClockMs: z.number().int().min(500).max(10_000).default(1500),
  /** Private whispers between players during the day. */
  whispers: z.boolean().default(true),
  /** Whether the town square chat stays open while the town sleeps. */
  publicChatAtNight: z.boolean().default(false),
  /** The language the bots talk in (the square, whispers, accusations). The screens stay English. */
  language: z.enum(["en", "de"]).default("en"),
  /**
   * Whether a bot Storyteller runs the day on countdowns. Off (Singleplayer):
   * every part of the day waits until the people in the town say they're
   * ready, and the vote's clock hand stops at each of them until they vote.
   */
  timers: z.boolean().default(true),
});
export type BotcConfig = z.infer<typeof BotcConfigSchema>;

const MAX_SEATS = 1 + MAX_PLAYERS + MAX_TRAVELLERS;

// Online Blood on the Clocktower: a Storyteller (seat 0) and 5–16 residents
// plus up to 4 Travellers. Any seat may be a stand-in bot, so one person can
// play alone as the Storyteller or as a player (Trouble Brewing bots are AI;
// Bad Moon Rising ones still the stand-in). The phone companion (solo
// "Companion" card) needs none of this.
export const botcManifest = defineManifest({
  slug: "blood-on-the-clocktower",
  seats: { min: 1 + MIN_PLAYERS, max: MAX_SEATS },
  seatNames: ["Storyteller", ...Array.from({ length: MAX_SEATS - 1 }, (_, i) => `Player ${i + 1}`)],
  strategies: [
    {
      id: "botc-novice",
      label: "Novice",
      description: "Plays its character and talks, quickly; easy to read and easy to fool",
      difficulty: "Easy",
    },
    {
      id: "botc-regular",
      label: "Regular",
      description: "Shares what it learns, keeps its story straight and votes with a reason",
      difficulty: "Medium",
    },
    {
      id: "botc-veteran",
      label: "Veteran",
      description: "The strongest model: careful bluffs, sharp reads, slower and dearer",
      difficulty: "Hard",
    },
  ],
  retiredStrategies: [{ id: STAND_IN_STRATEGY, label: "Stand-in" }],
  defaultStrategy: DEFAULT_BOT_TIER,
  config: BotcConfigSchema,
});

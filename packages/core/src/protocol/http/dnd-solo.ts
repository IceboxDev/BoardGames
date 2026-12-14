/**
 * D&D Singleplayer wire protocol (`/api/dnd/solo/*`): the adventure shelf,
 * runs, the player's view of a run, DM turns (with the Roll pause), battle
 * commands and the live stream. The player view is built server-side and
 * NEVER carries DM-only data — unearned clues, flags, NPC secrets, monster
 * stat blocks (enemies show a wounded band, not hit points).
 */
import { z } from "zod";
import { BattleCommandSchema } from "../../games/dungeons-and-dragons/engine/commands";
import { CreatureDefSchema } from "../../games/dungeons-and-dragons/engine/creature";
import { ConditionSchema } from "../../games/dungeons-and-dragons/engine/effects";
import { EngineEventSchema } from "../../games/dungeons-and-dragons/engine/events";
import { GridMapSchema, PointSchema } from "../../games/dungeons-and-dragons/engine/grid";
import { AttitudeSchema } from "../../games/dungeons-and-dragons/pack/schema";
import { PartyMemberSchema, RunOptionsSchema } from "../../games/dungeons-and-dragons/run/state";

/* ------------------------------------------------------------- adventures */

export const PremadeSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  classId: z.string(),
  speciesId: z.string(),
  role: z.string(),
  persona: z.string(),
  portrait: z.string().nullable().default(null),
});

/** Where a published adventure's art file is served (to every member with online access). */
export function adventureArtUrl(fileId: string | null | undefined): string | null {
  return fileId && !fileId.startsWith("local:") ? `/api/dnd/solo/art/${fileId}` : null;
}

export const AdventureSummarySchema = z.object({
  id: z.string(),
  version: z.number().int(),
  title: z.string(),
  tagline: z.string(),
  blurb: z.string(),
  kind: z.enum(["one-shot", "campaign"]),
  levelRange: z.object({ min: z.number().int(), max: z.number().int() }),
  startLevel: z.number().int(),
  art: z.string().nullable(),
  premades: z.array(PremadeSummarySchema),
});
export type AdventureSummary = z.infer<typeof AdventureSummarySchema>;

export const ListAdventuresResponseSchema = z.object({
  adventures: z.array(AdventureSummarySchema),
});

/* ------------------------------------------------------------------- runs */

export const RunStatusSchema = z.enum(["active", "won", "lost", "abandoned"]);

export const RunSummarySchema = z.object({
  id: z.string(),
  packId: z.string(),
  adventureTitle: z.string(),
  heroName: z.string(),
  heroClass: z.string(),
  level: z.number().int(),
  status: RunStatusSchema,
  locationName: z.string(),
  chapterTitle: z.string(),
  updatedAt: z.string(),
  createdAt: z.string(),
  /** Multiplayer: the other people in this run (first names); empty for a solo run. */
  with: z.array(z.string()).default([]),
});
export type RunSummary = z.infer<typeof RunSummarySchema>;

export const ListRunsResponseSchema = z.object({ runs: z.array(RunSummarySchema) });

/**
 * A party member as the client sends it: a builder hero, a quick hero, or one of the
 * adventure's premades. Solo play never takes the group's tabletop sheets (the DM tool's).
 */
export const NewPartyMemberSchema = z.discriminatedUnion("kind", [
  PartyMemberSchema.options[0],
  z.object({
    kind: z.literal("premade"),
    premadeId: z.string(),
    control: z.enum(["player", "companion"]),
  }),
  /** Built server-side by core run/quick-hero.ts from four choices. */
  z.object({
    kind: z.literal("quick"),
    name: z.string().trim().min(1).max(40),
    speciesId: z.string(),
    classId: z.string(),
    backgroundId: z.string(),
    control: z.enum(["player", "companion"]),
  }),
]);
export type NewPartyMember = z.infer<typeof NewPartyMemberSchema>;

export const CreateRunRequestSchema = z.object({
  packId: z.string(),
  party: z.array(NewPartyMemberSchema).min(1).max(4),
  options: RunOptionsSchema,
});
export type CreateRunRequest = z.input<typeof CreateRunRequestSchema>;

export const CreateRunResponseSchema = z.object({ runId: z.string() });

/* ------------------------------------------------------- Multiplayer lobby */

export const MAX_GROUP_PLAYERS = 5;

/** A hero a member brings to the lobby: one of the adventure's premades or a quick hero. */
export const LobbyHeroSchema = z.discriminatedUnion("kind", [
  NewPartyMemberSchema.options[1].omit({ control: true }),
  NewPartyMemberSchema.options[2].omit({ control: true }),
]);
export type LobbyHero = z.infer<typeof LobbyHeroSchema>;

export const LobbySeatViewSchema = z.object({
  userId: z.string(),
  name: z.string(),
  picture: z.string().nullable(),
  hero: LobbyHeroSchema.nullable(),
  /** The hero's display line ("Brannoc — dwarf fighter"), null until picked. */
  heroLabel: z.string().nullable(),
});

export const LobbyViewSchema = z.object({
  id: z.string(),
  code: z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/),
  packId: z.string(),
  adventureTitle: z.string(),
  hostId: z.string(),
  you: z.string(),
  seats: z.array(LobbySeatViewSchema).max(MAX_GROUP_PLAYERS),
  /** Premade ids the host added as AI companions (party of at most 5 in all). */
  companions: z.array(z.string()),
  options: RunOptionsSchema,
  status: z.enum(["open", "started", "closed"]),
  runId: z.string().nullable(),
});
export type LobbyView = z.infer<typeof LobbyViewSchema>;

export const CreateLobbyRequestSchema = z.object({ packId: z.string(), options: RunOptionsSchema });
export const JoinLobbyRequestSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-HJ-NP-Z2-9]{6}$/, "A code is 6 letters and digits."),
});
export const LobbySeatRequestSchema = z.object({ hero: LobbyHeroSchema });
export const LobbyCompanionsRequestSchema = z.object({
  companions: z.array(z.string()).max(MAX_GROUP_PLAYERS - 1),
});
export const LobbyOptionsRequestSchema = z.object({ options: RunOptionsSchema });
export const LobbyResponseSchema = z.object({ lobby: LobbyViewSchema });
export const ListLobbiesResponseSchema = z.object({ lobbies: z.array(LobbyViewSchema) });
export const StartLobbyResponseSchema = z.object({ runId: z.string() });
export const AbandonRunResponseSchema = z.object({ ok: z.boolean() });

/* ------------------------------------------------------------ player view */

export const WoundSchema = z.enum(["unhurt", "hurt", "bloodied", "near-death", "down", "dead"]);

/** A party member: full sheet and live numbers. */
export const PartyUnitViewSchema = z.object({
  id: z.string(),
  def: CreatureDefSchema,
  hp: z.number().int(),
  tempHp: z.number().int(),
  conditions: z.array(ConditionSchema),
  effects: z.array(z.string()),
  concentration: z.string().nullable(),
  deathSaves: z.object({ successes: z.number().int(), failures: z.number().int() }),
  dead: z.boolean(),
  stable: z.boolean(),
  slotsLeft: z.array(z.number().int()),
  resourcesLeft: z.record(z.string(), z.number().int()),
  hitDiceLeft: z.record(z.string(), z.number().int()),
  pos: PointSchema.nullable(),
  control: z.enum(["player", "companion", "ai"]),
  xp: z.number().int(),
  nextLevelXp: z.number().int().nullable(),
  levelUp: z.boolean(),
  /** Multiplayer: the person playing this hero (null for an AI companion, or in a solo run). */
  player: z.string().nullable().default(null),
});
export type PartyUnitView = z.infer<typeof PartyUnitViewSchema>;

/** Anyone else on the field: what the party can see. */
export const OtherUnitViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  side: z.enum(["enemy", "ally", "neutral"]),
  size: z.string(),
  type: z.string(),
  wound: WoundSchema,
  conditions: z.array(ConditionSchema),
  pos: PointSchema.nullable(),
  /** SRD monster id when it is a stock creature (the compendium may show its public lore). */
  srdId: z.string().nullable(),
});
export type OtherUnitView = z.infer<typeof OtherUnitViewSchema>;

export const BattleViewSchema = z.object({
  map: GridMapSchema,
  mapArt: z.string().nullable(),
  round: z.number().int(),
  order: z.array(z.object({ id: z.string(), initiative: z.number().int() })),
  current: z.string(),
  turn: z.object({
    movement: z.number().int(),
    actionUsed: z.boolean(),
    bonusUsed: z.boolean(),
    attacksLeft: z.number().int(),
    extraActions: z.number().int(),
    multiattack: z.boolean(),
  }),
  reactionUsed: z.array(z.string()),
});
export type BattleView = z.infer<typeof BattleViewSchema>;

export const QuestViewSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  stages: z.array(z.object({ text: z.string(), done: z.boolean() })),
  done: z.boolean(),
});

export const NpcViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string(),
  appearance: z.string(),
  attitude: AttitudeSchema,
  portrait: z.string().nullable(),
});

export const LocationViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  readAloud: z.string(),
  scene: z.string().nullable(),
  exits: z.array(z.object({ to: z.string(), label: z.string(), visited: z.boolean() })),
  visited: z.boolean(),
});

export const RunViewSchema = z.object({
  id: z.string(),
  adventureTitle: z.string(),
  status: RunStatusSchema,
  seq: z.number().int(),
  options: RunOptionsSchema,
  /** The viewer's own hero. */
  hero: z.string(),
  /** Every person-played hero (more than one in Multiplayer). */
  heroes: z.array(z.string()).default([]),
  party: z.array(PartyUnitViewSchema),
  others: z.array(OtherUnitViewSchema),
  battle: BattleViewSchema.nullable(),
  chapter: z.object({ id: z.string(), title: z.string(), goal: z.string() }),
  location: LocationViewSchema,
  /** Every place the party has been (the location map). */
  atlas: z.array(LocationViewSchema),
  npcs: z.array(NpcViewSchema),
  clues: z.array(z.object({ id: z.string(), text: z.string() })),
  quests: z.array(QuestViewSchema),
  inventory: z.array(
    z.object({
      itemId: z.string().nullable(),
      name: z.string(),
      count: z.number().int(),
      carrier: z.string().nullable(),
      note: z.string(),
    }),
  ),
  cp: z.number().int(),
  time: z.object({ day: z.number().int(), minute: z.number().int() }),
  ending: z
    .object({ id: z.string(), title: z.string(), epilogue: z.string(), outcome: z.string() })
    .nullable(),
  autosaves: z.array(z.object({ seq: z.number().int(), label: z.string(), at: z.string() })),
  /** Why the DM can't speak right now (budget, AI off) — null when it can. */
  dmResting: z.string().nullable(),
});
export type RunView = z.infer<typeof RunViewSchema>;

/* -------------------------------------------------------------- the feed */

export const SpeechSchema = z.object({
  /** An NPC id, a party member id, or "dm". */
  who: z.string(),
  name: z.string(),
  text: z.string(),
});

export const TurnStatusSchema = z.enum([
  "processing",
  "awaiting-roll",
  "done",
  "error",
  "cancelled",
]);

/** A check the DM called for: the player presses Roll. */
export const PendingRollSchema = z.object({
  who: z.string(),
  whoName: z.string(),
  label: z.string(),
  reason: z.string(),
  dc: z.number().int().nullable(),
  advantage: z.enum(["advantage", "disadvantage", "normal"]),
  modifier: z.number().int(),
});
export type PendingRoll = z.infer<typeof PendingRollSchema>;

export const TurnViewSchema = z.object({
  id: z.string(),
  status: TurnStatusSchema,
  input: z.string(),
  narration: z.string(),
  speech: z.array(SpeechSchema),
  suggestions: z.array(z.string()),
  events: z.array(EngineEventSchema),
  pending: PendingRollSchema.nullable(),
  error: z.string().nullable(),
  createdAt: z.string(),
});
export type TurnView = z.infer<typeof TurnViewSchema>;

export const FeedResponseSchema = z.object({
  turns: z.array(TurnViewSchema),
  /** Events that happened outside DM turns (the player's battle moves, monster turns). */
  loose: z.array(z.object({ seq: z.number().int(), events: z.array(EngineEventSchema) })),
  hasMore: z.boolean(),
});
export type FeedResponse = z.infer<typeof FeedResponseSchema>;

export const GetRunResponseSchema = z.object({ run: RunViewSchema, feed: FeedResponseSchema });
export type GetRunResponse = z.infer<typeof GetRunResponseSchema>;

/* ------------------------------------------------------------- requests */

export const PostTurnRequestSchema = z.object({
  text: z.string().trim().min(1).max(1200),
  /** Spoken to someone in particular (an NPC or companion id) — or to the DM. */
  to: z.string().max(60).nullable().default(null),
});
/**
 * `turn` = the DM turn this line started. In Multiplayer, a line sent while the DM is still
 * speaking is queued instead (`turn` null, `queued` true) and answered in the DM's next turn.
 */
export const PostTurnResponseSchema = z.object({
  turn: TurnViewSchema.nullable(),
  queued: z.boolean().default(false),
});

export const PostRollResponseSchema = z.object({ turn: TurnViewSchema });

export const BattleRequestSchema = z.object({ cmd: BattleCommandSchema, seq: z.number().int() });
export const BattleResponseSchema = z.object({
  run: RunViewSchema,
  events: z.array(EngineEventSchema),
  refused: z.string().nullable(),
});

export const PlayerActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("short-rest"),
    hitDice: z.record(z.string(), z.number().int().min(0).max(20)),
  }),
  z.object({ type: z.literal("long-rest") }),
  z.object({
    type: z.literal("level-up"),
    unit: z.string(),
    hp: z.enum(["average", "roll"]),
    spells: z.array(z.string()).max(6),
    cantrips: z.array(z.string()).max(2),
  }),
  z.object({ type: z.literal("move-party"), to: z.string() }),
  z.object({ type: z.literal("flee") }),
]);
export type PlayerAction = z.infer<typeof PlayerActionSchema>;
export const PlayerActionRequestSchema = z.object({
  action: PlayerActionSchema,
  seq: z.number().int(),
});
export const PlayerActionResponseSchema = BattleResponseSchema;

export const RewindRequestSchema = z.object({ seq: z.number().int().min(0) });
export const RewindResponseSchema = z.object({ run: RunViewSchema });

/* --------------------------------------------------------------- stream */

export const SoloStreamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("connected") }),
  z.object({ type: z.literal("narration"), turnId: z.string(), text: z.string() }),
  z.object({ type: z.literal("turn"), turn: TurnViewSchema }),
  z.object({
    type: z.literal("events"),
    seq: z.number().int(),
    events: z.array(EngineEventSchema),
  }),
  z.object({ type: z.literal("run"), run: RunViewSchema }),
]);
export type SoloStreamEvent = z.infer<typeof SoloStreamEventSchema>;

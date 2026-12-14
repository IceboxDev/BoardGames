/**
 * An adventure pack: one preloaded module compiled into structured, playable
 * data — where things are, who is there, what they know, what fights break
 * out, what can be found and how the adventure can end. Compiled offline from
 * the stored module PDF (server scripts/dnd-pack-compile.ts), curated in the
 * admin Adventure desk, then PUBLISHED as an immutable version. Runs pin the
 * version they started on.
 *
 * Packs hold commercial module content: they live in the DB, never in git.
 */
import { z } from "zod";
import { AbilitySchema, ConditionSchema, DamageTypeSchema } from "../engine/effects";
import { GridMapSchema, PointSchema } from "../engine/grid";
import { MonsterSchema, SkillIdSchema } from "../srd/schema";

const Id = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9][a-z0-9-]*$/);
const Text = (max: number) => z.string().max(max);

export const PACK_FORMAT = 1;

/** A test the module states (or the compiler set) to learn or do something. */
export const CheckSchema = z.object({
  skill: SkillIdSchema.nullable(),
  ability: AbilitySchema,
  dc: z.number().int().min(1).max(35),
});
export type PackCheck = z.infer<typeof CheckSchema>;

export const AttitudeSchema = z.enum([
  "hostile",
  "unfriendly",
  "indifferent",
  "friendly",
  "helpful",
]);
export type Attitude = z.infer<typeof AttitudeSchema>;

/** Creatures in an encounter: an SRD monster id or one of the pack's custom stat blocks. */
export const CreatureRefSchema = z.object({
  ref: z.string().min(1).max(80),
  count: z.number().int().min(1).max(30),
  /** Display name override ("Dead Vine", "Marcus the guard captain"). */
  name: Text(80).optional(),
  /** Starting squares on the location's map (else the enemy spawn zone). */
  placement: z.array(PointSchema).optional(),
  /**
   * Whose side it is on: `enemy` (the default) fights the party; `ally` fights beside it (an NPC
   * who joins in); `bystander` takes no part (townsfolk to protect). Allies and bystanders
   * neither scale with the party nor count towards the fight's difficulty or XP.
   */
  side: z.enum(["enemy", "ally", "bystander"]).optional(),
});

export const DangerEntrySchema = z.object({
  min: z.number().int().min(1),
  max: z.number().int().min(1),
  text: Text(600),
  creatures: z.array(CreatureRefSchema),
});

export const EncounterSchema = z.object({
  id: Id,
  name: Text(120),
  location: Id,
  kind: z.enum(["combat", "social", "hazard", "trap"]),
  creatures: z.array(CreatureRefSchema),
  /** When it happens, in the module's words (the DM decides the moment). */
  trigger: Text(800),
  /** How the creatures fight (read by the DM and turned into tactic flags). */
  tactics: Text(1200),
  /** Machine-read tactics: "focus-casters", "flee-at-half", "regenerate-unless-fire", "no-retreat"… */
  tacticFlags: z.array(z.string().max(40)),
  /** The module's escalation table ("Further Danger — roll 1d6 each round"). */
  dangerTable: z
    .object({ die: z.string(), when: Text(300), entries: z.array(DangerEntrySchema) })
    .nullable(),
  /** Flag set when the encounter is won / resolved. */
  winFlag: Id.nullable(),
  /** Whether running away is a valid way out. */
  fleeable: z.boolean(),
  /** Surprise as the module stages it. */
  surprise: z.enum(["none", "party", "enemies"]).default("none"),
  /** Hazards/traps: the check to spot/avoid and what happens. */
  hazard: z
    .object({
      detect: CheckSchema.nullable(),
      /** A saving throw (ability + DC) each creature in it makes to avoid it. */
      avoid: CheckSchema.nullable(),
      effect: Text(800),
      damage: z
        .object({ dice: z.string().max(40), type: DamageTypeSchema })
        .nullable()
        .default(null),
      condition: ConditionSchema.nullable().default(null),
    })
    .nullable()
    .default(null),
  /** Flags that must hold for this encounter to be available. */
  requires: z.array(Id).default([]),
});
export type PackEncounter = z.infer<typeof EncounterSchema>;

export const ClueSchema = z.object({
  id: Id,
  /** The truth, DM-only until earned. */
  text: Text(1200),
  /** Ways the party can earn it (any one suffices). */
  earnedBy: z.array(
    z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("check"), check: CheckSchema, at: Id }),
      z.object({ kind: z.literal("npc"), npc: Id, attitude: AttitudeSchema }),
      z.object({ kind: z.literal("flag"), flag: Id }),
      z.object({ kind: z.literal("free"), at: Id }),
    ]),
  ),
  /** Set when the party learns it. */
  flag: Id,
});
export type PackClue = z.infer<typeof ClueSchema>;

export const NpcSchema = z.object({
  id: Id,
  name: Text(80),
  role: Text(120),
  appearance: Text(600),
  personality: Text(800),
  /** How they talk — vocabulary, cadence, tics. */
  voice: Text(400),
  goals: Text(600),
  /** What they will say freely. Secrets are clues with `kind: npc` earn rules. */
  knows: z.array(Text(500)).max(20),
  attitude: AttitudeSchema,
  /** Stat block: an SRD monster id ("commoner", "guard", "mage") or a custom one. */
  statblock: z.string().min(1).max(80),
  location: Id.nullable(),
  /** Portrait art file id (generated at compile). */
  portrait: z.string().max(80).nullable().default(null),
});
export type PackNpc = z.infer<typeof NpcSchema>;

export const ExitSchema = z.object({
  to: Id,
  label: Text(120),
  /** Hidden until found (secret door) — the check to find it. */
  hidden: CheckSchema.nullable().default(null),
  /** Flags required to pass (a locked door's key, a bargain struck). */
  requires: z.array(Id).default([]),
  /** Travel time in minutes (for rest/time bookkeeping). */
  minutes: z.number().int().min(0).max(10080).default(1),
});

export const FeatureSchema = z.object({
  id: Id,
  name: Text(120),
  /** What a careful look shows (DM-facing description). */
  text: Text(1000),
  /** Investigating it with this check reveals `reveals` (a clue id) or the text. */
  check: CheckSchema.nullable().default(null),
  reveals: Id.nullable().default(null),
});

export const LocationSchema = z.object({
  id: Id,
  name: Text(120),
  chapter: Id,
  /** The module's boxed text on arrival — read aloud verbatim. */
  readAloud: Text(4000),
  /** DM-only description: what is really here. */
  description: Text(4000),
  exits: z.array(ExitSchema),
  features: z.array(FeatureSchema),
  npcs: z.array(Id),
  encounters: z.array(Id),
  treasure: z.array(Id),
  /** Battle map (null = no tactical fight expected here; an ad-hoc map is generated if one breaks out). */
  map: GridMapSchema.nullable(),
  mapArt: z.string().max(80).nullable().default(null),
  scene: z.string().max(80).nullable().default(null),
  spawn: z.object({ party: z.array(PointSchema), enemies: z.array(PointSchema) }),
  light: z.enum(["bright", "dim", "dark"]).default("bright"),
  /** Read-aloud for leaving/returning, environmental notes. */
  notes: Text(1500).default(""),
});
export type PackLocation = z.infer<typeof LocationSchema>;

export const TreasureSchema = z.object({
  id: Id,
  name: Text(120),
  /** SRD item id when it is a known item; null for unique/mundane loot. */
  itemId: z.string().max(80).nullable(),
  text: Text(800),
  valueCp: z.number().int().min(0),
  count: z.number().int().min(1).max(1000).default(1),
  location: Id,
  hidden: CheckSchema.nullable().default(null),
  requires: z.array(Id).default([]),
});
export type PackTreasure = z.infer<typeof TreasureSchema>;

export const QuestSchema = z.object({
  id: Id,
  title: Text(120),
  summary: Text(800),
  stages: z.array(z.object({ id: Id, text: Text(400), doneWhen: Id })),
  rewards: z.object({
    xp: z.number().int().min(0),
    cp: z.number().int().min(0),
    items: z.array(z.string().max(80)),
  }),
  /** Given when this flag is set (null = from the start). */
  startsWhen: Id.nullable().default(null),
});
export type PackQuest = z.infer<typeof QuestSchema>;

export const EndingSchema = z.object({
  id: Id,
  title: Text(120),
  /** All of these flags hold. */
  when: z.array(Id).min(1),
  /** The epilogue, read aloud. */
  epilogue: Text(4000),
  outcome: z.enum(["triumph", "victory", "mixed", "defeat"]),
});

export const ChapterSchema = z.object({
  id: Id,
  title: Text(120),
  summary: Text(1500),
  /** Where the party starts the chapter. */
  start: Id,
  goal: Text(600),
});

export const PremadeSchema = z.object({
  id: Id,
  /** Builder input (SRD species/class/background…) — see engine/character.ts BuilderInput. */
  builder: z.object({
    name: Text(80),
    speciesId: z.string(),
    classId: z.string(),
    subclassId: z.string().nullable().default(null),
    backgroundId: z.string(),
    abilities: z.object({
      str: z.number().int(),
      dex: z.number().int(),
      con: z.number().int(),
      int: z.number().int(),
      wis: z.number().int(),
      cha: z.number().int(),
    }),
    skills: z.array(SkillIdSchema),
    expertise: z.array(SkillIdSchema).default([]),
    equipment: z.array(z.string()),
    cantrips: z.array(z.string()).default([]),
    spells: z.array(z.string()).default([]),
    fightingStyle: z.string().nullable().default(null),
  }),
  persona: Text(2000),
  /** What role it fills in a party: "frontline", "healer", "scout", "arcane". */
  role: z.string().max(30),
  /** Portrait art (`local:<key>` in a draft, a file id once published). */
  portrait: z.string().max(80).nullable().default(null),
});
export type Premade = z.infer<typeof PremadeSchema>;

export const AdventurePackSchema = z.object({
  format: z.literal(PACK_FORMAT),
  meta: z.object({
    id: Id,
    title: Text(160),
    tagline: Text(240),
    blurb: Text(1500),
    kind: z.enum(["one-shot", "campaign"]),
    levelRange: z.object({
      min: z.number().int().min(1).max(20),
      max: z.number().int().min(1).max(20),
    }),
    startLevel: z.number().int().min(1).max(20),
    /** The source campaign row in the DM tool (dnd_campaigns.id). */
    sourceCampaignId: z.string().nullable(),
    art: z.string().max(80).nullable().default(null),
  }),
  /** Compact canon for the DM agent's cached prompt: premise, factions, truths, tone. */
  digest: Text(8000),
  /** Tone and table rules the DM keeps (horror-light, no gore, …). */
  tone: Text(1000),
  chapters: z.array(ChapterSchema).min(1),
  start: Id,
  locations: z.array(LocationSchema).min(1),
  npcs: z.array(NpcSchema),
  encounters: z.array(EncounterSchema),
  clues: z.array(ClueSchema),
  treasure: z.array(TreasureSchema),
  quests: z.array(QuestSchema),
  flags: z.array(z.object({ id: Id, description: Text(300), initial: z.boolean().default(false) })),
  endings: z.array(EndingSchema).min(1),
  customMonsters: z.array(MonsterSchema),
  premades: z.array(PremadeSchema),
  /** Conditions the module imposes on arrival etc. are DM judgement; this only lists what exists. */
  conditionsUsed: z.array(ConditionSchema).default([]),
});
export type AdventurePack = z.infer<typeof AdventurePackSchema>;

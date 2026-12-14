/**
 * One playthrough of one adventure pack: the whole world (creatures, battle,
 * dice state) plus the story's state — where the party is, what it knows,
 * whom it has met, what it carries, which quests and flags hold.
 *
 * A run is event-sourced: the server stores the START (pack version, party,
 * seed, options) and every RunCommand; `replayRun` rebuilds the state
 * exactly. Snapshots are a cache, never the truth.
 */
import { z } from "zod";
import { rngStateFromSeed } from "../../../lib/rng";
import { CharacterSheetSchema } from "../../../protocol/http/dnd";
import { type BuilderInput, buildCharacter, compileSheet } from "../engine/character";
import { freshState, type Unit } from "../engine/creature";
import { WorldSchema } from "../engine/world";
import type { AdventurePack } from "../pack/schema";
import { AttitudeSchema } from "../pack/schema";
import { SkillIdSchema } from "../srd/schema";

export const RUN_FORMAT = 1;

export const DifficultySchema = z.enum(["story", "standard", "deadly"]);
export type RunDifficulty = z.infer<typeof DifficultySchema>;

export const RunOptionsSchema = z.object({
  /** story: no character death (a fallen hero wakes at 1 HP after the fight); deadly: encounters +50 % HP. */
  difficulty: DifficultySchema.default("standard"),
  language: z.enum(["en", "de"]).default("en"),
  narration: z.enum(["brief", "standard", "rich"]).default("standard"),
});
export type RunOptions = z.infer<typeof RunOptionsSchema>;

/** How a party member enters the run. */
export const PartyMemberSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("builder"),
    id: z.string().min(1).max(40),
    control: z.enum(["player", "companion"]),
    input: z.object({
      name: z.string().min(1).max(80),
      speciesId: z.string(),
      classId: z.string(),
      subclassId: z.string().nullable().default(null),
      backgroundId: z.string(),
      abilities: z.object({
        str: z.number().int().min(3).max(20),
        dex: z.number().int().min(3).max(20),
        con: z.number().int().min(3).max(20),
        int: z.number().int().min(3).max(20),
        wis: z.number().int().min(3).max(20),
        cha: z.number().int().min(3).max(20),
      }),
      skills: z.array(SkillIdSchema).max(8),
      expertise: z.array(SkillIdSchema).max(6).default([]),
      equipment: z.array(z.string()).max(30),
      cantrips: z.array(z.string()).max(8).default([]),
      spells: z.array(z.string()).max(40).default([]),
      fightingStyle: z.string().nullable().default(null),
      persona: z.string().max(2000).default(""),
      portrait: z.string().max(400).nullable().default(null),
    }),
  }),
  z.object({
    kind: z.literal("sheet"),
    id: z.string().min(1).max(40),
    control: z.enum(["player", "companion"]),
    characterId: z.string(),
    name: z.string().min(1).max(80),
    sheet: CharacterSheetSchema,
  }),
]);
export type PartyMember = z.infer<typeof PartyMemberSchema>;

export const RunStartSchema = z.object({
  packId: z.string(),
  packVersion: z.number().int().min(1),
  seed: z.number().int(),
  party: z.array(PartyMemberSchema).min(1).max(4),
  options: RunOptionsSchema,
  /** Multiplayer: which member plays each person-played hero (unit id → user id). */
  controllers: z.record(z.string(), z.string()).default({}),
});
export type RunStart = z.infer<typeof RunStartSchema>;

export const InventoryItemSchema = z.object({
  /** SRD item id, or null for unique loot. */
  itemId: z.string().nullable(),
  name: z.string(),
  count: z.number().int().min(0),
  /** Who carries it (unit id) — null = the party pack. */
  carrier: z.string().nullable(),
  note: z.string().max(400).default(""),
});

export const RunStateSchema = z.object({
  format: z.literal(RUN_FORMAT),
  /**
   * Fights are trimmed to the party's XP budget (level and size) unless the difficulty is
   * "deadly". Runs from before 2026-12-14 have it off, so their logs replay as they were played.
   */
  balance: z.boolean().default(false),
  packId: z.string(),
  packVersion: z.number().int(),
  options: RunOptionsSchema,
  world: WorldSchema,
  /** The host's hero (the only one in a solo run). */
  hero: z.string(),
  /** Every hero a person plays, in seat order (Multiplayer). Empty in runs made before it = [hero]. */
  heroes: z.array(z.string()).default([]),
  /** Who plays each person-played hero: unit id → user id (Multiplayer). Empty in a solo run. */
  controllers: z.record(z.string(), z.string()).default({}),
  party: z.array(z.string()),
  /** How each builder-made party member was built (level-ups rebuild from it). */
  builds: z.record(z.string(), PartyMemberSchema),
  chapter: z.string(),
  location: z.string(),
  visited: z.array(z.string()),
  flags: z.record(z.string(), z.boolean()),
  clues: z.array(z.string()),
  npcsMet: z.array(z.string()),
  attitudes: z.record(z.string(), AttitudeSchema),
  /** Encounters resolved and how. */
  encounters: z.record(z.string(), z.enum(["won", "fled", "parley", "avoided", "lost"])),
  /** The running encounter (with a battle in world.battle) — null in exploration. */
  activeEncounter: z.string().nullable(),
  found: z.array(z.string()),
  treasureTaken: z.array(z.string()),
  inventory: z.array(InventoryItemSchema),
  cp: z.number().int().min(0),
  quests: z.record(
    z.string(),
    z.object({ given: z.boolean(), stagesDone: z.array(z.string()), done: z.boolean() }),
  ),
  xp: z.record(z.string(), z.number().int().min(0)),
  /** Party members with a level-up waiting for the player's choices. */
  levelUps: z.array(z.string()),
  time: z.object({ day: z.number().int().min(1), minute: z.number().int().min(0).max(1439) }),
  status: z.enum(["active", "won", "lost", "abandoned"]),
  ending: z.string().nullable(),
  /** Number of commands applied — the event log's length; autosave points are seq numbers. */
  seq: z.number().int().min(0),
  lastRest: z.object({ short: z.number().int(), long: z.number().int() }),
});
export type RunState = z.infer<typeof RunStateSchema>;

/** 2024 XP thresholds per level (index = level − 1). */
export const LEVEL_XP = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000,
  195000, 225000, 265000, 305000, 355000,
] as const;

export function levelForXp(xp: number): number {
  let lvl = 1;
  for (let i = 0; i < LEVEL_XP.length; i++) if (xp >= (LEVEL_XP[i] ?? Infinity)) lvl = i + 1;
  return lvl;
}

export function memberDef(m: PartyMember, level: number) {
  if (m.kind === "builder") {
    const { portrait, ...rest } = m.input;
    const input: BuilderInput = { id: m.id, ...rest, level, ...(portrait ? { portrait } : {}) };
    return buildCharacter(input);
  }
  return compileSheet(m.sheet, m.id, m.name).def;
}

/** A fresh run at the pack's start. */
export function createRun(
  pack: AdventurePack,
  start: Omit<RunStart, "controllers"> & { controllers?: RunStart["controllers"] },
): RunState {
  const units: Record<string, Unit> = {};
  const builds: Record<string, PartyMember> = {};
  const xp: Record<string, number> = {};
  let hero = "";
  for (const m of start.party) {
    const def = memberDef(
      m,
      m.kind === "builder" ? pack.meta.startLevel : (m.sheet.level ?? pack.meta.startLevel),
    );
    units[m.id] = { def, st: freshState(def), side: "party", control: m.control };
    builds[m.id] = m;
    xp[m.id] = LEVEL_XP[(def.level ?? 1) - 1] ?? 0;
    if (m.control === "player" && hero === "") hero = m.id;
  }
  if (hero === "") hero = start.party[0]?.id ?? "";
  const heroes = start.party.filter((m) => m.control === "player").map((m) => m.id);
  const startLoc = pack.locations.find((l) => l.id === pack.start);
  const quests: RunState["quests"] = {};
  for (const q of pack.quests)
    quests[q.id] = { given: q.startsWhen === null, stagesDone: [], done: false };
  const attitudes: RunState["attitudes"] = {};
  for (const n of pack.npcs) attitudes[n.id] = n.attitude;
  return {
    format: RUN_FORMAT,
    balance: true,
    packId: pack.meta.id,
    packVersion: start.packVersion,
    options: start.options,
    world: { units, battle: null, rngState: rngStateFromSeed(start.seed) },
    hero,
    heroes: heroes.length > 0 ? heroes : [hero],
    controllers: { ...(start.controllers ?? {}) },
    party: start.party.map((m) => m.id),
    builds,
    chapter: startLoc?.chapter ?? pack.chapters[0]?.id ?? "",
    location: pack.start,
    visited: [pack.start],
    flags: Object.fromEntries(pack.flags.map((f) => [f.id, f.initial])),
    clues: [],
    npcsMet: [],
    attitudes,
    encounters: {},
    activeEncounter: null,
    found: [],
    treasureTaken: [],
    inventory: [],
    cp: 0,
    quests,
    xp,
    levelUps: [],
    time: { day: 1, minute: 8 * 60 },
    status: "active",
    ending: null,
    seq: 0,
    lastRest: { short: -1, long: -1 },
  };
}

/** Every hero a person plays (a run from before Multiplayer has only `hero`). */
export function heroesOf(s: Pick<RunState, "hero" | "heroes">): string[] {
  return s.heroes.length > 0 ? s.heroes : [s.hero];
}

/** Who plays a unit (null = the run's owner in a solo run, or an AI). */
export function controllerOf(s: Pick<RunState, "controllers">, unitId: string): string | null {
  return s.controllers[unitId] ?? null;
}

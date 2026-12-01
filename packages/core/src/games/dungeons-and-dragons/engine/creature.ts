/**
 * A creature as the engine sees it: a static stat block (`CreatureDef`, built
 * from an SRD monster, an imported character sheet or the hero builder) plus
 * its changing `CreatureState`. PCs, companions, NPCs and monsters are all the
 * same shape, so every rule applies to everyone the same way.
 */
import { z } from "zod";
import type { Monster } from "../srd/schema";
import { SensesSchema, SpeedSchema, TraitSchema } from "../srd/schema";
import {
  AbilitySchema,
  ActionDefSchema,
  ConditionSchema,
  DamageTypeSchema,
  DurationSchema,
  SizeSchema,
} from "./effects";
import { PointSchema } from "./grid";
import {
  ABILITY_KEYS,
  type AbilityKey,
  abilityMod,
  type Condition,
  SKILL_ABILITY,
  SKILL_IDS,
  type SkillId,
} from "./types";

export const SkillMapSchema = z.partialRecord(z.enum(SKILL_IDS), z.number().int());

export const SpellcastingSchema = z.object({
  ability: AbilitySchema,
  dc: z.number().int(),
  attackBonus: z.number().int(),
  /** Slots per level 1–9 (index 0 = level 1). */
  slots: z.array(z.number().int().min(0)).length(9),
  /** Warlock Pact Magic: all slots one level, refreshed on a short rest. */
  pact: z
    .object({ level: z.number().int().min(1).max(5), count: z.number().int().min(0) })
    .optional(),
  /** Spells known / prepared (SRD ids). */
  spells: z.array(z.string()),
  cantrips: z.array(z.string()),
  /** Innate spells: at will, or N per day. */
  atWill: z.array(z.string()).default([]),
  perDay: z.record(z.string(), z.number().int().min(1)).default({}),
  /** Caster level for cantrip scaling (character level, or the monster's CR-based level). */
  casterLevel: z.number().int().min(1).max(20),
});
export type Spellcasting = z.infer<typeof SpellcastingSchema>;

export const ResourceSchema = z.object({
  max: z.number().int().min(0),
  recharge: z.enum(["short", "long", "turn", "dawn"]),
  /** Optional die (Bardic Inspiration d6, Superiority d8). */
  die: z.string().optional(),
});

/** Where a creature's stat block came from — for the sheet view and the DM brief. */
export const CreatureSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("srd-monster"), id: z.string() }),
  z.object({ kind: z.literal("sheet"), characterId: z.string() }),
  z.object({ kind: z.literal("builder") }),
  z.object({ kind: z.literal("pack"), id: z.string() }),
]);

export const CreatureDefSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  source: CreatureSourceSchema,
  size: SizeSchema,
  type: z.string(),
  abilities: z.object({
    str: z.number().int(),
    dex: z.number().int(),
    con: z.number().int(),
    int: z.number().int(),
    wis: z.number().int(),
    cha: z.number().int(),
  }),
  proficiency: z.number().int().min(0).max(9),
  /** Character level (PCs) or null (monsters). */
  level: z.number().int().min(1).max(20).nullable(),
  cr: z.number().min(0).max(30).nullable(),
  xp: z.number().int().min(0),
  maxHp: z.number().int().min(1),
  ac: z.number().int().min(1).max(40),
  speed: SpeedSchema,
  /** Save modifiers for all six abilities (proficiency already included). */
  saves: z.object({
    str: z.number().int(),
    dex: z.number().int(),
    con: z.number().int(),
    int: z.number().int(),
    wis: z.number().int(),
    cha: z.number().int(),
  }),
  /** Skill totals — only listed ones differ from the bare ability modifier. */
  skills: SkillMapSchema,
  initiative: z.number().int(),
  resist: z.array(DamageTypeSchema),
  vulnerable: z.array(DamageTypeSchema),
  immune: z.array(DamageTypeSchema),
  conditionImmune: z.array(ConditionSchema),
  senses: SensesSchema,
  languages: z.string(),
  traits: z.array(TraitSchema),
  actions: z.array(ActionDefSchema),
  bonusActions: z.array(ActionDefSchema),
  reactions: z.array(ActionDefSchema),
  legendaryActions: z.array(ActionDefSchema),
  legendaryPerRound: z.number().int().min(0).max(5),
  spellcasting: SpellcastingSchema.nullable(),
  /** Engine-implemented class/species features by id (engine/classes.ts). */
  features: z.array(z.string()),
  /** Class levels for multiclass-aware features, e.g. { rogue: 3 }. */
  classes: z.record(z.string(), z.number().int().min(1).max(20)),
  resources: z.record(z.string(), ResourceSchema),
  /** Hit dice by die size, e.g. { "d8": 3 }. */
  hitDice: z.record(z.string(), z.number().int().min(0)),
  /** Abilities the engine cannot execute, verbatim — the DM adjudicates them. */
  narrative: z.array(z.string()),
  /** Personality/backstory for companions and NPCs (DM + companion brains). */
  persona: z.string().max(3000).optional(),
  portrait: z.string().max(400).optional(),
});
export type CreatureDef = z.infer<typeof CreatureDefSchema>;

export const ActiveConditionSchema = z.object({
  condition: ConditionSchema,
  /** Who imposed it (a creature id) — for "frightened of", "charmed by", grapples. */
  source: z.string().nullable(),
  duration: DurationSchema.nullable(),
  /** Rounds remaining for round/minute durations (1 minute = 10 rounds). */
  roundsLeft: z.number().int().nullable(),
  repeatSave: z.object({ ability: AbilitySchema, dc: z.number().int() }).nullable(),
  /** The concentration spell that holds it (ends with the spell). */
  spellId: z.string().nullable(),
  /** Escape DC for grapples. */
  escapeDc: z.number().int().nullable(),
});
export type ActiveCondition = z.infer<typeof ActiveConditionSchema>;

/** A timed buff/debuff that is not one of the 15 conditions (Bless, Rage, Dodge…). */
export const ActiveEffectSchema = z.object({
  id: z.string(),
  name: z.string(),
  source: z.string().nullable(),
  spellId: z.string().nullable(),
  roundsLeft: z.number().int().nullable(),
  /** Ends at the start/end of this creature's next turn. */
  endsAt: z.enum(["start-of-turn", "end-of-turn"]).nullable(),
  endsOnTurnOf: z.string().nullable(),
  /** Mechanical modifiers the engine applies (keys in engine/modifiers.ts). */
  mods: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
});
export type ActiveEffect = z.infer<typeof ActiveEffectSchema>;

export const CreatureStateSchema = z.object({
  hp: z.number().int(),
  tempHp: z.number().int().min(0),
  conditions: z.array(ActiveConditionSchema),
  effects: z.array(ActiveEffectSchema),
  exhaustion: z.number().int().min(0).max(6),
  concentration: z
    .object({ spellId: z.string(), roundsLeft: z.number().int().nullable() })
    .nullable(),
  deathSaves: z.object({
    successes: z.number().int().min(0).max(3),
    failures: z.number().int().min(0).max(3),
  }),
  stable: z.boolean(),
  dead: z.boolean(),
  /** Spell slots used per level 1–9. */
  slotsUsed: z.array(z.number().int().min(0)).length(9),
  pactUsed: z.number().int().min(0),
  resourcesUsed: z.record(z.string(), z.number().int().min(0)),
  /** Recharge abilities currently spent (action id → true). */
  spent: z.record(z.string(), z.boolean()),
  /** Per-day uses (innate spells, per-day actions). */
  perDayUsed: z.record(z.string(), z.number().int().min(0)),
  hitDiceUsed: z.record(z.string(), z.number().int().min(0)),
  /** Position on the battle map (top-left square), when a battle is running. */
  pos: PointSchema.nullable(),
  /** Hidden from enemies (Hide action) — broken by attacking or being found. */
  hidden: z.boolean(),
});
export type CreatureState = z.infer<typeof CreatureStateSchema>;

export const UnitSchema = z.object({
  def: CreatureDefSchema,
  st: CreatureStateSchema,
  side: z.enum(["party", "enemy", "neutral"]),
  /** Who decides its moves: the player, a companion brain, or the engine's tactics. */
  control: z.enum(["player", "companion", "ai"]),
});
export type Unit = z.infer<typeof UnitSchema>;

export function freshState(def: CreatureDef, hp = def.maxHp): CreatureState {
  return {
    hp,
    tempHp: 0,
    conditions: [],
    effects: [],
    exhaustion: 0,
    concentration: null,
    deathSaves: { successes: 0, failures: 0 },
    stable: false,
    dead: false,
    slotsUsed: [0, 0, 0, 0, 0, 0, 0, 0, 0],
    pactUsed: 0,
    resourcesUsed: {},
    spent: {},
    perDayUsed: {},
    hitDiceUsed: {},
    pos: null,
    hidden: false,
  };
}

/* --------------------------------------------------------------- queries */

export function hasCondition(u: Unit, c: Condition): boolean {
  if (u.st.conditions.some((x) => x.condition === c)) return true;
  // Implied conditions (PHB): paralyzed/petrified/stunned/unconscious → incapacitated.
  if (c === "incapacitated") {
    return u.st.conditions.some((x) =>
      ["paralyzed", "petrified", "stunned", "unconscious"].includes(x.condition),
    );
  }
  return false;
}

export function hasHook(u: Unit, hook: string): boolean {
  return u.def.traits.some((t) => t.hooks.includes(hook));
}

export function hasFeature(u: Unit, feature: string): boolean {
  return u.def.features.includes(feature);
}

export function effectMod(u: Unit, mod: string): number {
  let sum = 0;
  for (const e of u.st.effects) {
    const v = e.mods[mod];
    if (typeof v === "number") sum += v;
  }
  return sum;
}

export function hasEffectFlag(u: Unit, mod: string): boolean {
  return u.st.effects.some((e) => e.mods[mod] === true);
}

export function isDown(u: Unit): boolean {
  return u.st.dead || u.st.hp <= 0;
}

export function isActive(u: Unit): boolean {
  return !isDown(u) && !hasCondition(u, "incapacitated");
}

export function saveMod(u: Unit, a: AbilityKey): number {
  return u.def.saves[a] + effectMod(u, "save") + effectMod(u, `save.${a}`);
}

export function skillMod(u: Unit, s: SkillId): number {
  const base = u.def.skills[s] ?? abilityMod(u.def.abilities[SKILL_ABILITY[s]]);
  return base + effectMod(u, "check") + effectMod(u, `skill.${s}`);
}

export function abilityCheckMod(u: Unit, a: AbilityKey): number {
  return abilityMod(u.def.abilities[a]) + effectMod(u, "check");
}

export function passive(u: Unit, s: SkillId): number {
  return 10 + skillMod(u, s);
}

export function currentAc(u: Unit): number {
  return u.def.ac + effectMod(u, "ac");
}

export function slotsLeft(u: Unit, level: number): number {
  const sc = u.def.spellcasting;
  if (!sc) return 0;
  const regular = (sc.slots[level - 1] ?? 0) - (u.st.slotsUsed[level - 1] ?? 0);
  const pact = sc.pact && sc.pact.level === level ? sc.pact.count - u.st.pactUsed : 0;
  return Math.max(0, regular) + Math.max(0, pact);
}

export function resourceLeft(u: Unit, id: string): number {
  const r = u.def.resources[id];
  if (!r) return 0;
  return Math.max(0, r.max - (u.st.resourcesUsed[id] ?? 0));
}

export function speedOf(u: Unit): number {
  if (hasCondition(u, "grappled") || hasCondition(u, "restrained")) return 0;
  if (u.st.exhaustion > 0) return Math.max(0, u.def.speed.walk - 5 * u.st.exhaustion);
  return Math.max(0, u.def.speed.walk + effectMod(u, "speed"));
}

/* ----------------------------------------------------------- conversion */

/** Rough caster level for a monster's cantrip scaling: CR → level. */
function monsterCasterLevel(cr: number): number {
  return Math.max(1, Math.min(20, Math.round(cr * 1.5) || 1));
}

/** An SRD monster as an engine creature. */
export function creatureFromMonster(m: Monster, id: string, name = m.name): CreatureDef {
  const saves = {} as Record<AbilityKey, number>;
  for (const a of ABILITY_KEYS) saves[a] = m.saves[a] ?? abilityMod(m.abilities[a]);
  const sc = m.spellcasting;
  return {
    id,
    name,
    source: { kind: "srd-monster", id: m.id },
    size: m.size,
    type: m.type,
    abilities: m.abilities,
    proficiency: m.proficiency,
    level: null,
    cr: m.cr,
    xp: m.xp,
    maxHp: m.hp,
    ac: m.ac,
    speed: m.speed,
    saves,
    skills: m.skills,
    initiative: abilityMod(m.abilities.dex),
    resist: m.resist,
    vulnerable: m.vulnerable,
    immune: m.immune,
    conditionImmune: m.conditionImmune,
    senses: m.senses,
    languages: m.languages,
    traits: m.traits,
    actions: m.actions,
    bonusActions: m.bonusActions,
    reactions: m.reactions,
    legendaryActions: m.legendaryActions,
    legendaryPerRound: m.legendaryPerRound,
    spellcasting: sc
      ? {
          ability: sc.ability,
          dc: sc.dc,
          attackBonus: sc.attackBonus,
          slots: [0, 0, 0, 0, 0, 0, 0, 0, 0],
          spells: [],
          cantrips: [],
          atWill: sc.spells.filter((s) => s.usage.kind === "at-will").map((s) => s.spellId),
          perDay: Object.fromEntries(
            sc.spells.flatMap((s) =>
              s.usage.kind === "per-day" ? [[s.spellId, s.usage.times]] : [],
            ),
          ),
          casterLevel: monsterCasterLevel(m.cr),
        }
      : null,
    features: [],
    classes: {},
    resources: {},
    hitDice: {},
    narrative: m.damageNote ? [`Damage: ${m.damageNote}`] : [],
  };
}

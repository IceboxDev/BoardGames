/**
 * The effect DSL: what an action, spell or trait DOES, as data the engine can
 * execute. Monster actions, SRD spells and PC attacks all compile into it.
 *
 * Anything the DSL cannot express is kept as a `narrative` effect carrying the
 * rules text verbatim — the engine resolves what it can and hands the rest to
 * the DM agent to adjudicate in words (never in numbers it invents).
 *
 * Zod-first: these shapes live in a run's persisted state and travel to the
 * client, so the schema is the single source of truth (types via z.infer).
 */
import { z } from "zod";
import { ABILITY_KEYS, CONDITIONS, DAMAGE_TYPES, SIZES } from "./types";

export const AbilitySchema = z.enum(ABILITY_KEYS);
export const DamageTypeSchema = z.enum(DAMAGE_TYPES);
export const ConditionSchema = z.enum(CONDITIONS);
export const SizeSchema = z.enum(SIZES);

/** A dice expression string the engine can parse ("2d6+3", "8d6"). */
export const DiceTextSchema = z.string().min(1).max(40);

export const AreaSchema = z.object({
  shape: z.enum(["sphere", "cube", "cone", "line", "cylinder", "emanation"]),
  /** Radius (sphere/cylinder/emanation), side (cube), length (cone/line), in feet. */
  size: z.number().int().min(5).max(5280),
  /** Line width in feet (default 5). */
  width: z.number().int().min(5).max(100).optional(),
});
export type Area = z.infer<typeof AreaSchema>;

export const DurationSchema = z.object({
  unit: z.enum([
    "instant",
    "round",
    "minute",
    "hour",
    "day",
    "end-of-turn",
    "start-of-turn",
    "until-removed",
  ]),
  amount: z.number().int().min(0).max(10000).default(1),
  /** Whose turn an end-of-turn/start-of-turn duration counts. */
  turnOf: z.enum(["source", "target"]).default("target"),
});
export type Duration = z.infer<typeof DurationSchema>;

export const DamageEffectSchema = z.object({
  kind: z.literal("damage"),
  dice: DiceTextSchema,
  type: DamageTypeSchema,
});

export const ConditionEffectSchema = z.object({
  kind: z.literal("condition"),
  condition: ConditionSchema,
  duration: DurationSchema.optional(),
  /** The target repeats this save at the end of each of its turns to end it. */
  repeatSave: z.object({ ability: AbilitySchema, dc: z.number().int() }).optional(),
  /** Only creatures of this size or smaller are affected (a wolf's Prone rider). */
  maxSize: SizeSchema.optional(),
});

export type ConditionEffect = z.infer<typeof ConditionEffectSchema>;

export const HealEffectSchema = z.object({ kind: z.literal("heal"), dice: DiceTextSchema });
export const TempHpEffectSchema = z.object({ kind: z.literal("temp-hp"), dice: DiceTextSchema });
export const NarrativeEffectSchema = z.object({
  kind: z.literal("narrative"),
  text: z.string().max(4000),
});
export const ForcedMoveEffectSchema = z.object({
  kind: z.literal("forced-move"),
  direction: z.enum(["push", "pull"]),
  feet: z.number().int().min(5).max(500),
  maxSize: SizeSchema.optional(),
});

/**
 * A timed modifier that is not one of the 15 conditions: Bless ("attack.dice":
 * "1d4"), Shield ("ac": 5 until the start of the caster's next turn), Rage…
 * Mod keys are read by engine/creature.ts (`effectMod`, `hasEffectFlag`).
 */
export const BuffEffectSchema = z.object({
  kind: z.literal("buff"),
  name: z.string().min(1).max(80),
  mods: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
  rounds: z.number().int().min(1).max(14400).optional(),
  endsAt: z.enum(["start-of-turn", "end-of-turn"]).optional(),
  /** Whose turn `endsAt` counts (default: the source's). */
  endsOn: z.enum(["source", "target"]).optional(),
});
export type BuffEffect = z.infer<typeof BuffEffectSchema>;

export const OutcomeEffectSchema = z.discriminatedUnion("kind", [
  BuffEffectSchema,
  DamageEffectSchema,
  ConditionEffectSchema,
  HealEffectSchema,
  TempHpEffectSchema,
  ForcedMoveEffectSchema,
  NarrativeEffectSchema,
]);
export type OutcomeEffect = z.infer<typeof OutcomeEffectSchema>;

export const AttackEffectSchema = z.object({
  kind: z.literal("attack"),
  attackType: z.enum(["melee", "ranged", "melee-or-ranged"]),
  /** Total to-hit bonus as printed. */
  bonus: z.number().int().min(-10).max(30),
  reach: z.number().int().min(5).max(100).optional(),
  range: z
    .object({ normal: z.number().int().min(5), long: z.number().int().min(5).optional() })
    .optional(),
  onHit: z.array(OutcomeEffectSchema),
  /** Rider text the engine does not execute. */
  note: z.string().max(2000).optional(),
});
export type AttackEffect = z.infer<typeof AttackEffectSchema>;

export const SaveEffectSchema = z.object({
  kind: z.literal("save"),
  ability: AbilitySchema,
  dc: z.number().int().min(1).max(40),
  /** Area of effect, or null for chosen targets (`targets` creatures within `range`). */
  area: AreaSchema.nullable(),
  range: z.number().int().min(0).optional(),
  targets: z.number().int().min(1).max(20).optional(),
  onFail: z.array(OutcomeEffectSchema),
  /** "half" = failure's damage halved and nothing else; "none"; or explicit effects. */
  onSuccess: z.union([z.literal("half"), z.literal("none"), z.array(OutcomeEffectSchema)]),
  note: z.string().max(2000).optional(),
});
export type SaveEffect = z.infer<typeof SaveEffectSchema>;

const AttackCountSchema = z.object({
  actionId: z.string(),
  count: z.number().int().min(1).max(10),
});

/**
 * Make several of the creature's other actions. `routines` are alternatives
 * (each a fixed list: "one Claws and one Tail attack, OR two Hurl Flame");
 * `pool` is "N attacks, using A or B in any combination"; `options` may each
 * replace one attack ("It can replace one attack with a use of Spellcasting").
 */
export const MultiattackEffectSchema = z.object({
  kind: z.literal("multiattack"),
  routines: z.array(z.array(AttackCountSchema).min(1)),
  pool: z
    .object({ count: z.number().int().min(1).max(10), from: z.array(z.string()).min(1) })
    .optional(),
  options: z.array(z.string()).optional(),
});
export type MultiattackEffect = z.infer<typeof MultiattackEffectSchema>;

export const CastEffectSchema = z.object({
  kind: z.literal("cast"),
  spellId: z.string(),
  slotLevel: z.number().int().min(0).max(9).optional(),
});

export const ActionEffectSchema = z.discriminatedUnion("kind", [
  AttackEffectSchema,
  SaveEffectSchema,
  MultiattackEffectSchema,
  CastEffectSchema,
  BuffEffectSchema,
  DamageEffectSchema,
  ConditionEffectSchema,
  HealEffectSchema,
  TempHpEffectSchema,
  ForcedMoveEffectSchema,
  NarrativeEffectSchema,
]);
export type ActionEffect = z.infer<typeof ActionEffectSchema>;

export const ActionCostSchema = z.enum([
  "action",
  "bonus",
  "reaction",
  "free",
  "legendary",
  "lair",
]);
export type ActionCost = z.infer<typeof ActionCostSchema>;

export const UsageSchema = z.object({
  /** Recharge 5–6 → 5: on a d6 roll ≥ 5 at the start of the creature's turn. */
  recharge: z.number().int().min(2).max(6).optional(),
  perDay: z.number().int().min(1).max(20).optional(),
  perRest: z
    .object({ times: z.number().int().min(1).max(20), rest: z.enum(["short", "long"]) })
    .optional(),
  /** Legendary action cost in actions (default 1). */
  legendaryCost: z.number().int().min(1).max(3).optional(),
  /** A named class resource this spends (rage, ki, channel-divinity…). */
  resource: z.string().optional(),
});
export type Usage = z.infer<typeof UsageSchema>;

export const ActionDefSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  cost: ActionCostSchema,
  /** Rules text, verbatim — shown on cards and given to the DM. */
  desc: z.string().max(6000),
  effects: z.array(ActionEffectSchema),
  usage: UsageSchema.optional(),
  /** One attack of the Attack action (counts towards Extra Attack). */
  attackAction: z.boolean().optional(),
  /** Weapon/spell properties: "finesse", "ranged", "light", "thrown", "heavy", "two-handed", "melee-weapon", "mastery:<id>"… */
  tags: z.array(z.string()).optional(),
});
export type ActionDef = z.infer<typeof ActionDefSchema>;

/** True when at least one effect is executable (not only narrative). */
export function isExecutable(def: { readonly effects: readonly ActionEffect[] }): boolean {
  return def.effects.some((e) => e.kind !== "narrative");
}

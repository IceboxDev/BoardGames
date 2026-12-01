/**
 * What happened, as the engine reports it. Every roll carries its dice so the
 * table can show them; every change names its creature. The DM agent narrates
 * from these events and never invents a number they don't contain.
 *
 * Events are display + narration material only: a run's state is rebuilt by
 * replaying COMMANDS with the seed (run/fold.ts), never by folding events.
 */
import { z } from "zod";
import { AbilitySchema, ConditionSchema, DamageTypeSchema } from "./effects";
import { PointSchema } from "./grid";
import { SKILL_IDS } from "./types";

export const DieFaceSchema = z.object({
  sides: z.number().int(),
  value: z.number().int(),
  kept: z.boolean(),
});

export const DiceRollSchema = z.object({
  expr: z.string(),
  dice: z.array(DieFaceSchema),
  modifier: z.number().int(),
  total: z.number().int(),
});
export type DiceRollData = z.infer<typeof DiceRollSchema>;

export const RollPurposeSchema = z.enum([
  "attack",
  "damage",
  "save",
  "check",
  "initiative",
  "death-save",
  "concentration",
  "recharge",
  "heal",
  "hit-dice",
  "other",
]);

export const EngineEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("roll"),
    who: z.string(),
    purpose: RollPurposeSchema,
    /** "Perception", "DEX save", "Bite", "Fire Breath"… */
    label: z.string(),
    roll: DiceRollSchema,
    advantage: z.enum(["advantage", "disadvantage", "normal"]).optional(),
    /** The number to meet (DC or AC), when there is one. */
    target: z.number().int().optional(),
    success: z.boolean().optional(),
    natural: z.number().int().optional(),
  }),
  z.object({
    type: z.literal("attack"),
    attacker: z.string(),
    target: z.string(),
    action: z.string(),
    hit: z.boolean(),
    crit: z.boolean(),
    total: z.number().int(),
    ac: z.number().int(),
    /** Why the roll had advantage/disadvantage — shown as chips. */
    reasons: z.array(z.string()),
  }),
  z.object({
    type: z.literal("damage"),
    target: z.string(),
    source: z.string().nullable(),
    amount: z.number().int(),
    damageType: DamageTypeSchema,
    /** "resisted" | "vulnerable" | "immune" | null */
    modifier: z.enum(["resisted", "vulnerable", "immune"]).nullable(),
    absorbed: z.number().int(),
    hpAfter: z.number().int(),
  }),
  z.object({
    type: z.literal("heal"),
    target: z.string(),
    amount: z.number().int(),
    hpAfter: z.number().int(),
  }),
  z.object({ type: z.literal("temp-hp"), target: z.string(), amount: z.number().int() }),
  z.object({
    type: z.literal("condition"),
    target: z.string(),
    condition: ConditionSchema,
    added: z.boolean(),
    source: z.string().nullable(),
  }),
  z.object({ type: z.literal("effect"), target: z.string(), name: z.string(), added: z.boolean() }),
  z.object({ type: z.literal("concentration-broken"), who: z.string(), spellId: z.string() }),
  z.object({ type: z.literal("dropped"), who: z.string() }),
  z.object({ type: z.literal("died"), who: z.string() }),
  z.object({ type: z.literal("stabilized"), who: z.string() }),
  z.object({ type: z.literal("revived"), who: z.string() }),
  z.object({
    type: z.literal("death-save"),
    who: z.string(),
    successes: z.number().int(),
    failures: z.number().int(),
  }),
  z.object({
    type: z.literal("moved"),
    who: z.string(),
    path: z.array(PointSchema),
    forced: z.boolean(),
  }),
  z.object({ type: z.literal("action"), who: z.string(), action: z.string(), cost: z.string() }),
  z.object({
    type: z.literal("cast"),
    who: z.string(),
    spellId: z.string(),
    slot: z.number().int(),
    targets: z.array(z.string()),
  }),
  z.object({
    type: z.literal("resource"),
    who: z.string(),
    resource: z.string(),
    left: z.number().int(),
  }),
  z.object({ type: z.literal("recharged"), who: z.string(), action: z.string() }),
  z.object({ type: z.literal("turn-start"), who: z.string(), round: z.number().int() }),
  z.object({ type: z.literal("turn-end"), who: z.string() }),
  z.object({
    type: z.literal("battle-start"),
    order: z.array(z.object({ id: z.string(), initiative: z.number().int() })),
  }),
  z.object({
    type: z.literal("battle-end"),
    outcome: z.enum(["victory", "defeat", "fled", "parley", "ended"]),
  }),
  /** A rule the engine could not execute: the DM adjudicates it in words. */
  z.object({ type: z.literal("narrative"), who: z.string().nullable(), text: z.string() }),
  z.object({
    type: z.literal("check"),
    who: z.string(),
    skill: z.enum(SKILL_IDS).nullable(),
    ability: AbilitySchema,
    dc: z.number().int().nullable(),
    total: z.number().int(),
    success: z.boolean().nullable(),
  }),
  z.object({ type: z.literal("xp"), amount: z.number().int(), each: z.number().int() }),
  z.object({ type: z.literal("level-up"), who: z.string(), level: z.number().int() }),
  z.object({
    type: z.literal("item"),
    who: z.string(),
    itemId: z.string(),
    count: z.number().int(),
    gained: z.boolean(),
  }),
  z.object({ type: z.literal("gold"), amountCp: z.number().int() }),
  z.object({ type: z.literal("rest"), kind: z.enum(["short", "long"]) }),
  z.object({ type: z.literal("refused"), who: z.string().nullable(), reason: z.string() }),
]);
export type EngineEvent = z.infer<typeof EngineEventSchema>;

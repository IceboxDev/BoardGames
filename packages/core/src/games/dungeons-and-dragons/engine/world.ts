/**
 * The engine's mutable world: every creature in play, the running battle (if
 * any) and the RNG state. Engine functions take a `Ctx` over a DRAFT world
 * (the caller clones first), mutate it and append events — applyCommand in
 * engine/commands.ts is the only entry point that does the cloning.
 */
import { z } from "zod";
import type { Rng } from "../../../lib/rng";
import { rngFrom } from "../../../lib/rng";
import { type Unit, UnitSchema } from "./creature";
import type { EngineEvent } from "./events";
import { GridMapSchema, PointSchema } from "./grid";

export const TurnStateSchema = z.object({
  unit: z.string(),
  /** Feet of movement left this turn. */
  movement: z.number().int(),
  actionUsed: z.boolean(),
  bonusUsed: z.boolean(),
  /** Attacks left from an Attack action already taken (Extra Attack). */
  attacksLeft: z.number().int().min(0),
  /** Extra actions granted this turn (Action Surge). */
  extraActions: z.number().int().min(0),
  disengaged: z.boolean(),
  dodging: z.boolean(),
  sneakUsed: z.boolean(),
  objectUsed: z.boolean(),
  /** A multiattack in progress: attacks still owed, by action id. */
  multiattack: z
    .object({
      remaining: z.array(z.object({ actionId: z.string(), count: z.number().int().min(1) })),
      pool: z.object({ count: z.number().int().min(0), from: z.array(z.string()) }).nullable(),
      options: z.array(z.string()),
      optionUsed: z.boolean(),
    })
    .nullable(),
});
export type TurnState = z.infer<typeof TurnStateSchema>;

export const BattleSchema = z.object({
  id: z.string(),
  encounterId: z.string().nullable(),
  map: GridMapSchema,
  round: z.number().int().min(1),
  order: z.array(z.object({ id: z.string(), initiative: z.number().int() })),
  turn: z.number().int().min(0),
  turnState: TurnStateSchema,
  /** Creatures that have used their reaction since their last turn started. */
  reactionsUsed: z.array(z.string()),
  /** Legendary actions left this round, per creature. */
  legendaryLeft: z.record(z.string(), z.number().int()),
  /** Surprised creatures (disadvantage on initiative, 2024 rule). */
  surprised: z.array(z.string()),
  /** Where the party may be placed at the start (pack spawn zone). */
  partySpawn: z.array(PointSchema),
});
export type Battle = z.infer<typeof BattleSchema>;

export const WorldSchema = z.object({
  units: z.record(z.string(), UnitSchema),
  battle: BattleSchema.nullable(),
  rngState: z.number().int(),
});
export type World = z.infer<typeof WorldSchema>;

export interface Ctx {
  readonly w: World;
  readonly rng: Rng;
  readonly events: EngineEvent[];
}

export function makeCtx(w: World): Ctx {
  return { w, rng: rngFrom(w), events: [] };
}

export function unitOf(ctx: Ctx, id: string): Unit {
  const u = ctx.w.units[id];
  if (!u) throw new Error(`no creature "${id}"`);
  return u;
}

export function emit(ctx: Ctx, e: EngineEvent): void {
  ctx.events.push(e);
}

export class EngineRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EngineRefusal";
  }
}

/** Refuse an illegal command: applyCommand turns this into a `refused` event, state unchanged. */
export function refuse(reason: string): never {
  throw new EngineRefusal(reason);
}

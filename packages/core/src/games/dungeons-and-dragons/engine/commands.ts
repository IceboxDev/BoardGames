/**
 * Battle commands: the ONLY way a battle changes. A command is validated
 * against the rules (whose turn, action economy, reach, slots…), applied to a
 * clone of the world, and returns the new world plus events — or a refusal
 * with the reason and the world untouched.
 *
 * The hero's moves arrive from the client; companions and monsters produce
 * the same commands from their brains (ai/tactics.ts, the companion agent),
 * so every creature plays by exactly the same rules.
 */
import { z } from "zod";
import { spellById } from "../srd";
import {
  attacksPerAction,
  bardicDie,
  canUseResource,
  divineSmiteDice,
  martialArtsDie,
  rageBuff,
  secondWindDice,
  sneakAttackDice,
  spendResource,
} from "./classes";
import {
  abilityCheck,
  addCondition,
  applyOutcomes,
  deathSave,
  endTurnOf,
  occupiedSquares,
  planAttack,
  resolveAttack,
  resolveSaveEffect,
  rollInitiative,
  stabilize,
  startTurnOf,
} from "./combat";
import { hasCondition, isActive, isDown, speedOf, type Unit } from "./creature";
import type { ActionDef, AttackEffect, OutcomeEffect } from "./effects";
import type { EngineEvent } from "./events";
import {
  areaCells,
  canSee,
  feetBetween,
  footprint,
  type GridMap,
  key,
  type MoveContext,
  type Point,
  PointSchema,
  pathCost,
} from "./grid";
import { castSource, castSpell } from "./spells";
import { abilityMod } from "./types";
import { type Ctx, EngineRefusal, emit, makeCtx, refuse, unitOf, type World } from "./world";

export const StandardActionSchema = z.enum([
  "dash",
  "disengage",
  "dodge",
  "hide",
  "help",
  "search",
  "use-object",
  "ready",
]);

export const FeatureUseSchema = z.enum([
  "rage",
  "reckless",
  "second-wind",
  "action-surge",
  "cunning-dash",
  "cunning-disengage",
  "cunning-hide",
  "lay-on-hands",
  "bardic-inspiration",
  "martial-arts",
  "flurry-of-blows",
  "patient-defense",
  "step-of-the-wind",
]);
export type FeatureUse = z.infer<typeof FeatureUseSchema>;

export const BattleCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("move"),
    unit: z.string(),
    path: z.array(PointSchema).min(2).max(200),
  }),
  z.object({
    type: z.literal("attack"),
    unit: z.string(),
    actionId: z.string(),
    target: z.string(),
    /** Divine Smite if the attack hits (slot level). */
    smite: z.number().int().min(1).max(9).optional(),
  }),
  /** Start a multiattack (monsters / Extra Attack routines): picks the routine. */
  z.object({
    type: z.literal("multiattack"),
    unit: z.string(),
    actionId: z.string(),
    routine: z.number().int().min(0).max(5).default(0),
  }),
  /** A non-attack action: a save action (breath weapon), or anything narrative. */
  z.object({
    type: z.literal("use"),
    unit: z.string(),
    actionId: z.string(),
    targets: z.array(z.string()).max(30),
    point: PointSchema.optional(),
    toward: PointSchema.optional(),
  }),
  z.object({
    type: z.literal("cast"),
    unit: z.string(),
    spellId: z.string(),
    slot: z.number().int().min(0).max(9),
    targets: z.array(z.string()).max(30),
    point: PointSchema.optional(),
    toward: PointSchema.optional(),
  }),
  z.object({
    type: z.literal("standard"),
    unit: z.string(),
    action: StandardActionSchema,
    target: z.string().optional(),
  }),
  z.object({
    type: z.literal("feature"),
    unit: z.string(),
    feature: FeatureUseSchema,
    target: z.string().optional(),
    amount: z.number().int().min(1).max(100).optional(),
  }),
  z.object({
    type: z.literal("legendary"),
    unit: z.string(),
    actionId: z.string(),
    target: z.string().optional(),
  }),
  z.object({ type: z.literal("stabilize"), unit: z.string(), target: z.string() }),
  z.object({ type: z.literal("end-turn"), unit: z.string() }),
]);
export type BattleCommand = z.infer<typeof BattleCommandSchema>;

export interface ApplyResult {
  readonly world: World;
  readonly events: EngineEvent[];
  readonly refused: string | null;
}

/** Apply one battle command to a COPY of the world. */
export function applyBattleCommand(world: World, cmd: BattleCommand): ApplyResult {
  const w = structuredClone(world);
  const ctx = makeCtx(w);
  try {
    runCommand(ctx, cmd);
    return { world: w, events: ctx.events, refused: null };
  } catch (err) {
    if (err instanceof EngineRefusal) {
      return {
        world,
        events: [{ type: "refused", who: cmd.unit, reason: err.message }],
        refused: err.message,
      };
    }
    throw err;
  }
}

/* ------------------------------------------------------------ the turn */

function battleOf(ctx: Ctx) {
  const b = ctx.w.battle;
  if (!b) refuse("there is no battle");
  return b;
}

function requireTurn(ctx: Ctx, id: string): Unit {
  const b = battleOf(ctx);
  if (b.turnState.unit !== id) refuse(`it is not ${unitOf(ctx, id).def.name}'s turn`);
  const u = unitOf(ctx, id);
  if (!isActive(u)) refuse(`${u.def.name} can't act`);
  return u;
}

function spendAction(ctx: Ctx): void {
  const ts = battleOf(ctx).turnState;
  if (!ts.actionUsed) ts.actionUsed = true;
  else if (ts.extraActions > 0) ts.extraActions -= 1;
  else refuse("no action left this turn");
}

export function hasActionLeft(ctx: Ctx): boolean {
  const ts = battleOf(ctx).turnState;
  return !ts.actionUsed || ts.extraActions > 0;
}

function spendBonus(ctx: Ctx): void {
  const ts = battleOf(ctx).turnState;
  if (ts.bonusUsed) refuse("the bonus action is already used");
  ts.bonusUsed = true;
}

function findAction(u: Unit, id: string): ActionDef {
  const a = [
    ...u.def.actions,
    ...u.def.bonusActions,
    ...u.def.reactions,
    ...u.def.legendaryActions,
  ].find((x) => x.id === id);
  if (!a) refuse(`${u.def.name} has no "${id}"`);
  return a;
}

function attackOf(a: ActionDef): AttackEffect {
  const e = a.effects.find((x): x is AttackEffect => x.kind === "attack");
  if (!e) refuse(`${a.name} is not an attack`);
  return e;
}

function checkUsage(u: Unit, a: ActionDef): void {
  if (a.usage?.recharge && u.st.spent[a.id]) refuse(`${a.name} hasn't recharged`);
  if (a.usage?.perDay && (u.st.perDayUsed[a.id] ?? 0) >= a.usage.perDay)
    refuse(`${a.name} is used up for today`);
  if (a.usage?.resource && !canUseResource(u, a.usage.resource))
    refuse(`no ${a.usage.resource} left`);
}

function markUsage(u: Unit, a: ActionDef): void {
  if (a.usage?.recharge) u.st.spent[a.id] = true;
  if (a.usage?.perDay) u.st.perDayUsed[a.id] = (u.st.perDayUsed[a.id] ?? 0) + 1;
  if (a.usage?.resource) spendResource(u, a.usage.resource);
}

function runCommand(ctx: Ctx, cmd: BattleCommand): void {
  switch (cmd.type) {
    case "move":
      move(ctx, cmd.unit, cmd.path);
      return;
    case "attack":
      attack(ctx, cmd.unit, cmd.actionId, cmd.target, cmd.smite);
      return;
    case "multiattack":
      beginMultiattack(ctx, cmd.unit, cmd.actionId, cmd.routine);
      return;
    case "use":
      runUseAction(ctx, cmd.unit, cmd.actionId, cmd.targets, cmd.point, cmd.toward);
      return;
    case "cast":
      cast(ctx, cmd);
      return;
    case "standard":
      standard(ctx, cmd.unit, cmd.action, cmd.target);
      return;
    case "feature":
      feature(ctx, cmd.unit, cmd.feature, cmd.target, cmd.amount);
      return;
    case "legendary":
      legendary(ctx, cmd.unit, cmd.actionId, cmd.target);
      return;
    case "stabilize":
      stabilizeCmd(ctx, cmd.unit, cmd.target);
      return;
    case "end-turn":
      endTurn(ctx, cmd.unit);
      return;
  }
}

/* ---------------------------------------------------------------- moves */

export function moveContext(ctx: Ctx, u: Unit): MoveContext {
  const b = battleOf(ctx);
  const blocked = new Set<string>();
  const passable = new Set<string>();
  for (const o of Object.values(ctx.w.units)) {
    if (o.def.id === u.def.id || !o.st.pos || o.st.dead) continue;
    const squares = footprint(o.st.pos, o.def.size).map(key);
    const hostile = o.side !== u.side && !isDown(o);
    for (const s of squares) (hostile ? blocked : passable).add(s);
  }
  return {
    map: b.map,
    size: u.def.size,
    blocked,
    passable,
    canSwim: (u.def.speed.swim ?? 0) > 0,
    ignoreDifficult: (u.def.speed.fly ?? 0) > 0,
  };
}

function reachOf(u: Unit): number {
  let best = 0;
  for (const a of u.def.actions) {
    for (const e of a.effects)
      if (e.kind === "attack" && e.attackType !== "ranged") best = Math.max(best, e.reach ?? 5);
  }
  return best;
}

function firstMeleeAttack(u: Unit): { def: ActionDef; attack: AttackEffect } | null {
  for (const a of [...u.def.actions].sort(
    (x, y) => Number(Boolean(y.attackAction)) - Number(Boolean(x.attackAction)),
  )) {
    for (const e of a.effects)
      if (e.kind === "attack" && e.attackType !== "ranged") return { def: a, attack: e };
  }
  return null;
}

function move(ctx: Ctx, id: string, path: readonly Point[]): void {
  const u = requireTurn(ctx, id);
  const b = battleOf(ctx);
  const start = path[0];
  if (!start || !u.st.pos || start.x !== u.st.pos.x || start.y !== u.st.pos.y)
    refuse("the path must start where the creature stands");
  if (hasCondition(u, "prone")) {
    // Standing up costs half the speed (2024).
    const standCost = Math.floor(speedOf(u) / 2);
    if (b.turnState.movement < standCost) refuse("not enough movement to stand up");
    b.turnState.movement -= standCost;
    u.st.conditions = u.st.conditions.filter((c) => c.condition !== "prone");
    emit(ctx, { type: "condition", target: id, condition: "prone", added: false, source: id });
  }
  const mc = moveContext(ctx, u);
  const cost = pathCost(mc, path);
  if (cost === null) refuse("that path is blocked");
  if (cost > b.turnState.movement)
    refuse(`not enough movement (${cost} ft needed, ${b.turnState.movement} ft left)`);
  // Walk step by step so opportunity attacks interrupt at the right square.
  const walked: Point[] = [start];
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1] as Point;
    const to = path[i] as Point;
    const stepCost = pathCost(mc, [from, to]) ?? 5;
    // Leaving a hostile's reach provokes (unless Disengaged).
    if (!b.turnState.disengaged) {
      for (const o of Object.values(ctx.w.units)) {
        if (o.side === u.side || o.side === "neutral" || !isActive(o) || !o.st.pos) continue;
        if (b.reactionsUsed.includes(o.def.id)) continue;
        const reach = reachOf(o);
        if (reach === 0) continue;
        const before = feetBetween(from, u.def.size, o.st.pos, o.def.size) <= reach;
        const after = feetBetween(to, u.def.size, o.st.pos, o.def.size) <= reach;
        if (before && !after && canSee(b.map, o.st.pos, o.def.size, from, u.def.size)) {
          const oa = firstMeleeAttack(o);
          if (!oa) continue;
          b.reactionsUsed.push(o.def.id);
          emit(ctx, {
            type: "action",
            who: o.def.id,
            action: `Opportunity Attack (${oa.def.name})`,
            cost: "reaction",
          });
          u.st.pos = from;
          resolveAttack(ctx, o.def.id, id, oa.def, oa.attack);
          if (!isActive(u)) {
            emit(ctx, { type: "moved", who: id, path: walked, forced: false });
            b.turnState.movement -= costSoFar(mc, walked);
            return;
          }
        }
      }
    }
    void stepCost;
    walked.push(to);
    u.st.pos = to;
  }
  b.turnState.movement -= cost;
  u.st.hidden = false;
  emit(ctx, { type: "moved", who: id, path: walked, forced: false });
}

function costSoFar(mc: MoveContext, walked: readonly Point[]): number {
  return walked.length < 2 ? 0 : (pathCost({ ...mc, passable: new Set() }, walked) ?? 0);
}

/* -------------------------------------------------------------- attacks */

function isFiendOrUndead(u: Unit): boolean {
  return /fiend|undead/i.test(u.def.type);
}

function attack(ctx: Ctx, id: string, actionId: string, targetId: string, smite?: number): void {
  const u = requireTurn(ctx, id);
  const b = battleOf(ctx);
  const ts = b.turnState;
  const def = findAction(u, actionId);
  const atk = attackOf(def);
  const target = unitOf(ctx, targetId);
  if (target.st.dead) refuse(`${target.def.name} is already dead`);
  if (
    hasCondition(u, "charmed") &&
    u.st.conditions.some((c) => c.condition === "charmed" && c.source === targetId)
  ) {
    refuse(`${u.def.name} is charmed by ${target.def.name}`);
  }
  checkUsage(u, def);
  // Pay for it: a multiattack slot, an Attack-action swing, a bonus action, or an action.
  const ma = ts.multiattack;
  if (ma) {
    const owed = ma.remaining.find((r) => r.actionId === actionId);
    if (owed) {
      owed.count -= 1;
      ma.remaining = ma.remaining.filter((r) => r.count > 0);
    } else if (ma.pool && ma.pool.count > 0 && ma.pool.from.includes(actionId)) {
      ma.pool.count -= 1;
    } else if (!ma.optionUsed && ma.options.includes(actionId)) {
      ma.optionUsed = true;
      const any = ma.remaining[0];
      if (any) {
        any.count -= 1;
        ma.remaining = ma.remaining.filter((r) => r.count > 0);
      } else if (ma.pool) ma.pool.count = Math.max(0, ma.pool.count - 1);
    } else refuse(`${def.name} isn't part of this multiattack`);
    if (ma.remaining.length === 0 && (!ma.pool || ma.pool.count === 0)) ts.multiattack = null;
  } else if (def.cost === "bonus") {
    spendBonus(ctx);
  } else if (def.attackAction && ts.attacksLeft > 0) {
    ts.attacksLeft -= 1;
  } else {
    spendAction(ctx);
    if (def.attackAction) ts.attacksLeft = attacksPerAction(u) - 1;
  }
  const plan = planAttack(ctx, u, target, atk, def);
  if (!plan.legal) refuse(plan.reason ?? "illegal attack");
  emit(ctx, { type: "action", who: id, action: def.name, cost: def.cost });
  const extra: OutcomeEffect[] = [];
  const firstType = atk.onHit.find((e) => e.kind === "damage");
  const damageType = firstType?.kind === "damage" ? firstType.type : "piercing";
  // Sneak Attack: once per turn, finesse or ranged, advantage or an ally beside the target.
  const sneak = sneakAttackDice(u);
  let sneakEligible = false;
  if (sneak && !ts.sneakUsed) {
    const tags = def.tags ?? [];
    const weaponOk =
      tags.includes("finesse") || tags.includes("ranged") || atk.attackType === "ranged";
    const tp = target.st.pos;
    const allyBeside =
      tp !== null &&
      Object.values(ctx.w.units).some(
        (o) =>
          o.side === u.side &&
          o.def.id !== id &&
          isActive(o) &&
          o.st.pos !== null &&
          feetBetween(o.st.pos, o.def.size, tp, target.def.size) <= 5,
      );
    sneakEligible =
      weaponOk &&
      plan.advantage !== "disadvantage" &&
      (plan.advantage === "advantage" || allyBeside);
    if (sneakEligible) extra.push({ kind: "damage", dice: sneak, type: damageType });
  }
  let smiteSlot: number | null = null;
  if (smite !== undefined) {
    if (!u.def.features.includes("paladin-paladins-smite")) refuse("only a paladin can smite");
    if (ts.bonusUsed) refuse("Divine Smite needs the bonus action");
    const sc = u.def.spellcasting;
    const left = sc ? (sc.slots[smite - 1] ?? 0) - (u.st.slotsUsed[smite - 1] ?? 0) : 0;
    if (left <= 0) refuse(`no level ${smite} slot for Divine Smite`);
    smiteSlot = smite;
    extra.push({
      kind: "damage",
      dice: divineSmiteDice(smite, isFiendOrUndead(target)),
      type: "radiant",
    });
  }
  const res = resolveAttack(ctx, id, targetId, def, atk, extra, plan);
  if (res.hit && sneakEligible) ts.sneakUsed = true;
  if (res.hit && smiteSlot !== null) {
    ts.bonusUsed = true;
    u.st.slotsUsed[smiteSlot - 1] = (u.st.slotsUsed[smiteSlot - 1] ?? 0) + 1;
    emit(ctx, {
      type: "action",
      who: id,
      action: `Divine Smite (level ${smiteSlot})`,
      cost: "bonus",
    });
  }
  markUsage(u, def);
}

function beginMultiattack(ctx: Ctx, id: string, actionId: string, routineIdx: number): void {
  const u = requireTurn(ctx, id);
  const ts = battleOf(ctx).turnState;
  const def = findAction(u, actionId);
  const ma = def.effects.find((e) => e.kind === "multiattack");
  if (!ma || ma.kind !== "multiattack") refuse(`${def.name} is not a multiattack`);
  if (ts.multiattack) refuse("a multiattack is already under way");
  spendAction(ctx);
  const routine = ma.routines[routineIdx] ?? ma.routines[0] ?? [];
  ts.multiattack = {
    remaining: routine.map((r) => ({ ...r })),
    pool: ma.pool ? { count: ma.pool.count, from: [...ma.pool.from] } : null,
    options: ma.options ? [...ma.options] : [],
    optionUsed: false,
  };
  emit(ctx, { type: "action", who: id, action: def.name, cost: "action" });
}

/** Save actions (breath weapons), healing actions and narrative actions. */
function runUseAction(
  ctx: Ctx,
  id: string,
  actionId: string,
  targets: readonly string[],
  point?: Point,
  toward?: Point,
): void {
  const u = requireTurn(ctx, id);
  const def = findAction(u, actionId);
  checkUsage(u, def);
  if (def.cost === "bonus") spendBonus(ctx);
  else if (def.cost === "action") spendAction(ctx);
  else if (def.cost !== "free") refuse(`${def.name} can't be used now`);
  emit(ctx, { type: "action", who: id, action: def.name, cost: def.cost });
  for (const e of def.effects) {
    if (e.kind === "save") {
      let list = [...targets];
      if (e.area && point && ctx.w.battle) {
        const cells = new Set(areaFor(ctx.w.battle.map, e.area, point, toward ?? point).map(key));
        list = Object.values(ctx.w.units)
          .filter(
            (o) =>
              o.def.id !== id &&
              o.st.pos &&
              !o.st.dead &&
              footprint(o.st.pos, o.def.size).some((c) => cells.has(key(c))),
          )
          .map((o) => o.def.id);
      }
      resolveSaveEffect(ctx, id, list, e, def.name);
    } else if (e.kind === "attack") {
      for (const t of targets) resolveAttack(ctx, id, t, def, e);
    } else if (e.kind === "multiattack" || e.kind === "cast") {
      refuse(`use the ${e.kind} command for ${def.name}`);
    } else {
      for (const t of targets.length > 0 ? targets : [id])
        applyOutcomes(ctx, id, t, [e], { crit: false, label: def.name, dc: null });
    }
  }
  markUsage(u, def);
}

function areaFor(
  map: GridMap,
  area: Parameters<typeof areaCells>[1],
  origin: Point,
  toward: Point,
): Point[] {
  return areaCells(map, area, origin, toward);
}

/* ---------------------------------------------------------------- casts */

function cast(ctx: Ctx, cmd: Extract<BattleCommand, { type: "cast" }>): void {
  const u = requireTurn(ctx, cmd.unit);
  const spell = spellById(cmd.spellId);
  if (!spell) refuse(`unknown spell "${cmd.spellId}"`);
  if (hasCondition(u, "incapacitated")) refuse(`${u.def.name} can't cast now`);
  if (spell.cost === "long")
    refuse(`${spell.name} takes ${spell.castingTime} — cast it outside combat`);
  if (spell.cost === "reaction")
    refuse(`${spell.name} is a reaction (cast automatically when it triggers)`);
  const slot = spell.level === 0 ? 0 : Math.max(spell.level, cmd.slot);
  const src = castSource(u, spell, slot);
  if (!["slot", "pact", "at-will", "per-day", "cantrip"].includes(src)) refuse(src);
  if (spell.cost === "bonus") spendBonus(ctx);
  else spendAction(ctx);
  // Range check for targeted spells.
  const b = battleOf(ctx);
  if (spell.rangeFeet !== null && spell.rangeFeet > 0 && u.st.pos) {
    for (const t of cmd.targets) {
      const tu = unitOf(ctx, t);
      if (!tu.st.pos) continue;
      const d = feetBetween(u.st.pos, u.def.size, tu.st.pos, tu.def.size);
      if (d > spell.rangeFeet)
        refuse(`${tu.def.name} is out of range (${d} ft > ${spell.rangeFeet} ft)`);
      if (!canSee(b.map, u.st.pos, u.def.size, tu.st.pos, tu.def.size))
        refuse(`${u.def.name} can't see ${tu.def.name}`);
    }
  }
  castSpell(ctx, {
    casterId: cmd.unit,
    spellId: cmd.spellId,
    slot,
    targets: cmd.targets,
    ...(cmd.point ? { point: cmd.point } : {}),
    ...(cmd.toward ? { toward: cmd.toward } : {}),
  });
  u.st.hidden = false;
}

/* ------------------------------------------------------ standard actions */

function standard(
  ctx: Ctx,
  id: string,
  action: z.infer<typeof StandardActionSchema>,
  target?: string,
): void {
  const u = requireTurn(ctx, id);
  const ts = battleOf(ctx).turnState;
  if (action === "use-object" && !ts.objectUsed) {
    ts.objectUsed = true;
    emit(ctx, { type: "action", who: id, action: "Use an Object", cost: "free" });
    return;
  }
  spendAction(ctx);
  emit(ctx, {
    type: "action",
    who: id,
    action: action[0]?.toUpperCase() + action.slice(1),
    cost: "action",
  });
  doStandard(ctx, u, action, target);
}

function doStandard(
  ctx: Ctx,
  u: Unit,
  action: z.infer<typeof StandardActionSchema>,
  target?: string,
): void {
  const ts = battleOf(ctx).turnState;
  const id = u.def.id;
  switch (action) {
    case "dash":
      ts.movement += speedOf(u);
      return;
    case "disengage":
      ts.disengaged = true;
      return;
    case "dodge":
      applyOutcomes(
        ctx,
        id,
        id,
        [
          {
            kind: "buff",
            name: "Dodge",
            mods: { dodge: true },
            endsAt: "start-of-turn",
            endsOn: "source",
          },
        ],
        { crit: false, label: "Dodge", dc: null },
      );
      return;
    case "hide": {
      const r = abilityCheck(ctx, id, "dex", "stealth", 15);
      if (r.success) {
        u.st.hidden = true;
        applyOutcomes(
          ctx,
          id,
          id,
          [
            {
              kind: "condition",
              condition: "invisible",
              duration: { unit: "until-removed", amount: 1, turnOf: "target" },
            },
          ],
          { crit: false, label: "Hide", dc: null },
        );
      }
      return;
    }
    case "help": {
      if (!target) refuse("help whom?");
      applyOutcomes(
        ctx,
        id,
        target,
        [
          {
            kind: "buff",
            name: "Helped",
            mods: { "attack.advantage": true },
            endsAt: "start-of-turn",
            endsOn: "source",
          },
        ],
        { crit: false, label: "Help", dc: null },
      );
      return;
    }
    case "search":
      abilityCheck(ctx, id, "wis", "perception", null);
      return;
    case "ready":
      emit(ctx, { type: "narrative", who: id, text: `${u.def.name} readies an action.` });
      return;
    case "use-object":
      emit(ctx, { type: "narrative", who: id, text: `${u.def.name} uses an object.` });
      return;
  }
}

/* -------------------------------------------------------------- features */

function feature(ctx: Ctx, id: string, f: FeatureUse, targetId?: string, amount?: number): void {
  const u = requireTurn(ctx, id);
  const ts = battleOf(ctx).turnState;
  const label = (s: string) => emit(ctx, { type: "action", who: id, action: s, cost: "bonus" });
  switch (f) {
    case "rage": {
      if (!u.def.features.includes("barbarian-rage")) refuse("only a barbarian can rage");
      if (!canUseResource(u, "rage")) refuse("no rages left");
      if (u.st.effects.some((e) => e.mods.rage === true)) refuse("already raging");
      spendBonus(ctx);
      spendResource(u, "rage");
      label("Rage");
      applyOutcomes(ctx, id, id, [rageBuff(u)], { crit: false, label: "Rage", dc: null });
      return;
    }
    case "reckless": {
      if (!u.def.features.includes("barbarian-reckless-attack")) refuse("no Reckless Attack");
      applyOutcomes(
        ctx,
        id,
        id,
        [
          {
            kind: "buff",
            name: "Reckless",
            mods: { reckless: true },
            endsAt: "start-of-turn",
            endsOn: "source",
          },
        ],
        { crit: false, label: "Reckless Attack", dc: null },
      );
      return;
    }
    case "second-wind": {
      if (!u.def.features.includes("fighter-second-wind")) refuse("no Second Wind");
      if (!canUseResource(u, "second-wind")) refuse("Second Wind is spent");
      spendBonus(ctx);
      spendResource(u, "second-wind");
      label("Second Wind");
      applyOutcomes(ctx, id, id, [{ kind: "heal", dice: secondWindDice(u) }], {
        crit: false,
        label: "Second Wind",
        dc: null,
      });
      return;
    }
    case "action-surge": {
      if (!u.def.features.includes("fighter-action-surge")) refuse("no Action Surge");
      if (!canUseResource(u, "action-surge")) refuse("Action Surge is spent");
      spendResource(u, "action-surge");
      ts.extraActions += 1;
      emit(ctx, { type: "action", who: id, action: "Action Surge", cost: "free" });
      return;
    }
    case "cunning-dash":
    case "cunning-disengage":
    case "cunning-hide": {
      if (!u.def.features.includes("rogue-cunning-action")) refuse("no Cunning Action");
      spendBonus(ctx);
      const what = f === "cunning-dash" ? "dash" : f === "cunning-disengage" ? "disengage" : "hide";
      label(`Cunning Action (${what})`);
      doStandard(ctx, u, what, undefined);
      return;
    }
    case "lay-on-hands": {
      if (!u.def.features.includes("paladin-lay-on-hands")) refuse("no Lay on Hands");
      const t = targetId ?? id;
      const pool =
        (u.def.resources["lay-on-hands"]?.max ?? 0) - (u.st.resourcesUsed["lay-on-hands"] ?? 0);
      const n = Math.min(pool, amount ?? pool);
      if (n <= 0) refuse("the Lay on Hands pool is empty");
      const tu = unitOf(ctx, t);
      if (u.st.pos && tu.st.pos && feetBetween(u.st.pos, u.def.size, tu.st.pos, tu.def.size) > 5)
        refuse("Lay on Hands needs a touch");
      spendBonus(ctx);
      spendResource(u, "lay-on-hands", n);
      label("Lay on Hands");
      applyOutcomes(ctx, id, t, [{ kind: "heal", dice: String(n) }], {
        crit: false,
        label: "Lay on Hands",
        dc: null,
      });
      return;
    }
    case "bardic-inspiration": {
      if (!u.def.features.includes("bard-bardic-inspiration")) refuse("no Bardic Inspiration");
      if (!targetId || targetId === id) refuse("inspire another creature");
      if (!canUseResource(u, "bardic-inspiration")) refuse("no Bardic Inspiration left");
      spendBonus(ctx);
      spendResource(u, "bardic-inspiration");
      label("Bardic Inspiration");
      applyOutcomes(
        ctx,
        id,
        targetId,
        [
          {
            kind: "buff",
            name: "Bardic Inspiration",
            mods: { inspiration: bardicDie(u) },
            rounds: 600,
          },
        ],
        { crit: false, label: "Bardic Inspiration", dc: null },
      );
      return;
    }
    case "martial-arts":
    case "flurry-of-blows": {
      if (!u.def.features.includes("monk-martial-arts")) refuse("no Martial Arts");
      if (!targetId) refuse("strike whom?");
      if (f === "flurry-of-blows") {
        if (!canUseResource(u, "focus")) refuse("no Focus Points");
        spendResource(u, "focus");
      }
      spendBonus(ctx);
      const dex = Math.max(abilityMod(u.def.abilities.dex), abilityMod(u.def.abilities.str));
      const strike: ActionDef = {
        id: "unarmed-strike",
        name: f === "flurry-of-blows" ? "Flurry of Blows" : "Martial Arts strike",
        cost: "bonus",
        desc: "Unarmed strike.",
        effects: [
          {
            kind: "attack",
            attackType: "melee",
            bonus: dex + u.def.proficiency,
            reach: 5,
            onHit: [{ kind: "damage", dice: `${martialArtsDie(u)}+${dex}`, type: "bludgeoning" }],
          },
        ],
      };
      const atk = strike.effects[0] as AttackEffect;
      const times = f === "flurry-of-blows" ? ((u.def.classes.monk ?? 0) >= 10 ? 3 : 2) : 1;
      label(strike.name);
      for (let i = 0; i < times && !unitOf(ctx, targetId).st.dead; i++) {
        const plan = planAttack(ctx, u, unitOf(ctx, targetId), atk, strike);
        if (!plan.legal) refuse(plan.reason ?? "illegal");
        resolveAttack(ctx, id, targetId, strike, atk, [], plan);
      }
      return;
    }
    case "patient-defense":
    case "step-of-the-wind": {
      if (!u.def.features.includes("monk-monks-focus")) refuse("no Monk's Focus");
      spendBonus(ctx);
      label(f === "patient-defense" ? "Patient Defense" : "Step of the Wind");
      doStandard(ctx, u, f === "patient-defense" ? "disengage" : "dash", undefined);
      return;
    }
  }
}

/* -------------------------------------------------------- legendary etc. */

function legendary(ctx: Ctx, id: string, actionId: string, targetId?: string): void {
  const b = battleOf(ctx);
  const u = unitOf(ctx, id);
  if (b.turnState.unit === id)
    refuse("legendary actions are taken at the end of another creature's turn");
  if (!isActive(u)) refuse(`${u.def.name} can't act`);
  const def = u.def.legendaryActions.find((a) => a.id === actionId);
  if (!def) refuse(`${u.def.name} has no legendary action "${actionId}"`);
  const cost = def.usage?.legendaryCost ?? 1;
  const left = b.legendaryLeft[id] ?? 0;
  if (left < cost) refuse("no legendary actions left this round");
  b.legendaryLeft[id] = left - cost;
  emit(ctx, { type: "action", who: id, action: def.name, cost: "legendary" });
  for (const e of def.effects) {
    if (e.kind === "attack" && targetId) resolveAttack(ctx, id, targetId, def, e);
    else if (e.kind === "save" && targetId) resolveSaveEffect(ctx, id, [targetId], e, def.name);
    else if (e.kind === "narrative")
      emit(ctx, { type: "narrative", who: id, text: `${def.name}: ${e.text}` });
  }
}

function stabilizeCmd(ctx: Ctx, id: string, targetId: string): void {
  const u = requireTurn(ctx, id);
  const t = unitOf(ctx, targetId);
  if (t.st.hp > 0 || t.st.dead) refuse(`${t.def.name} isn't dying`);
  if (u.st.pos && t.st.pos && feetBetween(u.st.pos, u.def.size, t.st.pos, t.def.size) > 5)
    refuse("stand next to them first");
  spendAction(ctx);
  emit(ctx, { type: "action", who: id, action: "Stabilize", cost: "action" });
  const r = abilityCheck(ctx, id, "wis", "medicine", 10);
  if (r.success) stabilize(ctx, targetId);
}

/* ------------------------------------------------------------- the round */

function endTurn(ctx: Ctx, id: string): void {
  const b = battleOf(ctx);
  if (b.turnState.unit !== id) refuse(`it is not ${unitOf(ctx, id).def.name}'s turn`);
  endTurnOf(ctx, id);
  advance(ctx);
}

/** Move to the next creature that gets a turn; creatures that can't act pass automatically. */
export function advance(ctx: Ctx): void {
  const b = battleOf(ctx);
  for (let guard = 0; guard < 200; guard++) {
    b.turn += 1;
    if (b.turn >= b.order.length) {
      b.turn = 0;
      b.round += 1;
    }
    const next = b.order[b.turn];
    if (!next) return;
    const u = ctx.w.units[next.id];
    if (!u || u.st.dead) continue;
    if (u.st.hp <= 0 && !usesSaves(u)) continue;
    startTurnOf(ctx, next.id);
    if (battleOver(ctx)) return;
    // Dying, stable or incapacitated creatures pass (their end-of-turn saves still happen).
    if (!isActive(u)) {
      endTurnOf(ctx, next.id);
      continue;
    }
    return;
  }
}

function usesSaves(u: Unit): boolean {
  return u.def.level !== null || u.control !== "ai";
}

export type BattleOutcome = "victory" | "defeat" | null;

/** Victory when no active enemy remains; defeat when no party member is up. */
export function battleOutcome(w: World): BattleOutcome {
  const units = Object.values(w.units).filter((u) => u.st.pos !== null);
  const enemiesUp = units.some((u) => u.side === "enemy" && !isDown(u));
  const partyUp = units.some((u) => u.side === "party" && !isDown(u));
  if (!enemiesUp) return "victory";
  if (!partyUp) return "defeat";
  return null;
}

function battleOver(ctx: Ctx): boolean {
  return battleOutcome(ctx.w) !== null;
}

/* ------------------------------------------------------- battle set-up */

export interface Placement {
  readonly id: string;
  readonly pos: Point;
}

/**
 * Begin a battle: place everyone, roll initiative (surprised creatures roll
 * with disadvantage — the 2024 rule), start the first turn.
 */
export function beginBattle(
  world: World,
  opts: {
    id: string;
    encounterId: string | null;
    map: GridMap;
    placements: readonly Placement[];
    surprised?: readonly string[];
    partySpawn?: readonly Point[];
  },
): ApplyResult {
  const w = structuredClone(world);
  const ctx = makeCtx(w);
  for (const u of Object.values(w.units)) u.st.pos = null;
  for (const p of opts.placements) {
    const u = w.units[p.id];
    if (u) u.st.pos = p.pos;
  }
  const ids = opts.placements.map((p) => p.id).filter((id) => w.units[id] && !w.units[id]?.st.dead);
  w.battle = {
    id: opts.id,
    encounterId: opts.encounterId,
    map: opts.map,
    round: 1,
    order: [],
    turn: 0,
    turnState: {
      unit: "",
      movement: 0,
      actionUsed: true,
      bonusUsed: true,
      attacksLeft: 0,
      extraActions: 0,
      disengaged: false,
      dodging: false,
      sneakUsed: false,
      objectUsed: false,
      multiattack: null,
    },
    reactionsUsed: [],
    legendaryLeft: {},
    surprised: [...(opts.surprised ?? [])],
    partySpawn: [...(opts.partySpawn ?? [])],
  };
  const order = rollInitiative(ctx, ids, opts.surprised ?? []);
  w.battle.order = order;
  emit(ctx, { type: "battle-start", order });
  w.battle.turn = -1;
  advance(ctx);
  return { world: w, events: ctx.events, refused: null };
}

/** Leave battle mode: positions cleared, turn-bound effects dropped, conditions kept. */
export function finishBattle(
  world: World,
  outcome: "victory" | "defeat" | "fled" | "parley" | "ended",
): ApplyResult {
  const w = structuredClone(world);
  const ctx = makeCtx(w);
  for (const u of Object.values(w.units)) {
    u.st.pos = null;
    u.st.hidden = false;
    u.st.effects = u.st.effects.filter((e) => e.endsAt === null);
    // Holds and footing belong to the fight: a grapple whose grappler has gone (the foes leave
    // the world after a battle) would otherwise last forever.
    u.st.conditions = u.st.conditions.filter(
      (c) => c.condition !== "grappled" && c.condition !== "prone",
    );
  }
  w.battle = null;
  emit(ctx, { type: "battle-end", outcome });
  return { world: w, events: ctx.events, refused: null };
}

/** Add a creature mid-battle (reinforcements, a danger-table roll). */
export function joinBattle(world: World, unitId: string, pos: Point): ApplyResult {
  const w = structuredClone(world);
  const ctx = makeCtx(w);
  const b = w.battle;
  const u = w.units[unitId];
  if (!b || !u) return { world, events: [], refused: "no battle or creature" };
  u.st.pos = pos;
  const [entry] = rollInitiative(ctx, [unitId], []);
  if (entry) {
    // Insert into order without disturbing whose turn it is.
    const current = b.order[b.turn];
    b.order.push(entry);
    b.order.sort((a, c) => c.initiative - a.initiative || a.id.localeCompare(c.id));
    b.turn = Math.max(
      0,
      b.order.findIndex((o) => o.id === current?.id),
    );
  }
  return { world: w, events: ctx.events, refused: null };
}

/** Occupied squares (for the UI's move preview). */
export function occupied(world: World): Set<string> {
  return occupiedSquares(makeCtx(structuredClone(world)));
}

export { addCondition, deathSave };

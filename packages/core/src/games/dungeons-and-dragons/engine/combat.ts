/**
 * Combat resolution: d20 tests, attacks, damage, healing, conditions, death,
 * concentration and the turn lifecycle. Everything mutates the draft world in
 * `ctx` and reports through events; commands.ts decides WHAT may happen,
 * this file decides what it does.
 */

import { inspirationDie, reactToHit } from "./classes";
import {
  type ActiveCondition,
  abilityCheckMod,
  currentAc,
  effectMod,
  hasCondition,
  hasEffectFlag,
  hasFeature,
  hasHook,
  isActive,
  isDown,
  saveMod,
  skillMod,
  speedOf,
  type Unit,
} from "./creature";
import { averageOf, critExpr, type DiceRoll, parseDice, rollD20, rollExpr } from "./dice";
import type {
  ActionDef,
  AttackEffect,
  ConditionEffect,
  OutcomeEffect,
  SaveEffect,
} from "./effects";
import {
  canSee,
  coverBetween,
  coverBonus,
  feetBetween,
  footprint,
  key,
  type Point,
  terrainAt,
  walkable,
} from "./grid";
import {
  type AbilityKey,
  type Advantage,
  type Condition,
  combineAdvantage,
  type DamageType,
  SIZES,
  type SkillId,
} from "./types";
import { type Ctx, emit, unitOf } from "./world";

/* ------------------------------------------------------------ d20 tests */

export interface D20Result {
  readonly total: number;
  readonly natural: number;
  readonly success: boolean | null;
}

function exhaustionPenalty(u: Unit): number {
  return -2 * u.st.exhaustion;
}

/** Extra dice an active effect adds to a d20 test (Bless: "1d4"). */
function bonusDice(ctx: Ctx, u: Unit, kind: "attack" | "save" | "check"): number {
  let sum = 0;
  for (const e of u.st.effects) {
    const v = e.mods[`${kind}.dice`];
    if (typeof v === "string") sum += rollExpr(parseDice(v), ctx.rng).total;
  }
  return sum;
}

export function d20Test(
  ctx: Ctx,
  u: Unit,
  mod: number,
  advantage: Advantage,
  purpose: "check" | "save" | "attack" | "initiative" | "death-save" | "concentration",
  label: string,
  target?: number,
): D20Result {
  const extra =
    purpose === "attack" || purpose === "save" || purpose === "check"
      ? bonusDice(ctx, u, purpose)
      : 0;
  let r = rollD20(mod + exhaustionPenalty(u) + extra, advantage, ctx.rng);
  // Bardic Inspiration: spent automatically on a failed test it might rescue.
  const insp = inspirationDie(u);
  if (
    insp &&
    target !== undefined &&
    r.total < target &&
    r.natural !== 1 &&
    purpose !== "initiative"
  ) {
    const add = rollExpr(parseDice(insp), ctx.rng);
    u.st.effects = u.st.effects.filter((e) => typeof e.mods.inspiration !== "string");
    emit(ctx, {
      type: "roll",
      who: u.def.id,
      purpose: "other",
      label: "Bardic Inspiration",
      roll: { expr: add.expr, dice: add.dice, modifier: 0, total: add.total },
    });
    r = { ...r, total: r.total + add.total, modifier: r.modifier + add.total };
  }
  const success = target === undefined ? null : r.total >= target;
  emit(ctx, {
    type: "roll",
    who: u.def.id,
    purpose,
    label,
    roll: { expr: r.expr, dice: r.dice, modifier: r.modifier, total: r.total },
    advantage,
    ...(target !== undefined ? { target } : {}),
    ...(success !== null ? { success } : {}),
    natural: r.natural,
  });
  return { total: r.total, natural: r.natural, success };
}

/** An ability check (with a skill when given). */
export function abilityCheck(
  ctx: Ctx,
  id: string,
  ability: AbilityKey,
  skill: SkillId | null,
  dc: number | null,
  advantage: Advantage = "normal",
): D20Result {
  const u = unitOf(ctx, id);
  const sources: Advantage[] = [advantage];
  if (hasCondition(u, "poisoned") || hasCondition(u, "frightened")) sources.push("disadvantage");
  if (ability === "str" && hasEffectFlag(u, "rage")) sources.push("advantage");
  if (skill === "perception" && hasHook(u, "keen-senses")) sources.push("advantage");
  if (skill === "stealth" && hasEffectFlag(u, "stealth.disadvantage")) sources.push("disadvantage");
  const mod = skill ? skillMod(u, skill) : abilityCheckMod(u, ability);
  const label = skill ? skill.replace(/-/g, " ") : `${ability.toUpperCase()} check`;
  const res = d20Test(ctx, u, mod, combineAdvantage(sources), "check", label, dc ?? undefined);
  emit(ctx, { type: "check", who: id, skill, ability, dc, total: res.total, success: res.success });
  return res;
}

export interface SaveOptions {
  readonly magical?: boolean;
  readonly sourceId?: string | null;
  readonly advantage?: Advantage;
}

/** A saving throw. Auto-fails STR/DEX saves while paralyzed, stunned, unconscious or petrified. */
export function savingThrow(
  ctx: Ctx,
  id: string,
  ability: AbilityKey,
  dc: number,
  opts: SaveOptions = {},
): boolean {
  const u = unitOf(ctx, id);
  const autoFail =
    (ability === "str" || ability === "dex") &&
    ["paralyzed", "stunned", "unconscious", "petrified"].some((c) =>
      hasCondition(u, c as Condition),
    );
  if (autoFail) {
    emit(ctx, {
      type: "roll",
      who: id,
      purpose: "save",
      label: `${ability.toUpperCase()} save (automatic failure)`,
      roll: { expr: "—", dice: [], modifier: 0, total: 0 },
      target: dc,
      success: false,
    });
    return false;
  }
  const sources: Advantage[] = [opts.advantage ?? "normal"];
  if (opts.magical && hasHook(u, "magic-resistance")) sources.push("advantage");
  if (ability === "dex" && hasCondition(u, "restrained")) sources.push("disadvantage");
  if (ability === "dex" && hasEffectFlag(u, "dodge")) sources.push("advantage");
  if (ability === "str" && hasEffectFlag(u, "rage")) sources.push("advantage");
  if (hasHook(u, "dwarven-resilience") && opts.magical === false) sources.push("normal");
  const res = d20Test(
    ctx,
    u,
    saveMod(u, ability),
    combineAdvantage(sources),
    "save",
    `${ability.toUpperCase()} save`,
    dc,
  );
  let ok = res.success === true;
  if (!ok && hasHook(u, "legendary-resistance")) {
    const left = (u.st.resourcesUsed["legendary-resistance"] ?? 0) < legendaryResistances(u);
    if (left) {
      u.st.resourcesUsed["legendary-resistance"] =
        (u.st.resourcesUsed["legendary-resistance"] ?? 0) + 1;
      emit(ctx, {
        type: "resource",
        who: id,
        resource: "Legendary Resistance",
        left: legendaryResistances(u) - (u.st.resourcesUsed["legendary-resistance"] ?? 0),
      });
      ok = true;
    }
  }
  return ok;
}

function legendaryResistances(u: Unit): number {
  const t = u.def.traits.find((x) => x.hooks.includes("legendary-resistance"));
  const m = /\((\d)\/Day/i.exec(t?.name ?? "");
  return m ? Number(m[1]) : 3;
}

/* -------------------------------------------------------------- attacks */

export interface AttackPlan {
  readonly legal: boolean;
  readonly reason?: string;
  readonly advantage: Advantage;
  readonly reasons: readonly string[];
  readonly autoCrit: boolean;
  readonly cover: number;
  readonly distance: number;
}

function hostilesWithin(ctx: Ctx, u: Unit, feet: number): Unit[] {
  if (!u.st.pos) return [];
  return Object.values(ctx.w.units).filter(
    (o) =>
      o.side !== u.side &&
      o.side !== "neutral" &&
      isActive(o) &&
      o.st.pos !== null &&
      u.st.pos !== null &&
      feetBetween(u.st.pos, u.def.size, o.st.pos, o.def.size) <= feet,
  );
}

function alliesOf(ctx: Ctx, u: Unit): Unit[] {
  return Object.values(ctx.w.units).filter((o) => o.side === u.side && o.def.id !== u.def.id);
}

export function occupiedSquares(ctx: Ctx, except: readonly string[] = []): Set<string> {
  const out = new Set<string>();
  for (const u of Object.values(ctx.w.units)) {
    if (!u.st.pos || isDown(u) || except.includes(u.def.id)) continue;
    for (const c of footprint(u.st.pos, u.def.size)) out.add(key(c));
  }
  return out;
}

/** Everything that decides an attack roll before the dice: legality, advantage, cover. */
export function planAttack(
  ctx: Ctx,
  attacker: Unit,
  target: Unit,
  attack: AttackEffect,
  def: ActionDef,
): AttackPlan {
  const sources: Advantage[] = [];
  const reasons: string[] = [];
  const add = (a: Advantage, why: string) => {
    sources.push(a);
    reasons.push(`${a === "advantage" ? "+" : "−"} ${why}`);
  };
  const battle = ctx.w.battle;
  let distance = 5;
  let cover = 0;
  const ranged =
    attack.attackType === "ranged" || (attack.attackType === "melee-or-ranged" && false);
  let isRangedNow = ranged;
  if (battle && attacker.st.pos && target.st.pos) {
    distance = feetBetween(attacker.st.pos, attacker.def.size, target.st.pos, target.def.size);
    const reach = (attack.reach ?? 5) + effectMod(attacker, "reach");
    if (attack.attackType === "melee-or-ranged") isRangedNow = distance > reach;
    if (!isRangedNow) {
      if (distance > reach)
        return {
          legal: false,
          reason: `out of reach (${distance} ft, reach ${reach} ft)`,
          advantage: "normal",
          reasons,
          autoCrit: false,
          cover: 0,
          distance,
        };
    } else {
      const normal = attack.range?.normal ?? 5;
      const long = attack.range?.long ?? normal;
      if (distance > long)
        return {
          legal: false,
          reason: `out of range (${distance} ft)`,
          advantage: "normal",
          reasons,
          autoCrit: false,
          cover: 0,
          distance,
        };
      if (distance > normal) add("disadvantage", "long range");
      if (hostilesWithin(ctx, attacker, 5).length > 0) add("disadvantage", "enemy within 5 ft");
    }
    if (!canSee(battle.map, attacker.st.pos, attacker.def.size, target.st.pos, target.def.size)) {
      add("disadvantage", "can't see the target");
    }
    const c = coverBetween(
      battle.map,
      attacker.st.pos,
      attacker.def.size,
      target.st.pos,
      target.def.size,
      occupiedSquares(ctx, [attacker.def.id, target.def.id]),
    );
    if (c === "total")
      return {
        legal: false,
        reason: "the target has total cover",
        advantage: "normal",
        reasons,
        autoCrit: false,
        cover: 0,
        distance,
      };
    cover = coverBonus(c);
    if (cover > 0) reasons.push(`${c} cover (+${cover} AC)`);
  }
  // Attacker conditions.
  if (hasCondition(attacker, "blinded")) add("disadvantage", "blinded");
  if (hasCondition(attacker, "poisoned")) add("disadvantage", "poisoned");
  if (hasCondition(attacker, "prone")) add("disadvantage", "prone");
  if (hasCondition(attacker, "restrained")) add("disadvantage", "restrained");
  if (attacker.st.conditions.some((c) => c.condition === "frightened"))
    add("disadvantage", "frightened");
  if (hasCondition(attacker, "invisible") || attacker.st.hidden)
    add("advantage", "unseen attacker");
  if (hasEffectFlag(attacker, "reckless") && !isRangedNow) add("advantage", "reckless attack");
  if (hasEffectFlag(attacker, "attack.advantage")) add("advantage", "effect");
  // Target conditions.
  for (const c of [
    "blinded",
    "paralyzed",
    "petrified",
    "restrained",
    "stunned",
    "unconscious",
  ] as const) {
    if (hasCondition(target, c)) add("advantage", `target ${c}`);
  }
  if (hasCondition(target, "prone")) {
    if (distance <= 5) add("advantage", "target prone");
    else add("disadvantage", "target prone at range");
  }
  if (hasCondition(target, "invisible") || target.st.hidden) add("disadvantage", "unseen target");
  if (hasEffectFlag(target, "dodge") && !hasCondition(target, "incapacitated"))
    add("disadvantage", "target dodging");
  if (hasEffectFlag(target, "reckless")) add("advantage", "target attacked recklessly");
  if (hasEffectFlag(target, "outlined")) add("advantage", "target outlined (Faerie Fire)");
  if (hasEffectFlag(target, "blurred")) add("disadvantage", "target blurred");
  if (hasHook(attacker, "pack-tactics") && target.st.pos) {
    const tp = target.st.pos;
    const ally = alliesOf(ctx, attacker).some(
      (a) =>
        isActive(a) &&
        a.st.pos !== null &&
        feetBetween(a.st.pos, a.def.size, tp, target.def.size) <= 5,
    );
    if (ally) add("advantage", "pack tactics");
  }
  if (hasHook(attacker, "sunlight-sensitivity") && battle && attacker.st.pos && lightIsSun(ctx))
    add("disadvantage", "sunlight");
  const autoCrit =
    distance <= 5 && (hasCondition(target, "paralyzed") || hasCondition(target, "unconscious"));
  void def;
  return { legal: true, advantage: combineAdvantage(sources), reasons, autoCrit, cover, distance };
}

function lightIsSun(_ctx: Ctx): boolean {
  return false;
}

export interface AttackResult {
  readonly hit: boolean;
  readonly crit: boolean;
}

/** Roll an attack and, on a hit, apply its on-hit effects. Extra on-hit damage (Sneak Attack, Smite) via `extra`. */
export function resolveAttack(
  ctx: Ctx,
  attackerId: string,
  targetId: string,
  def: ActionDef,
  attack: AttackEffect,
  extra: readonly OutcomeEffect[] = [],
  planned?: AttackPlan,
): AttackResult {
  const attacker = unitOf(ctx, attackerId);
  const target = unitOf(ctx, targetId);
  const plan = planned ?? planAttack(ctx, attacker, target, attack, def);
  const bonus = attack.bonus + effectMod(attacker, "attack");
  const ac = currentAc(target) + plan.cover;
  const roll = d20Test(ctx, attacker, bonus, plan.advantage, "attack", def.name, ac);
  const nat20 = roll.natural === 20;
  const nat1 = roll.natural === 1;
  let hit = !nat1 && (nat20 || roll.total >= ac);
  let crit = hit && (nat20 || plan.autoCrit || (roll.natural >= critRange(attacker) && !nat1));
  let halve = false;
  if (hit) {
    const melee =
      attack.attackType === "melee" ||
      (attack.attackType === "melee-or-ranged" && plan.distance <= (attack.reach ?? 5));
    const r = reactToHit(target, ctx.w.battle, roll.total, ac, crit, melee);
    if (r.used && ctx.w.battle) {
      ctx.w.battle.reactionsUsed.push(targetId);
      if (r.used === "shield") {
        target.st.slotsUsed[0] = (target.st.slotsUsed[0] ?? 0) + 1;
        applyOutcomes(
          ctx,
          targetId,
          targetId,
          [
            {
              kind: "buff",
              name: "Shield",
              mods: { ac: 5 },
              endsAt: "start-of-turn",
              endsOn: "source",
            },
          ],
          { crit: false, label: "Shield", dc: null },
        );
      }
      emit(ctx, {
        type: "action",
        who: targetId,
        action: r.used === "shield" ? "Shield" : r.used === "parry" ? "Parry" : "Uncanny Dodge",
        cost: "reaction",
      });
      if (r.acBonus > 0 && roll.total < ac + r.acBonus && !nat20) {
        hit = false;
        crit = false;
      }
      halve = r.halve;
    }
  }
  emit(ctx, {
    type: "attack",
    attacker: attackerId,
    target: targetId,
    action: def.name,
    hit,
    crit,
    total: roll.total,
    ac,
    reasons: [...plan.reasons],
  });
  attacker.st.hidden = false;
  if (hit) {
    applyOutcomes(ctx, attackerId, targetId, [...attack.onHit, ...extra], {
      crit,
      label: def.name,
      dc: null,
      half: halve,
    });
    if (attack.note)
      emit(ctx, {
        type: "narrative",
        who: attackerId,
        text: `${def.name} (on hit): ${attack.note}`,
      });
  }
  return { hit, crit };
}

function critRange(u: Unit): number {
  const v = u.st.effects.find((e) => typeof e.mods["crit.range"] === "number")?.mods["crit.range"];
  return typeof v === "number" ? v : 20;
}

/* ---------------------------------------------------------------- saves */

/** Resolve a save effect against each target; returns which failed. */
export function resolveSaveEffect(
  ctx: Ctx,
  sourceId: string,
  targetIds: readonly string[],
  save: SaveEffect,
  label: string,
  dcOverride?: number,
  magical = false,
  spellId?: string,
): string[] {
  const dc = dcOverride ?? save.dc;
  const failed: string[] = [];
  // Damage is rolled once for every target (PHB).
  const shared = new Map<OutcomeEffect, DiceRoll>();
  for (const e of save.onFail) {
    if (e.kind === "damage") {
      const r = rollExpr(parseDice(e.dice), ctx.rng);
      shared.set(e, r);
      emit(ctx, {
        type: "roll",
        who: sourceId,
        purpose: "damage",
        label: `${label} damage`,
        roll: { expr: r.expr, dice: r.dice, modifier: r.modifier, total: r.total },
      });
    }
  }
  for (const tid of targetIds) {
    const target = ctx.w.units[tid];
    if (!target || target.st.dead) continue;
    const ok = savingThrow(ctx, tid, save.ability, dc, { magical, sourceId });
    if (!ok) {
      failed.push(tid);
      applyOutcomes(ctx, sourceId, tid, save.onFail, {
        crit: false,
        label,
        dc,
        rolled: shared,
        ...(spellId ? { spellId } : {}),
      });
    } else if (save.onSuccess === "half") {
      const halves = save.onFail.filter((e) => e.kind === "damage");
      applyOutcomes(ctx, sourceId, tid, halves, {
        crit: false,
        label,
        dc,
        rolled: shared,
        half: true,
      });
    } else if (Array.isArray(save.onSuccess)) {
      applyOutcomes(ctx, sourceId, tid, save.onSuccess, {
        crit: false,
        label,
        dc,
        ...(spellId ? { spellId } : {}),
      });
    }
  }
  if (save.note) emit(ctx, { type: "narrative", who: sourceId, text: `${label}: ${save.note}` });
  return failed;
}

/* ------------------------------------------------------------- outcomes */

interface OutcomeOptions {
  readonly crit: boolean;
  readonly label: string;
  readonly dc: number | null;
  /** Pre-rolled damage shared by several targets (area effects). */
  readonly rolled?: ReadonlyMap<OutcomeEffect, DiceRoll>;
  readonly half?: boolean;
  /** Flat bonus to the first damage/heal (spellcasting modifier…). */
  readonly flat?: number;
  /** The spell that holds conditions/buffs applied here (ends with concentration). */
  readonly spellId?: string;
}

export function applyOutcomes(
  ctx: Ctx,
  sourceId: string | null,
  targetId: string,
  effects: readonly OutcomeEffect[],
  opts: OutcomeOptions,
): void {
  let flatUsed = false;
  const source = sourceId ? ctx.w.units[sourceId] : undefined;
  // One attack or effect is one damage instance: a rider (a bite's acid) landing after the first
  // part dropped the target adds to the same hit, not a fresh hit on a dying creature.
  const upBefore = (ctx.w.units[targetId]?.st.hp ?? 0) > 0;
  for (const e of effects) {
    const target = ctx.w.units[targetId];
    if (!target || target.st.dead) return;
    switch (e.kind) {
      case "damage": {
        let total: number;
        const pre = opts.rolled?.get(e);
        if (pre) total = pre.total;
        else {
          const expr = parseDice(e.dice);
          const r = rollExpr(opts.crit ? critExpr(expr) : expr, ctx.rng);
          total = r.total;
          emit(ctx, {
            type: "roll",
            who: sourceId ?? targetId,
            purpose: "damage",
            label: `${opts.label} ${e.type}`,
            roll: { expr: r.expr, dice: r.dice, modifier: r.modifier, total: r.total },
          });
        }
        if (!flatUsed && opts.flat) {
          total += opts.flat;
          flatUsed = true;
        }
        if (source && !opts.rolled) total += damageBonus(source, opts.label);
        if (opts.half) total = Math.floor(total / 2);
        dealDamage(ctx, targetId, Math.max(0, total), e.type, sourceId, {
          crit: opts.crit,
          sameHit: upBefore,
        });
        break;
      }
      case "heal": {
        const r = rollExpr(parseDice(e.dice), ctx.rng);
        emit(ctx, {
          type: "roll",
          who: sourceId ?? targetId,
          purpose: "heal",
          label: opts.label,
          roll: { expr: r.expr, dice: r.dice, modifier: r.modifier, total: r.total },
        });
        let amount = r.total;
        if (!flatUsed && opts.flat) {
          amount += opts.flat;
          flatUsed = true;
        }
        heal(ctx, targetId, Math.max(0, amount));
        break;
      }
      case "temp-hp": {
        const r = rollExpr(parseDice(e.dice), ctx.rng);
        const amount = r.total + (!flatUsed && opts.flat ? opts.flat : 0);
        flatUsed = flatUsed || Boolean(opts.flat);
        if (amount > target.st.tempHp) target.st.tempHp = amount;
        emit(ctx, { type: "temp-hp", target: targetId, amount });
        break;
      }
      case "condition": {
        if (e.maxSize && SIZES.indexOf(target.def.size) > SIZES.indexOf(e.maxSize)) break;
        addCondition(ctx, targetId, e, sourceId, opts.dc, opts.spellId ?? null);
        break;
      }
      case "forced-move": {
        if (e.maxSize && SIZES.indexOf(target.def.size) > SIZES.indexOf(e.maxSize)) break;
        if (source) forcedMove(ctx, source, target, e.direction, e.feet);
        break;
      }
      case "buff": {
        const endsOn = e.endsOn === "target" ? targetId : (sourceId ?? targetId);
        target.st.effects = target.st.effects.filter(
          (x) => !(x.name === e.name && x.source === sourceId),
        );
        target.st.effects.push({
          id: `${e.name}:${sourceId ?? "?"}`,
          name: e.name,
          source: sourceId,
          spellId: opts.spellId ?? null,
          roundsLeft: e.rounds ?? null,
          endsAt: e.endsAt ?? null,
          endsOnTurnOf: e.endsAt ? endsOn : null,
          mods: e.mods,
        });
        emit(ctx, { type: "effect", target: targetId, name: e.name, added: true });
        break;
      }
      case "narrative":
        emit(ctx, { type: "narrative", who: sourceId, text: `${opts.label}: ${e.text}` });
        break;
    }
  }
}

/** Flat damage bonuses from effects (Rage +2 on STR melee). */
function damageBonus(source: Unit, _label: string): number {
  return effectMod(source, "damage");
}

/* --------------------------------------------------------------- damage */

export function dealDamage(
  ctx: Ctx,
  targetId: string,
  raw: number,
  type: DamageType,
  sourceId: string | null,
  opts: { crit?: boolean; sameHit?: boolean } = {},
): void {
  const t = unitOf(ctx, targetId);
  if (t.st.dead) return;
  let amount = raw;
  let modifier: "resisted" | "vulnerable" | "immune" | null = null;
  const resist =
    t.def.resist.includes(type) ||
    hasCondition(t, "petrified") ||
    t.st.effects.some((e) => e.mods[`resist.${type}`] === true);
  if (t.def.immune.includes(type)) {
    amount = 0;
    modifier = "immune";
  } else {
    if (resist) {
      amount = Math.floor(amount / 2);
      modifier = "resisted";
    }
    if (t.def.vulnerable.includes(type)) {
      amount *= 2;
      modifier = modifier === "resisted" ? null : "vulnerable";
    }
  }
  const absorbed = Math.min(t.st.tempHp, amount);
  t.st.tempHp -= absorbed;
  const rest = amount - absorbed;
  const wasDown = t.st.hp <= 0;
  const overflow = rest - t.st.hp;
  t.st.hp = Math.max(0, t.st.hp - rest);
  emit(ctx, {
    type: "damage",
    target: targetId,
    source: sourceId,
    amount,
    damageType: type,
    modifier,
    absorbed,
    hpAfter: t.st.hp,
  });
  if (rest <= 0) return;
  if (wasDown) {
    if (usesDeathSaves(t)) {
      if (rest >= t.def.maxHp) {
        die(ctx, t);
        return;
      }
      if (!opts.sameHit) addDeathFailures(ctx, t, opts.crit ? 2 : 1);
    }
    return;
  }
  if (t.st.concentration) concentrationCheck(ctx, t, rest);
  if (t.st.hp === 0) dropToZero(ctx, t, overflow, type, opts.crit ?? false);
}

/** PCs and companions make death saves; ordinary monsters and NPCs just die. */
export function usesDeathSaves(u: Unit): boolean {
  return u.def.level !== null || u.control !== "ai";
}

function dropToZero(ctx: Ctx, t: Unit, overflow: number, type: DamageType, crit: boolean): void {
  if (hasHook(t, "undead-fortitude") && type !== "radiant" && !crit) {
    const dc = 5 + Math.max(0, overflow + t.st.hp);
    if (savingThrow(ctx, t.def.id, "con", Math.min(30, dc))) {
      t.st.hp = 1;
      emit(ctx, {
        type: "narrative",
        who: t.def.id,
        text: "Undead Fortitude: it drops to 1 Hit Point instead.",
      });
      return;
    }
  }
  if (
    hasHook(t, "relentless-endurance") &&
    (t.st.resourcesUsed["relentless-endurance"] ?? 0) === 0
  ) {
    t.st.resourcesUsed["relentless-endurance"] = 1;
    t.st.hp = 1;
    emit(ctx, {
      type: "narrative",
      who: t.def.id,
      text: "Relentless Endurance: drops to 1 Hit Point instead.",
    });
    return;
  }
  if (usesDeathSaves(t) && overflow < t.def.maxHp) {
    endConcentration(ctx, t);
    addCondition(ctx, t.def.id, { kind: "condition", condition: "unconscious" }, null, null);
    addCondition(ctx, t.def.id, { kind: "condition", condition: "prone" }, null, null);
    t.st.deathSaves = { successes: 0, failures: 0 };
    t.st.stable = false;
    emit(ctx, { type: "dropped", who: t.def.id });
    return;
  }
  die(ctx, t);
}

function die(ctx: Ctx, t: Unit): void {
  endConcentration(ctx, t);
  t.st.dead = true;
  t.st.hp = 0;
  t.st.conditions = [];
  t.st.effects = [];
  emit(ctx, { type: "died", who: t.def.id });
}

function addDeathFailures(ctx: Ctx, t: Unit, n: number): void {
  t.st.stable = false;
  t.st.deathSaves.failures = Math.min(3, t.st.deathSaves.failures + n);
  emit(ctx, { type: "death-save", who: t.def.id, ...t.st.deathSaves });
  if (t.st.deathSaves.failures >= 3) die(ctx, t);
}

export function deathSave(ctx: Ctx, id: string): void {
  const t = unitOf(ctx, id);
  if (t.st.dead || t.st.hp > 0 || t.st.stable) return;
  const r = d20Test(ctx, t, 0, "normal", "death-save", "Death save", 10);
  if (r.natural === 20) {
    t.st.hp = 1;
    t.st.deathSaves = { successes: 0, failures: 0 };
    removeCondition(ctx, id, "unconscious");
    emit(ctx, { type: "revived", who: id });
    return;
  }
  if (r.natural === 1) {
    addDeathFailures(ctx, t, 2);
    return;
  }
  if (r.success) {
    t.st.deathSaves.successes += 1;
    emit(ctx, { type: "death-save", who: id, ...t.st.deathSaves });
    if (t.st.deathSaves.successes >= 3) {
      t.st.stable = true;
      emit(ctx, { type: "stabilized", who: id });
    }
  } else addDeathFailures(ctx, t, 1);
}

export function heal(ctx: Ctx, id: string, amount: number): void {
  const t = unitOf(ctx, id);
  if (t.st.dead || amount <= 0) return;
  const wasDown = t.st.hp <= 0;
  t.st.hp = Math.min(t.def.maxHp, t.st.hp + amount);
  emit(ctx, { type: "heal", target: id, amount, hpAfter: t.st.hp });
  if (wasDown && t.st.hp > 0) {
    t.st.deathSaves = { successes: 0, failures: 0 };
    t.st.stable = false;
    removeCondition(ctx, id, "unconscious");
    emit(ctx, { type: "revived", who: id });
  }
}

/** Stabilize a dying creature (Medicine DC 10 check, Spare the Dying, a healer's kit). */
export function stabilize(ctx: Ctx, id: string): void {
  const t = unitOf(ctx, id);
  if (t.st.dead || t.st.hp > 0) return;
  t.st.stable = true;
  t.st.deathSaves = { successes: 0, failures: 0 };
  emit(ctx, { type: "stabilized", who: id });
}

/* -------------------------------------------------------- concentration */

export function concentrationCheck(ctx: Ctx, u: Unit, damage: number): void {
  if (!u.st.concentration) return;
  const dc = Math.min(30, Math.max(10, Math.floor(damage / 2)));
  const ok = savingThrow(ctx, u.def.id, "con", dc, {
    advantage: hasFeature(u, "war-caster") ? "advantage" : "normal",
  });
  if (!ok) endConcentration(ctx, u);
}

export function endConcentration(ctx: Ctx, u: Unit): void {
  const c = u.st.concentration;
  if (!c) return;
  u.st.concentration = null;
  emit(ctx, { type: "concentration-broken", who: u.def.id, spellId: c.spellId });
  // Everything the spell holds ends — on every creature.
  for (const o of Object.values(ctx.w.units)) {
    const before = o.st.conditions.length;
    o.st.conditions = o.st.conditions.filter(
      (x) => !(x.spellId === c.spellId && x.source === u.def.id),
    );
    if (o.st.conditions.length !== before) {
      emit(ctx, { type: "narrative", who: o.def.id, text: `${c.spellId} ends on ${o.def.name}.` });
    }
    o.st.effects = o.st.effects.filter((x) => !(x.spellId === c.spellId && x.source === u.def.id));
  }
}

/* ----------------------------------------------------------- conditions */

export function addCondition(
  ctx: Ctx,
  targetId: string,
  e: ConditionEffect,
  sourceId: string | null,
  dc: number | null,
  spellId: string | null = null,
): void {
  const t = unitOf(ctx, targetId);
  if (t.st.dead) return;
  if (t.def.conditionImmune.includes(e.condition)) {
    emit(ctx, {
      type: "narrative",
      who: targetId,
      text: `${t.def.name} is immune to being ${e.condition}.`,
    });
    return;
  }
  if (e.condition === "charmed" && hasHook(t, "fey-ancestry")) {
    // Advantage was owed on the save; the engine can't re-roll here — note it for the DM.
  }
  const d = e.duration ?? null;
  const rounds =
    d === null
      ? null
      : d.unit === "round"
        ? d.amount
        : d.unit === "minute"
          ? d.amount * 10
          : d.unit === "hour"
            ? d.amount * 600
            : null;
  const existing = t.st.conditions.findIndex(
    (x) => x.condition === e.condition && x.source === sourceId,
  );
  const cond: ActiveCondition = {
    condition: e.condition,
    source: sourceId,
    duration: d,
    roundsLeft: rounds,
    repeatSave: e.repeatSave ?? null,
    spellId,
    escapeDc: e.condition === "grappled" ? (dc ?? null) : null,
  };
  if (existing >= 0) t.st.conditions[existing] = cond;
  else {
    t.st.conditions.push(cond);
    emit(ctx, {
      type: "condition",
      target: targetId,
      condition: e.condition,
      added: true,
      source: sourceId,
    });
  }
  if (["paralyzed", "stunned", "unconscious", "petrified"].includes(e.condition)) {
    endConcentration(ctx, t);
  }
}

export function removeCondition(
  ctx: Ctx,
  targetId: string,
  c: Condition,
  sourceId?: string | null,
): void {
  const t = unitOf(ctx, targetId);
  const before = t.st.conditions.length;
  t.st.conditions = t.st.conditions.filter(
    (x) => !(x.condition === c && (sourceId === undefined || x.source === sourceId)),
  );
  if (t.st.conditions.length !== before) {
    emit(ctx, {
      type: "condition",
      target: targetId,
      condition: c,
      added: false,
      source: sourceId ?? null,
    });
  }
}

/* -------------------------------------------------------- forced moves */

function forcedMove(
  ctx: Ctx,
  source: Unit,
  target: Unit,
  dir: "push" | "pull",
  feet: number,
): void {
  const battle = ctx.w.battle;
  if (!battle || !source.st.pos || !target.st.pos) return;
  const dx = Math.sign(target.st.pos.x - source.st.pos.x) * (dir === "push" ? 1 : -1);
  const dy = Math.sign(target.st.pos.y - source.st.pos.y) * (dir === "push" ? 1 : -1);
  if (dx === 0 && dy === 0) return;
  const occupied = occupiedSquares(ctx, [target.def.id]);
  const path: Point[] = [target.st.pos];
  let cur = target.st.pos;
  for (let i = 0; i < Math.floor(feet / 5); i++) {
    const next = { x: cur.x + dx, y: cur.y + dy };
    const ok = footprint(next, target.def.size).every(
      (c) => walkable(terrainAt(battle.map, c)) && !occupied.has(key(c)),
    );
    if (!ok) break;
    if (dir === "pull" && feetBetween(next, target.def.size, source.st.pos, source.def.size) < 5)
      break;
    cur = next;
    path.push(cur);
  }
  if (path.length > 1) {
    target.st.pos = cur;
    emit(ctx, { type: "moved", who: target.def.id, path, forced: true });
  }
}

/* -------------------------------------------------------- turn lifecycle */

export function startTurnOf(ctx: Ctx, id: string): void {
  const u = unitOf(ctx, id);
  const battle = ctx.w.battle;
  if (!battle) return;
  battle.reactionsUsed = battle.reactionsUsed.filter((x) => x !== id);
  battle.turnState = {
    unit: id,
    movement: speedOf(u),
    actionUsed: false,
    bonusUsed: false,
    attacksLeft: 0,
    extraActions: 0,
    disengaged: false,
    dodging: false,
    sneakUsed: false,
    objectUsed: false,
    multiattack: null,
  };
  emit(ctx, { type: "turn-start", who: id, round: battle.round });
  // Effects that end at the start of this creature's turn.
  for (const o of Object.values(ctx.w.units)) {
    const ending = o.st.effects.filter(
      (e) => e.endsAt === "start-of-turn" && e.endsOnTurnOf === id,
    );
    for (const e of ending)
      emit(ctx, { type: "effect", target: o.def.id, name: e.name, added: false });
    o.st.effects = o.st.effects.filter(
      (e) => !(e.endsAt === "start-of-turn" && e.endsOnTurnOf === id),
    );
    const conds = o.st.conditions.filter(
      (c) =>
        c.duration?.unit === "start-of-turn" &&
        (c.duration.turnOf === "source" ? c.source === id : o.def.id === id),
    );
    for (const c of conds) removeCondition(ctx, o.def.id, c.condition, c.source);
  }
  if (u.def.legendaryPerRound > 0) battle.legendaryLeft[id] = u.def.legendaryPerRound;
  // Recharge abilities.
  for (const a of [...u.def.actions, ...u.def.bonusActions]) {
    const need = a.usage?.recharge;
    if (!need || !u.st.spent[a.id]) continue;
    const r = rollExpr(parseDice("1d6"), ctx.rng);
    emit(ctx, {
      type: "roll",
      who: id,
      purpose: "recharge",
      label: `${a.name} recharge (${need}–6)`,
      roll: { expr: r.expr, dice: r.dice, modifier: 0, total: r.total },
      target: need,
      success: r.total >= need,
    });
    if (r.total >= need) {
      u.st.spent[a.id] = false;
      emit(ctx, { type: "recharged", who: id, action: a.name });
    }
  }
  // Regeneration (the pack/monster text names what stops it; the engine heals unless flagged).
  if (hasHook(u, "regeneration") && u.st.hp > 0 && !hasEffectFlag(u, "regeneration.blocked")) {
    const t = u.def.traits.find((x) => x.hooks.includes("regeneration"));
    const m = /regains (\d+) Hit Points/i.exec(t?.desc ?? "");
    if (m) heal(ctx, id, Number(m[1]));
  }
  u.st.effects = u.st.effects.filter((e) => !e.mods["regeneration.blocked"] || e.roundsLeft !== 0);
  if (u.st.hp <= 0 && !u.st.dead && !u.st.stable && usesDeathSaves(u)) deathSave(ctx, id);
}

export function endTurnOf(ctx: Ctx, id: string): void {
  const u = ctx.w.units[id];
  if (!u) return;
  // Repeat saves to end conditions.
  for (const c of [...u.st.conditions]) {
    if (!c.repeatSave || u.st.dead) continue;
    if (
      savingThrow(ctx, id, c.repeatSave.ability, c.repeatSave.dc, { magical: c.spellId !== null })
    ) {
      removeCondition(ctx, id, c.condition, c.source);
    }
  }
  // Durations tick at the end of the creature's own turn.
  for (const c of [...u.st.conditions]) {
    if (c.duration?.unit === "end-of-turn") {
      const ownerTurn = c.duration.turnOf === "source" ? c.source : id;
      if (ownerTurn === id) removeCondition(ctx, id, c.condition, c.source);
    } else if (c.roundsLeft !== null) {
      c.roundsLeft -= 1;
      if (c.roundsLeft <= 0) removeCondition(ctx, id, c.condition, c.source);
    }
  }
  for (const o of Object.values(ctx.w.units)) {
    const ending = o.st.effects.filter((e) => e.endsAt === "end-of-turn" && e.endsOnTurnOf === id);
    for (const e of ending)
      emit(ctx, { type: "effect", target: o.def.id, name: e.name, added: false });
    o.st.effects = o.st.effects.filter(
      (e) => !(e.endsAt === "end-of-turn" && e.endsOnTurnOf === id),
    );
  }
  for (const e of u.st.effects) if (e.roundsLeft !== null) e.roundsLeft -= 1;
  const expired = u.st.effects.filter((e) => e.roundsLeft !== null && e.roundsLeft <= 0);
  for (const e of expired) emit(ctx, { type: "effect", target: id, name: e.name, added: false });
  u.st.effects = u.st.effects.filter((e) => e.roundsLeft === null || e.roundsLeft > 0);
  if (u.st.concentration?.roundsLeft != null) {
    u.st.concentration.roundsLeft -= 1;
    if (u.st.concentration.roundsLeft <= 0) endConcentration(ctx, u);
  }
  emit(ctx, { type: "turn-end", who: id });
}

/** A d20 + initiative roll for each combatant; ties by DEX then id (stable). */
export function rollInitiative(
  ctx: Ctx,
  ids: readonly string[],
  surprised: readonly string[],
): { id: string; initiative: number }[] {
  const rolled = ids.map((id) => {
    const u = unitOf(ctx, id);
    const sources: Advantage[] = [];
    if (surprised.includes(id)) sources.push("disadvantage");
    if (hasCondition(u, "invisible")) sources.push("advantage");
    const r = d20Test(
      ctx,
      u,
      u.def.initiative + effectMod(u, "initiative"),
      combineAdvantage(sources),
      "initiative",
      "Initiative",
    );
    return { id, initiative: r.total, dex: u.def.abilities.dex };
  });
  rolled.sort((a, b) => b.initiative - a.initiative || b.dex - a.dex || a.id.localeCompare(b.id));
  return rolled.map(({ id, initiative }) => ({ id, initiative }));
}

/** Average damage of an effect list (AI planning — never used for real outcomes). */
export function expectedDamage(effects: readonly OutcomeEffect[]): number {
  let sum = 0;
  for (const e of effects) if (e.kind === "damage") sum += averageOf(parseDice(e.dice));
  return sum;
}

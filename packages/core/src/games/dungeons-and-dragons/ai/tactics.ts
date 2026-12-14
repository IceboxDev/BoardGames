/**
 * Deterministic battle AI: picks the next command for a creature on its turn.
 * Monsters always use it; companions use it as their stand-in whenever the
 * companion brain is slow, over budget or switched off. No model calls, no
 * randomness of its own — ties break by id — so a seeded battle replays
 * exactly.
 *
 * It plays sensibly, not optimally: focus the weakest enemy in reach, close
 * distance otherwise, open with an area save when it catches two or more
 * foes, keep ranged attackers out of melee, use the class basics (Rage,
 * Second Wind, Cunning Action) and stop attacking creatures that are down.
 */

import { attacksPerAction } from "../engine/classes";
import { expectedDamage, planAttack } from "../engine/combat";
import { applyBattleCommand, type BattleCommand, moveContext } from "../engine/commands";
import { isActive, isDown, resourceLeft, type Unit } from "../engine/creature";
import type { ActionDef, AttackEffect, SaveEffect } from "../engine/effects";
import type { EngineEvent } from "../engine/events";
import {
  areaCells,
  canSee,
  feetBetween,
  footprint,
  key,
  type Point,
  pathToward,
  reachable,
} from "../engine/grid";
import { castSource, spellEffects } from "../engine/spells";
import { makeCtx, type World } from "../engine/world";
import { spellById } from "../srd";
import type { Spell } from "../srd/schema";

function hostiles(w: World, u: Unit): Unit[] {
  return Object.values(w.units)
    .filter((o) => o.side !== u.side && o.side !== "neutral" && o.st.pos !== null && !isDown(o))
    .sort((a, b) => a.def.id.localeCompare(b.def.id));
}

function attacksOf(u: Unit): { def: ActionDef; attack: AttackEffect }[] {
  const out: { def: ActionDef; attack: AttackEffect }[] = [];
  for (const def of [...u.def.actions, ...u.def.bonusActions]) {
    if (def.usage?.recharge && u.st.spent[def.id]) continue;
    for (const e of def.effects) if (e.kind === "attack") out.push({ def, attack: e });
  }
  return out;
}

function maxReach(a: AttackEffect, distanceFallback = 5): number {
  if (a.attackType === "ranged") return a.range?.long ?? a.range?.normal ?? distanceFallback;
  if (a.attackType === "melee-or-ranged") return Math.max(a.reach ?? 5, a.range?.normal ?? 5);
  return a.reach ?? 5;
}

function dist(a: Unit, b: Unit): number {
  if (!a.st.pos || !b.st.pos) return Number.POSITIVE_INFINITY;
  return feetBetween(a.st.pos, a.def.size, b.st.pos, b.def.size);
}

/** Lower is better: wounded, close targets first. */
function targetScore(u: Unit, t: Unit): number {
  return t.st.hp + dist(u, t) / 5;
}

function bestTarget(w: World, u: Unit, within: number): Unit | null {
  const list = hostiles(w, u).filter((t) => dist(u, t) <= within);
  list.sort((a, b) => targetScore(u, a) - targetScore(u, b) || a.def.id.localeCompare(b.def.id));
  return list[0] ?? null;
}

function legalAttack(w: World, u: Unit, t: Unit, def: ActionDef, atk: AttackEffect): boolean {
  const ctx = makeCtx(structuredClone(w));
  const plan = planAttack(ctx, u, t, atk, def);
  return plan.legal && plan.advantage !== "disadvantage";
}

function anyLegalAttack(w: World, u: Unit, t: Unit, def: ActionDef, atk: AttackEffect): boolean {
  const ctx = makeCtx(structuredClone(w));
  return planAttack(ctx, u, t, atk, def).legal;
}

/** The area save worth using now: catches ≥ 2 foes and no allies, at its best aim point. */
function bestAreaSave(w: World, u: Unit): { def: ActionDef; point: Point; toward: Point } | null {
  const b = w.battle;
  if (!b || !u.st.pos) return null;
  let best: { def: ActionDef; point: Point; toward: Point; score: number } | null = null;
  for (const def of u.def.actions) {
    if (def.usage?.recharge && u.st.spent[def.id]) continue;
    if (def.usage?.perDay && (u.st.perDayUsed[def.id] ?? 0) >= def.usage.perDay) continue;
    const save = def.effects.find((e): e is SaveEffect => e.kind === "save" && e.area !== null);
    if (!save?.area) continue;
    const self = u.st.pos;
    const emanates =
      save.area.shape === "cone" || save.area.shape === "line" || save.area.shape === "emanation";
    const candidates: { point: Point; toward: Point }[] = emanates
      ? hostiles(w, u).map((t) => ({ point: self, toward: t.st.pos as Point }))
      : hostiles(w, u).map((t) => ({ point: t.st.pos as Point, toward: t.st.pos as Point }));
    for (const c of candidates) {
      const cells = new Set(areaCells(b.map, save.area, c.point, c.toward).map(key));
      let foes = 0;
      let friends = 0;
      for (const o of Object.values(w.units)) {
        if (!o.st.pos || isDown(o) || o.def.id === u.def.id) continue;
        if (!footprint(o.st.pos, o.def.size).some((s) => cells.has(key(s)))) continue;
        if (o.side === u.side) friends += 1;
        else if (o.side !== "neutral") foes += 1;
      }
      const score = foes * 10 - friends * 25;
      if (foes >= 2 && friends === 0 && (!best || score > best.score)) best = { def, ...c, score };
    }
  }
  return best ? { def: best.def, point: best.point, toward: best.toward } : null;
}

function multiattackOf(u: Unit): ActionDef | null {
  return u.def.actions.find((a) => a.effects.some((e) => e.kind === "multiattack")) ?? null;
}

/** Attacks a multiattack in progress still allows. */
function owedAttacks(w: World): string[] {
  const ma = w.battle?.turnState.multiattack;
  if (!ma) return [];
  return [
    ...ma.remaining.map((r) => r.actionId),
    ...(ma.pool && ma.pool.count > 0 ? ma.pool.from : []),
  ];
}

function moveToward(w: World, u: Unit, t: Unit, within: number): BattleCommand | null {
  const b = w.battle;
  if (!b || !u.st.pos || !t.st.pos) return null;
  if (b.turnState.movement < 5) return null;
  const ctx = makeCtx(structuredClone(w));
  const mc = moveContext(ctx, u);
  const path = pathToward(mc, u.st.pos, t.st.pos, t.def.size, within, b.turnState.movement);
  if (!path || path.length < 2) return null;
  return { type: "move", unit: u.def.id, path };
}

/** Step out of melee when the creature fights at range. */
function retreatFromMelee(w: World, u: Unit): BattleCommand | null {
  const b = w.battle;
  if (!b || !u.st.pos || b.turnState.movement < 5) return null;
  const foes = hostiles(w, u);
  const ctx = makeCtx(structuredClone(w));
  const options = reachable(moveContext(ctx, u), u.st.pos, b.turnState.movement);
  let best: { path: Point[]; score: number } | null = null;
  for (const v of options.values()) {
    const end = v.path[v.path.length - 1];
    if (!end || v.path.length < 2) continue;
    const nearest = Math.min(
      ...foes.map((f) => (f.st.pos ? feetBetween(end, u.def.size, f.st.pos, f.def.size) : 999)),
    );
    if (nearest <= 5) continue;
    const score = Math.min(nearest, 30) - v.cost / 10;
    if (!best || score > best.score) best = { path: v.path, score };
  }
  return best ? { type: "move", unit: u.def.id, path: best.path } : null;
}

/* ---------------------------------------------------------------- spells */

interface Castable {
  readonly spell: Spell;
  readonly slot: number;
}

/** Spells the creature can cast right now with the action economy left (lowest slot that works). */
function castables(w: World, u: Unit): Castable[] {
  const sc = u.def.spellcasting;
  const ts = w.battle?.turnState;
  if (!sc || !ts) return [];
  const out: Castable[] = [];
  for (const id of [...sc.cantrips, ...sc.spells, ...sc.atWill, ...Object.keys(sc.perDay)]) {
    const sp = spellById(id);
    if (!sp || sp.narrative || sp.cost === "long" || sp.cost === "reaction") continue;
    if (sp.cost === "bonus" ? ts.bonusUsed : ts.actionUsed && ts.extraActions === 0) continue;
    if (sp.cost === "action" && ts.attacksLeft > 0) continue;
    for (let slot = sp.level; slot <= 9; slot++) {
      const src = castSource(u, sp, slot);
      if (
        src === "slot" ||
        src === "pact" ||
        src === "at-will" ||
        src === "per-day" ||
        src === "cantrip"
      ) {
        out.push({ spell: sp, slot });
        break;
      }
      if (sp.level === 0) break;
    }
  }
  return out;
}

function inSpellRange(w: World, u: Unit, t: Unit, sp: Spell): boolean {
  const b = w.battle;
  if (!b || !u.st.pos || !t.st.pos) return false;
  const range = sp.rangeFeet ?? 0;
  if (dist(u, t) > Math.max(5, range)) return false;
  return canSee(b.map, u.st.pos, u.def.size, t.st.pos, t.def.size);
}

/** Heal a downed or badly hurt ally (bonus-action heals first). */
function healingMove(w: World, u: Unit): BattleCommand | null {
  const heals = castables(w, u)
    .filter((c) => c.spell.effects.some((e) => e.kind === "heal") && !c.spell.area)
    .sort((a, b) => Number(b.spell.cost === "bonus") - Number(a.spell.cost === "bonus"));
  if (heals.length === 0) return null;
  const allies = Object.values(w.units)
    .filter(
      (o) =>
        o.side === u.side &&
        !o.st.dead &&
        o.st.pos &&
        (o.st.hp <= 0 || o.st.hp / o.def.maxHp < 0.35),
    )
    .sort((a, b) => a.st.hp - b.st.hp || a.def.id.localeCompare(b.def.id));
  for (const ally of allies) {
    for (const h of heals) {
      if (inSpellRange(w, u, ally, h.spell))
        return {
          type: "cast",
          unit: u.def.id,
          spellId: h.spell.id,
          slot: h.slot,
          targets: [ally.def.id],
        };
    }
  }
  return null;
}

/** The best single-target damage spell and its target, with its expected damage. */
function damageSpell(w: World, u: Unit): { cmd: BattleCommand; expected: number } | null {
  let best: { cmd: BattleCommand; expected: number } | null = null;
  for (const c of castables(w, u)) {
    if (c.spell.area) continue;
    // Keep leveled slots for healing when a cantrip does the job.
    const effs = spellEffects(u, c.spell, c.slot);
    let expected = 0;
    for (const e of effs) {
      if (e.kind === "attack") expected += expectedDamage(e.onHit) * 0.6;
      else if (e.kind === "save") expected += expectedDamage(e.onFail) * 0.55;
      else if (e.kind === "damage") expected += expectedDamage([e]);
    }
    if (expected <= 0) continue;
    if (c.spell.level > 0) expected *= 0.8;
    const t = hostiles(w, u)
      .filter((h) => inSpellRange(w, u, h, c.spell))
      .sort((a, b) => targetScore(u, a) - targetScore(u, b))[0];
    if (!t) continue;
    if (!best || expected > best.expected) {
      best = {
        cmd: {
          type: "cast",
          unit: u.def.id,
          spellId: c.spell.id,
          slot: c.slot,
          targets: [t.def.id],
        },
        expected,
      };
    }
  }
  return best;
}

/** The next command for `unitId`, whose turn it must be. Always returns something (end-turn at worst). */
export function nextTacticalCommand(w: World, unitId: string): BattleCommand {
  const end: BattleCommand = { type: "end-turn", unit: unitId };
  const b = w.battle;
  const u = w.units[unitId];
  if (!b || !u || b.turnState.unit !== unitId || !isActive(u)) return end;
  // Bystanders take no part in the fight.
  if (u.side === "neutral") return end;
  const ts = b.turnState;
  const actionFree = !ts.actionUsed || ts.extraActions > 0;
  const attacks = attacksOf(u);
  const reachMelee = Math.max(
    0,
    ...attacks.filter((a) => a.attack.attackType !== "ranged").map((a) => a.attack.reach ?? 5),
  );
  const rangedOnly = attacks.length > 0 && attacks.every((a) => a.attack.attackType === "ranged");

  // Class basics first.
  if (
    !ts.bonusUsed &&
    u.def.features.includes("barbarian-rage") &&
    resourceLeft(u, "rage") > 0 &&
    !u.st.effects.some((e) => e.mods.rage === true) &&
    hostiles(w, u).some((t) => dist(u, t) <= 30)
  ) {
    return { type: "feature", unit: unitId, feature: "rage" };
  }
  if (
    !ts.bonusUsed &&
    u.def.features.includes("fighter-second-wind") &&
    resourceLeft(u, "second-wind") > 0 &&
    u.st.hp <= u.def.maxHp / 2
  ) {
    return { type: "feature", unit: unitId, feature: "second-wind" };
  }

  // Keep friends alive first.
  const heal = healingMove(w, u);
  if (heal) return heal;
  // No healing to hand: a friend dying right beside us gets steadied (Medicine, DC 10) before
  // the fight goes on — the party's only way back when its healer is the one who fell.
  if (actionFree && u.side === "party" && !ts.actionUsed) {
    const dying = Object.values(w.units)
      .filter(
        (o) =>
          o.side === "party" &&
          o.def.id !== u.def.id &&
          o.st.hp <= 0 &&
          !o.st.dead &&
          !o.st.stable &&
          o.def.level !== null &&
          dist(u, o) <= 5,
      )
      .sort(
        (a, b) =>
          b.st.deathSaves.failures - a.st.deathSaves.failures || a.def.id.localeCompare(b.def.id),
      );
    const friend = dying[0];
    if (friend) return { type: "stabilize", unit: unitId, target: friend.def.id };
  }

  // A multiattack under way: spend its attacks.
  const owed = owedAttacks(w);
  if (owed.length > 0) {
    for (const a of attacks.filter((x) => owed.includes(x.def.id))) {
      const t = bestTarget(w, u, maxReach(a.attack));
      if (t && anyLegalAttack(w, u, t, a.def, a.attack))
        return { type: "attack", unit: unitId, actionId: a.def.id, target: t.def.id };
    }
    const near = bestTarget(w, u, 1000);
    if (near) {
      const mv = moveToward(w, u, near, reachMelee || 5);
      if (mv) return mv;
    }
    return end;
  }

  // Extra Attack swings left over from an Attack action.
  if (ts.attacksLeft > 0) {
    for (const a of attacks.filter((x) => x.def.attackAction)) {
      const t = bestTarget(w, u, maxReach(a.attack));
      if (t && anyLegalAttack(w, u, t, a.def, a.attack))
        return { type: "attack", unit: unitId, actionId: a.def.id, target: t.def.id };
    }
  }

  if (actionFree) {
    const area = bestAreaSave(w, u);
    if (area) {
      const save = area.def.effects.find((e) => e.kind === "save");
      if (
        save?.kind === "save" &&
        save.area &&
        (save.area.shape === "cone" ||
          save.area.shape === "line" ||
          dist(u, hostiles(w, u)[0] ?? u) <= 120)
      ) {
        return {
          type: "use",
          unit: unitId,
          actionId: area.def.id,
          targets: [],
          point: area.point,
          toward: area.toward,
        };
      }
    }
    // Casters cast when a spell out-damages their best weapon swing (or nothing is in reach).
    const spell = damageSpell(w, u);
    if (spell) {
      const weaponBest = Math.max(
        0,
        ...attacks
          .filter((a) => a.def.cost !== "bonus" && bestTarget(w, u, maxReach(a.attack)) !== null)
          .map(
            (a) =>
              expectedDamage(a.attack.onHit) * 0.6 * (a.def.attackAction ? attacksPerAction(u) : 1),
          ),
      );
      if (spell.expected >= weaponBest) return spell.cmd;
    }
    const multi = multiattackOf(u);
    // Best single attack by expected damage that can hit someone now.
    const ranked = [...attacks]
      .filter((a) => a.def.cost !== "bonus")
      .sort(
        (x, y) =>
          expectedDamage(y.attack.onHit) - expectedDamage(x.attack.onHit) ||
          x.def.id.localeCompare(y.def.id),
      );
    for (const a of ranked) {
      const t = bestTarget(w, u, maxReach(a.attack));
      if (!t) continue;
      const clean = legalAttack(w, u, t, a.def, a.attack);
      if (!clean && rangedOnly) {
        const step = retreatFromMelee(w, u);
        if (step) return step;
      }
      if (!anyLegalAttack(w, u, t, a.def, a.attack)) continue;
      if (multi) return { type: "multiattack", unit: unitId, actionId: multi.id, routine: 0 };
      return { type: "attack", unit: unitId, actionId: a.def.id, target: t.def.id };
    }
    // Nobody in reach: close in on the best target.
    const target = bestTarget(w, u, 1000);
    if (target) {
      const want = rangedOnly
        ? Math.min(...attacks.map((a) => a.attack.range?.normal ?? 30))
        : reachMelee || 5;
      const mv = moveToward(w, u, target, want);
      if (mv) return mv;
      if (ts.movement < 5 && !ts.actionUsed)
        return { type: "standard", unit: unitId, action: "dash" };
      if (!ts.actionUsed) return { type: "standard", unit: unitId, action: "dash" };
    }
  }

  // Action spent (e.g. on Dash) but movement left and nobody in reach: keep closing in.
  if (!actionFree && ts.movement >= 5 && !rangedOnly) {
    const inReach = hostiles(w, u).some((t) => dist(u, t) <= (reachMelee || 5));
    const target = bestTarget(w, u, 1000);
    if (!inReach && target) {
      const mv = moveToward(w, u, target, reachMelee || 5);
      if (mv) return mv;
    }
  }

  // Rogues slip away after attacking.
  if (
    !ts.bonusUsed &&
    ts.actionUsed &&
    u.def.features.includes("rogue-cunning-action") &&
    hostiles(w, u).some((t) => dist(u, t) <= 5)
  ) {
    return { type: "feature", unit: unitId, feature: "cunning-disengage" };
  }
  if (ts.actionUsed && rangedOnly && hostiles(w, u).some((t) => dist(u, t) <= 5)) {
    const step = retreatFromMelee(w, u);
    if (step) return step;
  }
  return end;
}

export interface TurnResult {
  readonly world: World;
  readonly events: EngineEvent[];
  readonly commands: BattleCommand[];
}

/**
 * Play the current creature's whole turn with the tactics AI. A refused
 * command (never expected) ends the turn instead of looping.
 */
export function playTacticalTurn(world: World): TurnResult {
  let w = world;
  const events: EngineEvent[] = [];
  const commands: BattleCommand[] = [];
  const unitId = w.battle?.turnState.unit;
  if (!unitId) return { world: w, events, commands };
  for (let i = 0; i < 24; i++) {
    if (w.battle?.turnState.unit !== unitId) break;
    let cmd = nextTacticalCommand(w, unitId);
    let res = applyBattleCommand(w, cmd);
    if (res.refused) {
      cmd = { type: "end-turn", unit: unitId };
      res = applyBattleCommand(w, cmd);
    }
    commands.push(cmd);
    events.push(...res.events);
    w = res.world;
    if (cmd.type === "end-turn") break;
  }
  if (w.battle?.turnState.unit === unitId) {
    const res = applyBattleCommand(w, { type: "end-turn", unit: unitId });
    commands.push({ type: "end-turn", unit: unitId });
    events.push(...res.events);
    w = res.world;
  }
  return { world: w, events, commands };
}

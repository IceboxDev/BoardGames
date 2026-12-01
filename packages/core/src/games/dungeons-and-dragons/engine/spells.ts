/**
 * Casting a spell: slot bookkeeping, the caster's DC and attack bonus,
 * upcast and cantrip scaling, concentration, then the spell's effects through
 * the same resolution as any attack or save. A spell the importer could not
 * encode is still cast (slot spent, concentration taken) and its full text
 * goes to the DM as a narrative event.
 */
import { spellById } from "../srd";
import type { Spell } from "../srd/schema";
import { applyOutcomes, endConcentration, resolveAttack, resolveSaveEffect } from "./combat";
import { slotsLeft, type Unit } from "./creature";
import { parseDice } from "./dice";
import type { ActionDef, ActionEffect, OutcomeEffect } from "./effects";
import { areaCells, footprint, key, type Point } from "./grid";
import { abilityMod } from "./types";
import { type Ctx, emit, refuse, unitOf } from "./world";

export interface CastRequest {
  readonly casterId: string;
  readonly spellId: string;
  /** Slot level (0 for cantrips and innate at-will/per-day casts). */
  readonly slot: number;
  readonly targets: readonly string[];
  readonly point?: Point;
  readonly toward?: Point;
}

export type CastSource = "slot" | "pact" | "at-will" | "per-day" | "cantrip";

/** How the caster can pay for this spell at this slot level, or why not. */
export function castSource(u: Unit, spell: Spell, slot: number): CastSource | string {
  const sc = u.def.spellcasting;
  if (!sc) return `${u.def.name} can't cast spells`;
  if (sc.atWill.includes(spell.id)) return "at-will";
  if (sc.perDay[spell.id] !== undefined) {
    const used = u.st.perDayUsed[spell.id] ?? 0;
    return used < (sc.perDay[spell.id] ?? 0) ? "per-day" : `${spell.name} is used up for today`;
  }
  if (spell.level === 0)
    return sc.cantrips.includes(spell.id) ? "cantrip" : `${u.def.name} doesn't know ${spell.name}`;
  if (!sc.spells.includes(spell.id)) return `${u.def.name} doesn't have ${spell.name} prepared`;
  if (slot < spell.level) return `${spell.name} needs a level ${spell.level}+ slot`;
  if (sc.pact && sc.pact.level === slot && sc.pact.count - u.st.pactUsed > 0) return "pact";
  if ((sc.slots[slot - 1] ?? 0) - (u.st.slotsUsed[slot - 1] ?? 0) > 0) return "slot";
  return slotsLeft(u, slot) > 0 ? "slot" : `no level ${slot} slots left`;
}

function spend(u: Unit, spell: Spell, slot: number, source: CastSource): void {
  if (source === "pact") u.st.pactUsed += 1;
  else if (source === "slot") u.st.slotsUsed[slot - 1] = (u.st.slotsUsed[slot - 1] ?? 0) + 1;
  else if (source === "per-day") u.st.perDayUsed[spell.id] = (u.st.perDayUsed[spell.id] ?? 0) + 1;
}

/** Add `n` copies of a die expression to the first damage/heal effect. */
function scaleFirst(
  effects: readonly OutcomeEffect[],
  extra: string,
  times: number,
): OutcomeEffect[] {
  if (times <= 0) return [...effects];
  let done = false;
  return effects.map((e) => {
    if (done || (e.kind !== "damage" && e.kind !== "heal" && e.kind !== "temp-hp")) return e;
    done = true;
    const add = parseDice(extra);
    const base = parseDice(e.dice);
    const terms = [...base.terms];
    for (const t of add.terms) {
      const same = terms.findIndex((x) => x.sides === t.sides && !x.keep && x.sign === t.sign);
      if (same >= 0) {
        const cur = terms[same];
        if (cur) terms[same] = { ...cur, count: cur.count + t.count * times };
      } else terms.push({ ...t, count: t.count * times });
    }
    const mod = base.modifier + add.modifier * times;
    const dice = terms
      .map((t, i) => `${i > 0 || t.sign < 0 ? (t.sign < 0 ? "-" : "+") : ""}${t.count}d${t.sides}`)
      .join("");
    return { ...e, dice: `${dice}${mod > 0 ? `+${mod}` : mod < 0 ? mod : ""}` || "0" };
  });
}

function cantripDice(spell: Spell, level: number, base: string): string {
  const s = spell.scaling;
  if (s?.kind === "table") {
    let best = base;
    for (const [k, v] of Object.entries(s.byLevel).sort((a, b) => Number(a[0]) - Number(b[0]))) {
      if (level >= Number(k)) best = v;
    }
    return best;
  }
  return base;
}

/** The spell's effects at this slot level, with the caster's numbers filled in. */
export function spellEffects(u: Unit, spell: Spell, slot: number): ActionEffect[] {
  const sc = u.def.spellcasting;
  const dc = sc?.dc ?? 10;
  const atk = sc?.attackBonus ?? 0;
  const over = Math.max(0, slot - spell.level);
  const scale = (list: readonly OutcomeEffect[]): OutcomeEffect[] => {
    let out = [...list];
    if (spell.level === 0) {
      const lvl = sc?.casterLevel ?? 1;
      out = out.map((e, i) =>
        i === out.findIndex((x) => x.kind === "damage") && e.kind === "damage"
          ? { ...e, dice: cantripDice(spell, lvl, e.dice) }
          : e,
      );
    } else if (spell.scaling?.kind === "slot")
      out = scaleFirst(out, spell.scaling.dicePerSlot, over);
    return out;
  };
  return spell.effects.map((e): ActionEffect => {
    if (e.kind === "attack") return { ...e, bonus: atk, onHit: scale(e.onHit) };
    if (e.kind === "save") return { ...e, dc, onFail: scale(e.onFail) };
    if (e.kind === "damage" || e.kind === "heal" || e.kind === "temp-hp") return scale([e])[0] ?? e;
    return e;
  });
}

/** Every creature standing in an area. */
export function creaturesInArea(ctx: Ctx, spell: Spell, origin: Point, toward: Point): string[] {
  const battle = ctx.w.battle;
  if (!battle || !spell.area) return [];
  const cells = new Set(areaCells(battle.map, spell.area, origin, toward).map(key));
  return Object.values(ctx.w.units)
    .filter(
      (u) =>
        u.st.pos && !u.st.dead && footprint(u.st.pos, u.def.size).some((c) => cells.has(key(c))),
    )
    .map((u) => u.def.id);
}

export function castSpell(ctx: Ctx, req: CastRequest): void {
  const caster = unitOf(ctx, req.casterId);
  const spell = spellById(req.spellId);
  if (!spell) refuse(`unknown spell "${req.spellId}"`);
  const slot = spell.level === 0 ? 0 : Math.max(spell.level, req.slot);
  const source = castSource(caster, spell, slot);
  if (
    source !== "slot" &&
    source !== "pact" &&
    source !== "at-will" &&
    source !== "per-day" &&
    source !== "cantrip"
  ) {
    refuse(source);
  }
  spend(caster, spell, slot, source);
  if (spell.concentration) {
    endConcentration(ctx, caster);
    const rounds = /(\d+) minute/i.exec(spell.duration);
    const hours = /(\d+) hour/i.exec(spell.duration);
    caster.st.concentration = {
      spellId: spell.id,
      roundsLeft: rounds ? Number(rounds[1]) * 10 : hours ? Number(hours[1]) * 600 : null,
    };
  }
  // Area spells: the targets are whoever stands in the area.
  let targets = [...req.targets];
  if (spell.area && req.point) {
    const origin = req.point;
    targets = creaturesInArea(ctx, spell, origin, req.toward ?? origin);
    if (spell.rangeFeet === 0) targets = targets.filter((t) => t !== caster.def.id);
  }
  emit(ctx, { type: "cast", who: caster.def.id, spellId: spell.id, slot, targets });
  const effects = spellEffects(caster, spell, slot);
  const mod = caster.def.spellcasting
    ? abilityMod(caster.def.abilities[caster.def.spellcasting.ability])
    : 0;
  const def: ActionDef = {
    id: spell.id,
    name: spell.name,
    cost: spell.cost === "bonus" ? "bonus" : spell.cost === "reaction" ? "reaction" : "action",
    desc: spell.desc,
    effects,
  };
  const flat = spell.addsMod ? mod : 0;
  if (effects.length === 0) {
    emit(ctx, {
      type: "narrative",
      who: caster.def.id,
      text: `${spell.name} (${slot > 0 ? `level ${slot}` : "cantrip"}): ${spell.desc}${spell.higherLevel ? ` ${spell.higherLevel}` : ""}`,
    });
    return;
  }
  // Magic Missile-style darts: one dart per target listed (repeats allowed).
  if (spell.scaling?.kind === "targets-per-slot") {
    const darts = 3 + Math.max(0, slot - spell.level) * spell.scaling.per;
    const list = targets.length > 0 ? targets : [];
    for (let i = 0; i < darts && list.length > 0; i++) {
      const t = list[i % list.length] as string;
      applyOutcomes(
        ctx,
        caster.def.id,
        t,
        effects.filter(
          (e): e is OutcomeEffect =>
            e.kind !== "attack" &&
            e.kind !== "save" &&
            e.kind !== "multiattack" &&
            e.kind !== "cast",
        ),
        { crit: false, label: spell.name, dc: null, spellId: spell.id },
      );
    }
    return;
  }
  for (const e of effects) {
    if (e.kind === "attack") {
      for (const t of targets) resolveAttack(ctx, caster.def.id, t, def, e);
    } else if (e.kind === "save") {
      resolveSaveEffect(ctx, caster.def.id, targets, e, spell.name, e.dc, true, spell.id);
    } else if (e.kind === "multiattack" || e.kind === "cast") {
      // not used by spells
    } else {
      for (const t of targets.length > 0 ? targets : [caster.def.id]) {
        applyOutcomes(ctx, caster.def.id, t, [e], {
          crit: false,
          label: spell.name,
          dc: null,
          flat,
          spellId: spell.id,
        });
      }
    }
  }
}

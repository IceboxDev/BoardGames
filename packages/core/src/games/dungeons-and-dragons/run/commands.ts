/**
 * Run commands: everything that changes a run, in or out of battle. The DM
 * agent's write tools, the player's buttons and the battle AI all produce
 * these; `applyRunCommand` checks each against the pack and the rules and
 * either applies it (new state + events) or refuses it (reason, state
 * untouched). Nothing else writes a RunState.
 */
import { z } from "zod";
import { abilityCheck, applyOutcomes, heal, resolveSaveEffect } from "../engine/combat";
import {
  applyBattleCommand,
  BattleCommandSchema,
  battleOutcome,
  beginBattle,
  finishBattle,
  joinBattle,
  type Placement,
} from "../engine/commands";
import {
  type CreatureDef,
  creatureFromMonster,
  freshState,
  isDown,
  type Unit,
} from "../engine/creature";
import { parseDice, rollExpr } from "../engine/dice";
import { AbilitySchema, ConditionSchema, DamageTypeSchema } from "../engine/effects";
import type { EngineEvent } from "../engine/events";
import {
  type GridMap,
  key,
  makeMap,
  type Point,
  PointSchema,
  terrainAt,
  walkable,
} from "../engine/grid";
import { abilityMod } from "../engine/types";
import { EngineRefusal, makeCtx, refuse, type World } from "../engine/world";
import { creatureXp, encounterBudget } from "../pack/problems";
import type { AdventurePack, PackEncounter } from "../pack/schema";
import { AttitudeSchema } from "../pack/schema";
import { itemById, monsterById, monsterByName, normalizeName, srdMonsters } from "../srd";
import { SkillIdSchema } from "../srd/schema";
import { heroesOf, LEVEL_XP, levelForXp, memberDef, type RunState, RunStateSchema } from "./state";

const AdhocCreatureSchema = z.object({
  ref: z.string(),
  count: z.number().int().min(1).max(20),
  name: z.string().max(80).optional(),
});

export const RunCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("battle"), cmd: BattleCommandSchema }),
  /** A check the DM called for: rolled by the engine (the player presses Roll for the hero). */
  z.object({
    type: z.literal("check"),
    who: z.string(),
    ability: AbilitySchema,
    skill: SkillIdSchema.nullable(),
    dc: z.number().int().min(1).max(35),
    advantage: z.enum(["advantage", "disadvantage", "normal"]).default("normal"),
    /** What it's for — shown on the roll card. */
    reason: z.string().max(200),
    /** A clue this check can earn (validated against the pack). */
    clue: z.string().nullable().default(null),
  }),
  z.object({
    type: z.literal("group-check"),
    ability: AbilitySchema,
    skill: SkillIdSchema.nullable(),
    dc: z.number().int().min(1).max(35),
    reason: z.string().max(200),
  }),
  z.object({ type: z.literal("move-party"), to: z.string() }),
  z.object({ type: z.literal("find"), what: z.string() }),
  z.object({ type: z.literal("set-flag"), flag: z.string(), value: z.boolean() }),
  z.object({ type: z.literal("reveal-clue"), clue: z.string() }),
  z.object({ type: z.literal("meet-npc"), npc: z.string() }),
  z.object({ type: z.literal("npc-attitude"), npc: z.string(), attitude: AttitudeSchema }),
  z.object({
    type: z.literal("take-treasure"),
    treasure: z.string(),
    carrier: z.string().nullable().default(null),
  }),
  z.object({
    type: z.literal("item"),
    itemId: z.string().nullable(),
    name: z.string().max(120),
    count: z.number().int().min(-99).max(99),
    carrier: z.string().nullable().default(null),
    note: z.string().max(400).default(""),
  }),
  z.object({ type: z.literal("gold"), deltaCp: z.number().int().min(-10_000_000).max(10_000_000) }),
  z.object({
    type: z.literal("start-encounter"),
    encounter: z.string().nullable(),
    /** Ad-hoc fights the DM improvises (validated: SRD/custom stat blocks only). */
    adhoc: z.array(AdhocCreatureSchema).max(6).default([]),
    surprise: z.enum(["none", "party", "enemies"]).default("none"),
  }),
  z.object({ type: z.literal("end-encounter"), outcome: z.enum(["fled", "parley"]) }),
  z.object({ type: z.literal("danger"), placement: PointSchema.optional() }),
  z.object({ type: z.literal("hazard"), encounter: z.string() }),
  z.object({
    type: z.literal("damage"),
    who: z.string(),
    dice: z.string().max(40),
    damageType: DamageTypeSchema,
    reason: z.string().max(200),
  }),
  z.object({
    type: z.literal("condition"),
    who: z.string(),
    condition: ConditionSchema,
    add: z.boolean(),
  }),
  z.object({
    type: z.literal("short-rest"),
    hitDice: z.record(z.string(), z.number().int().min(0).max(20)).default({}),
  }),
  z.object({ type: z.literal("long-rest") }),
  z.object({
    type: z.literal("award-xp"),
    amount: z.number().int().min(0).max(100_000),
    reason: z.string().max(200),
  }),
  z.object({
    type: z.literal("level-up"),
    unit: z.string(),
    hp: z.enum(["average", "roll"]).default("average"),
    spells: z.array(z.string()).max(6).default([]),
    cantrips: z.array(z.string()).max(2).default([]),
  }),
  z.object({ type: z.literal("advance-time"), minutes: z.number().int().min(1).max(10080) }),
  z.object({ type: z.literal("advance-quest"), quest: z.string(), stage: z.string() }),
  z.object({ type: z.literal("end-adventure"), ending: z.string() }),
]);
export type RunCommand = z.infer<typeof RunCommandSchema>;

export interface RunResult {
  readonly state: RunState;
  readonly events: EngineEvent[];
  readonly refused: string | null;
}

export function applyRunCommand(pack: AdventurePack, state: RunState, cmd: RunCommand): RunResult {
  if (state.status !== "active")
    return {
      state,
      events: [{ type: "refused", who: null, reason: "the adventure is over" }],
      refused: "the adventure is over",
    };
  try {
    const s = structuredClone(state);
    const events = run(pack, s, cmd);
    s.seq += 1;
    afterEveryCommand(pack, s, events);
    // Never hand back a state the run's own schema rejects: it would be stored and then fail to
    // load for good (a treasure's 600-character text once went into a 400-character note).
    const valid = RunStateSchema.safeParse(s);
    if (!valid.success) {
      const issue = valid.error.issues[0];
      refuse(
        `that would break the record of the adventure (${issue?.path.join(".")}: ${issue?.message})`,
      );
    }
    return { state: s, events, refused: null };
  } catch (err) {
    if (err instanceof EngineRefusal)
      return {
        state,
        events: [{ type: "refused", who: null, reason: err.message }],
        refused: err.message,
      };
    throw err;
  }
}

/* ---------------------------------------------------------------- helpers */

/** What a refused step is waiting for, in the pack's own words, so the DM doesn't retry blind. */
function needs(pack: AdventurePack, flags: readonly string[]): string {
  const what = flags.map((f) => {
    const d = pack.flags.find((x) => x.id === f)?.description;
    return d ? `"${f}" (${d})` : `"${f}"`;
  });
  return `it waits for ${what.join(" and ")}; set it only when that has really happened`;
}

function locationOf(pack: AdventurePack, id: string) {
  const l = pack.locations.find((x) => x.id === id);
  if (!l) refuse(`unknown location "${id}"`);
  return l;
}

function withCtx(s: RunState, f: (w: World) => EngineEvent[]): EngineEvent[] {
  return f(s.world);
}

function partyUnits(s: RunState): Unit[] {
  return s.party.map((id) => s.world.units[id]).filter((u): u is Unit => u !== undefined);
}

function addItem(
  s: RunState,
  itemId: string | null,
  name: string,
  count: number,
  carrier: string | null,
  note = "",
): void {
  const existing = s.inventory.find(
    (i) => i.itemId === itemId && i.name === name && i.carrier === carrier,
  );
  if (existing) existing.count = Math.max(0, existing.count + count);
  else if (count > 0)
    s.inventory.push({
      itemId,
      name: name.slice(0, 120),
      count,
      carrier,
      note: note.slice(0, 400),
    });
  s.inventory = s.inventory.filter((i) => i.count > 0);
}

function advanceClock(s: RunState, minutes: number): void {
  let m = s.time.minute + minutes;
  while (m >= 1440) {
    m -= 1440;
    s.time.day += 1;
  }
  s.time.minute = m;
}

function earnClue(pack: AdventurePack, s: RunState, clueId: string, events: EngineEvent[]): void {
  const c = pack.clues.find((x) => x.id === clueId);
  if (!c || s.clues.includes(clueId)) return;
  s.clues.push(clueId);
  s.flags[c.flag] = true;
  events.push({ type: "narrative", who: null, text: `Clue earned: ${c.text}` });
}

/* ------------------------------------------------------- the dispatcher */

function run(pack: AdventurePack, s: RunState, cmd: RunCommand): EngineEvent[] {
  switch (cmd.type) {
    case "battle": {
      if (!s.world.battle) refuse("there is no battle");
      const r = applyBattleCommand(s.world, cmd.cmd);
      if (r.refused) refuse(r.refused);
      s.world = r.world;
      return r.events;
    }
    case "check": {
      const u = s.world.units[cmd.who];
      if (!u) refuse(`no creature "${cmd.who}"`);
      if (isDown(u)) refuse(`${u.def.name} can't act`);
      const events = withCtx(s, (w) => {
        const ctx = makeCtx(w);
        const r = abilityCheck(ctx, cmd.who, cmd.ability, cmd.skill, cmd.dc, cmd.advantage);
        if (r.success && cmd.clue) {
          const c = pack.clues.find((x) => x.id === cmd.clue);
          if (!c) refuse(`unknown clue "${cmd.clue}"`);
          const fits = c.earnedBy.some(
            (e) =>
              e.kind === "check" &&
              (e.at === s.location || s.npcsMet.includes(e.at)) &&
              e.check.dc <= cmd.dc + 2 &&
              (e.check.skill === cmd.skill || e.check.ability === cmd.ability),
          );
          if (!fits) refuse(`that check doesn't earn "${cmd.clue}" here`);
          earnClue(pack, s, c.id, ctx.events);
        }
        return ctx.events;
      });
      return events;
    }
    case "group-check": {
      return withCtx(s, (w) => {
        const ctx = makeCtx(w);
        let passed = 0;
        const up = partyUnits(s).filter((u) => !isDown(u));
        for (const u of up)
          if (abilityCheck(ctx, u.def.id, cmd.ability, cmd.skill, cmd.dc).success) passed += 1;
        ctx.events.push({
          type: "narrative",
          who: null,
          text: `Group check (${cmd.reason}): ${passed}/${up.length} succeeded — ${passed * 2 >= up.length ? "the group succeeds" : "the group fails"}.`,
        });
        return ctx.events;
      });
    }
    case "move-party": {
      if (s.world.battle) refuse("finish the battle first");
      const here = locationOf(pack, s.location);
      const exit = here.exits.find((x) => x.to === cmd.to);
      if (!exit) refuse(`no way from ${here.name} to "${cmd.to}"`);
      if (exit.hidden && !s.found.includes(`exit:${here.id}:${exit.to}`))
        refuse("that way hasn't been found");
      const missing = exit.requires.filter((f) => !s.flags[f]);
      if (missing.length > 0) refuse(`the way is barred (${missing.join(", ")})`);
      const to = locationOf(pack, cmd.to);
      s.location = to.id;
      s.chapter = to.chapter;
      if (!s.visited.includes(to.id)) s.visited.push(to.id);
      advanceClock(s, exit.minutes);
      return [{ type: "narrative", who: null, text: `The party travels to ${to.name}.` }];
    }
    case "find": {
      const here = locationOf(pack, s.location);
      const exit = here.exits.find((x) => `exit:${here.id}:${x.to}` === cmd.what);
      const treasure = pack.treasure.find(
        (t) => `treasure:${t.id}` === cmd.what && t.location === here.id,
      );
      if (!exit && !treasure) refuse(`nothing called "${cmd.what}" to find here`);
      if (!s.found.includes(cmd.what)) s.found.push(cmd.what);
      return [
        { type: "narrative", who: null, text: `Found: ${exit ? exit.label : treasure?.name}.` },
      ];
    }
    case "set-flag": {
      if (!pack.flags.some((f) => f.id === cmd.flag)) refuse(`unknown flag "${cmd.flag}"`);
      // A clue's flag is set only by earning the clue.
      if (
        cmd.value &&
        pack.clues.some((c) => c.flag === cmd.flag) &&
        !pack.clues.some((c) => c.flag === cmd.flag && s.clues.includes(c.id))
      ) {
        refuse(`"${cmd.flag}" is set by earning its clue, not directly`);
      }
      s.flags[cmd.flag] = cmd.value;
      return [];
    }
    case "reveal-clue": {
      const c = pack.clues.find((x) => x.id === cmd.clue);
      if (!c) refuse(`unknown clue "${cmd.clue}"`);
      const ok = c.earnedBy.some((e) => {
        if (e.kind === "free") return e.at === s.location;
        if (e.kind === "flag") return s.flags[e.flag] === true;
        if (e.kind === "npc")
          return (
            s.npcsMet.includes(e.npc) &&
            rank(s.attitudes[e.npc] ?? "indifferent") >= rank(e.attitude)
          );
        return false;
      });
      if (!ok) refuse(`the party hasn't earned "${cmd.clue}" yet`);
      const events: EngineEvent[] = [];
      earnClue(pack, s, c.id, events);
      return events;
    }
    case "meet-npc": {
      const n = pack.npcs.find((x) => x.id === cmd.npc);
      if (!n) refuse(`unknown npc "${cmd.npc}"`);
      if (!s.npcsMet.includes(n.id)) s.npcsMet.push(n.id);
      return [];
    }
    case "npc-attitude": {
      if (!pack.npcs.some((n) => n.id === cmd.npc)) refuse(`unknown npc "${cmd.npc}"`);
      const from = s.attitudes[cmd.npc] ?? "indifferent";
      if (Math.abs(rank(cmd.attitude) - rank(from)) > 2)
        refuse("attitudes move at most two steps at once");
      s.attitudes[cmd.npc] = cmd.attitude;
      return [];
    }
    case "take-treasure": {
      const t = pack.treasure.find((x) => x.id === cmd.treasure);
      if (!t) refuse(`unknown treasure "${cmd.treasure}"`);
      if (t.location !== s.location) refuse(`${t.name} isn't here`);
      if (s.treasureTaken.includes(t.id)) refuse(`${t.name} is already taken`);
      if (t.hidden && !s.found.includes(`treasure:${t.id}`)) refuse(`${t.name} hasn't been found`);
      const missing = t.requires.filter((f) => !s.flags[f]);
      if (missing.length > 0) refuse(`can't take ${t.name} yet — ${needs(pack, missing)}`);
      s.treasureTaken.push(t.id);
      const isCoins =
        t.itemId === null && /coin|gold|silver|copper|purse|bowl of/i.test(`${t.name} ${t.text}`);
      if (isCoins) s.cp += t.valueCp;
      else addItem(s, t.itemId, t.name, t.count, cmd.carrier, t.text);
      return [
        {
          type: "item",
          who: cmd.carrier ?? s.hero,
          itemId: t.itemId ?? t.id,
          count: t.count,
          gained: true,
        },
      ];
    }
    case "item": {
      if (cmd.itemId && !itemById(cmd.itemId)) refuse(`unknown item "${cmd.itemId}"`);
      if (cmd.count < 0) {
        const have = s.inventory
          .filter((i) => i.name === cmd.name || (cmd.itemId && i.itemId === cmd.itemId))
          .reduce((n, i) => n + i.count, 0);
        if (have < -cmd.count) refuse(`the party doesn't have ${-cmd.count} × ${cmd.name}`);
        let left = -cmd.count;
        for (const i of s.inventory) {
          if (left === 0) break;
          if (i.name !== cmd.name && !(cmd.itemId && i.itemId === cmd.itemId)) continue;
          const take = Math.min(left, i.count);
          i.count -= take;
          left -= take;
        }
        s.inventory = s.inventory.filter((i) => i.count > 0);
      } else addItem(s, cmd.itemId, cmd.name, cmd.count, cmd.carrier, cmd.note);
      return [
        {
          type: "item",
          who: cmd.carrier ?? s.hero,
          itemId: cmd.itemId ?? cmd.name,
          count: Math.abs(cmd.count),
          gained: cmd.count > 0,
        },
      ];
    }
    case "gold": {
      if (s.cp + cmd.deltaCp < 0) refuse("the party can't afford that");
      s.cp += cmd.deltaCp;
      return [{ type: "gold", amountCp: cmd.deltaCp }];
    }
    case "start-encounter":
      return startEncounter(pack, s, cmd.encounter, cmd.adhoc, cmd.surprise);
    case "end-encounter": {
      if (!s.world.battle) refuse("there is no battle");
      const enc = s.activeEncounter
        ? pack.encounters.find((e) => e.id === s.activeEncounter)
        : null;
      if (cmd.outcome === "fled" && enc && !enc.fleeable) refuse("there is no escaping this fight");
      return closeBattle(pack, s, cmd.outcome);
    }
    case "danger":
      return rollDanger(pack, s, cmd.placement);
    case "hazard":
      return hazard(pack, s, cmd.encounter);
    case "damage": {
      if (s.world.battle) refuse("in battle, damage comes from attacks");
      const u = s.world.units[cmd.who];
      if (!u) refuse(`no creature "${cmd.who}"`);
      parseDiceOrRefuse(cmd.dice);
      return withCtx(s, (w) => {
        const ctx = makeCtx(w);
        applyOutcomes(
          ctx,
          null,
          cmd.who,
          [{ kind: "damage", dice: cmd.dice, type: cmd.damageType }],
          { crit: false, label: cmd.reason, dc: null },
        );
        return ctx.events;
      });
    }
    case "condition": {
      const u = s.world.units[cmd.who];
      if (!u) refuse(`no creature "${cmd.who}"`);
      return withCtx(s, (w) => {
        const ctx = makeCtx(w);
        if (cmd.add)
          applyOutcomes(ctx, null, cmd.who, [{ kind: "condition", condition: cmd.condition }], {
            crit: false,
            label: "Condition",
            dc: null,
          });
        else {
          const before = u.st.conditions.length;
          const target = w.units[cmd.who];
          if (target)
            target.st.conditions = target.st.conditions.filter(
              (c) => c.condition !== cmd.condition,
            );
          if (target && target.st.conditions.length !== before)
            ctx.events.push({
              type: "condition",
              target: cmd.who,
              condition: cmd.condition,
              added: false,
              source: null,
            });
        }
        return ctx.events;
      });
    }
    case "short-rest":
      return shortRest(s, cmd.hitDice);
    case "long-rest":
      return longRest(s);
    case "award-xp": {
      const each = Math.floor(cmd.amount / Math.max(1, s.party.length));
      grantXp(s, each);
      return [{ type: "xp", amount: cmd.amount, each }];
    }
    case "level-up":
      return levelUp(s, cmd.unit, cmd.hp, cmd.spells, cmd.cantrips);
    case "advance-time":
      advanceClock(s, cmd.minutes);
      return [];
    case "advance-quest": {
      const q = pack.quests.find((x) => x.id === cmd.quest);
      if (!q) refuse(`unknown quest "${cmd.quest}"`);
      const st = q.stages.find((x) => x.id === cmd.stage);
      if (!st) refuse(`quest ${q.id} has no stage "${cmd.stage}"`);
      if (!s.flags[st.doneWhen]) refuse(`"${st.text}" isn't done yet`);
      return [];
    }
    case "end-adventure": {
      const e = pack.endings.find((x) => x.id === cmd.ending);
      if (!e) refuse(`unknown ending "${cmd.ending}"`);
      const missing = e.when.filter((f) => !s.flags[f]);
      if (missing.length > 0) refuse(`this ending needs ${missing.join(", ")}`);
      if (s.world.battle) refuse("finish the battle first");
      s.status = e.outcome === "defeat" ? "lost" : "won";
      s.ending = e.id;
      return [{ type: "narrative", who: null, text: `Ending: ${e.title}` }];
    }
  }
}

function rank(a: string): number {
  return ["hostile", "unfriendly", "indifferent", "friendly", "helpful"].indexOf(a);
}

function parseDiceOrRefuse(d: string): void {
  try {
    parseDice(d);
  } catch {
    refuse(`bad dice "${d}"`);
  }
}

/* --------------------------------------------------------------- battles */

/** An improvised clearing for a fight where the pack has no map. */
export function improvisedMap(seedish: number): GridMap {
  const rows: string[] = [];
  for (let y = 0; y < 12; y++) {
    let r = "";
    for (let x = 0; x < 16; x++) {
      const h = ((x * 73856093) ^ (y * 19349663) ^ seedish) >>> 0;
      r += h % 23 === 0 && x > 1 && x < 14 ? "T" : h % 17 === 0 ? "~" : ".";
    }
    rows.push(r);
  }
  return makeMap(rows);
}

function freeSquares(
  map: GridMap,
  wanted: readonly Point[],
  n: number,
  taken: Set<string>,
): Point[] {
  const out: Point[] = [];
  const tryPush = (p: Point) => {
    if (out.length >= n) return;
    if (!walkable(terrainAt(map, p)) || taken.has(key(p))) return;
    taken.add(key(p));
    out.push(p);
  };
  for (const p of wanted) tryPush(p);
  // Spiral out from the first wanted square for the rest.
  const origin = wanted[0] ?? { x: Math.floor(map.width / 2), y: Math.floor(map.height / 2) };
  for (let r = 1; out.length < n && r < Math.max(map.width, map.height); r++) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r)
          tryPush({ x: origin.x + dx, y: origin.y + dy });
      }
  }
  return out;
}

/**
 * A creature's stat block: the pack's own, an SRD id, or an SRD name ("Brown Bear", "wolves").
 * Refused with the nearest ids, so a DM that guessed an id can pick a real one next time.
 */
function statBlock(pack: AdventurePack, ref: string) {
  const found =
    pack.customMonsters.find((x) => x.id === ref) ?? monsterById(ref) ?? monsterByName(ref);
  if (found) return found;
  const words = normalizeName(ref.replace(/-/g, " "))
    .split(" ")
    .filter((w) => w.length > 2);
  const ids = [...pack.customMonsters.map((m) => m.id), ...srdMonsters().map((m) => m.id)];
  const near = ids
    .map((id) => ({ id, hits: words.filter((w) => id.includes(w)).length }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.id.length - b.id.length)
    .slice(0, 6)
    .map((x) => x.id);
  return refuse(
    `no stat block "${ref}"${near.length > 0 ? ` — did you mean: ${near.join(", ")}?` : " — use an SRD monster id (wolf, bandit, guard, …) or one of the module's own"}`,
  );
}

function monsterUnit(
  pack: AdventurePack,
  s: RunState,
  ref: string,
  id: string,
  name: string,
  side: "enemy" | "ally" | "bystander" = "enemy",
): Unit {
  const m = statBlock(pack, ref);
  const def = creatureFromMonster(m, id, name);
  if (side === "enemy" && s.options.difficulty === "deadly")
    def.maxHp = Math.round(def.maxHp * 1.5);
  const unitSide = side === "ally" ? "party" : side === "bystander" ? "neutral" : "enemy";
  return { def, st: freshState(def), side: unitSide, control: "ai" };
}

function spawnCreatures(
  pack: AdventurePack,
  s: RunState,
  prefix: string,
  creatures: readonly {
    ref: string;
    count: number;
    name?: string;
    placement?: readonly Point[];
    side?: "enemy" | "ally" | "bystander";
  }[],
): string[] {
  const ids: string[] = [];
  for (const c of creatures) {
    const m = statBlock(pack, c.ref);
    for (let i = 1; i <= c.count; i++) {
      let id = `${prefix}-${c.ref}-${i}`;
      let k = i;
      while (s.world.units[id]) id = `${prefix}-${c.ref}-${++k}`;
      const base = c.name ?? m.name;
      const name = c.count > 1 ? `${base} ${i}` : base;
      s.world.units[id] = monsterUnit(pack, s, c.ref, id, name, c.side);
      ids.push(id);
    }
  }
  return ids;
}

/**
 * Trim a fight's enemies to what this party can take: at most the "moderate" XP budget of its
 * level and size (story difficulty: "low"). One creature at a time comes off the group worth the
 * most, never below one per group, so a lone boss always stays. Deadly difficulty is untouched.
 */
function balanceToParty(
  pack: AdventurePack,
  s: RunState,
  groups: { ref: string; count: number; side?: "enemy" | "ally" | "bystander" }[],
): void {
  if (s.options.difficulty === "deadly") return;
  const alive = partyUnits(s).filter((u) => !u.st.dead);
  if (alive.length === 0) return;
  const level = Math.round(alive.reduce((n, u) => n + (u.def.level ?? 1), 0) / alive.length);
  const budget = encounterBudget(level, alive.length);
  // The AI plays the companions (and sometimes a hero), so a party fights below a table of
  // people: standard aims at the rulebook's "moderate", story at "low" (2026-12-14 playtests: at
  // "high", two ankhegs wiped three level-3 heroes).
  const cap = s.options.difficulty === "story" ? budget.low : budget.moderate;
  const enemies = groups.filter((g) => (g.side ?? "enemy") === "enemy");
  const xpOf = (g: { ref: string }) => creatureXp(pack, g.ref) ?? 0;
  const total = () => enemies.reduce((n, g) => n + xpOf(g) * g.count, 0);
  for (let guard = 0; guard < 200 && total() > cap; guard++) {
    const trimmable = enemies.filter((g) => g.count > 1);
    if (trimmable.length === 0) return;
    const worst = trimmable.reduce((a, b) => (xpOf(b) * b.count > xpOf(a) * a.count ? b : a));
    worst.count -= 1;
  }
}

function startEncounter(
  pack: AdventurePack,
  s: RunState,
  encounterId: string | null,
  adhoc: readonly { ref: string; count: number; name?: string }[],
  surprise: "none" | "party" | "enemies",
): EngineEvent[] {
  if (s.world.battle) refuse("a battle is already running");
  const here = locationOf(pack, s.location);
  let enc: PackEncounter | null = null;
  if (encounterId) {
    enc = pack.encounters.find((e) => e.id === encounterId) ?? null;
    if (!enc) refuse(`unknown encounter "${encounterId}"`);
    if (enc.location !== s.location) refuse(`${enc.name} doesn't happen here`);
    if (s.encounters[enc.id]) refuse(`${enc.name} is already over`);
    if (enc.kind !== "combat") refuse(`${enc.name} is a ${enc.kind} encounter, not a fight`);
    const missing = enc.requires.filter((f) => !s.flags[f]);
    if (missing.length > 0) refuse(`${enc.name} can't happen yet — ${needs(pack, missing)}`);
  } else if (adhoc.length === 0) refuse("a fight needs an encounter or creatures");
  if (!encounterId && adhoc.reduce((n, c) => n + c.count, 0) > 8)
    refuse("an improvised fight has at most 8 creatures");
  const map = here.map ?? improvisedMap(s.seq + s.time.day);
  const prefix = enc ? enc.id : `fight${s.seq}`;
  let creatures: readonly {
    ref: string;
    count: number;
    name?: string;
    placement?: readonly Point[];
    side?: "enemy" | "ally" | "bystander";
  }[] = enc ? enc.creatures : adhoc;
  const prelude: EngineEvent[] = [];
  // A random-encounter table: no fixed creatures — roll who turns up.
  if (enc && creatures.length === 0 && enc.dangerTable) {
    const table = enc.dangerTable;
    const r = rollExpr(parseDice(table.die), makeCtx(s.world).rng);
    prelude.push({
      type: "roll",
      who: "dm",
      purpose: "other",
      label: `${enc.name} (${table.die})`,
      roll: { expr: r.expr, dice: r.dice, modifier: r.modifier, total: r.total },
    });
    const entry = table.entries.find((x) => r.total >= x.min && r.total <= x.max);
    if (!entry || entry.creatures.length === 0) {
      s.encounters[enc.id] = "avoided";
      prelude.push({
        type: "narrative",
        who: null,
        text: entry ? entry.text : "Nothing comes of it this time.",
      });
      return prelude;
    }
    prelude.push({ type: "narrative", who: null, text: entry.text });
    creatures = entry.creatures;
  }
  // Modules are written for four heroes: groups scale to the party's size (a lone creature stays).
  const partySize = s.party.filter((id) => !s.world.units[id]?.st.dead).length;
  const scaled = creatures.map((c) =>
    c.count >= 2 && (c.side ?? "enemy") === "enemy"
      ? { ...c, count: Math.max(1, Math.round((c.count * partySize) / 4)) }
      : { ...c },
  );
  const sideOf = (c: { side?: string }) => c.side ?? "enemy";
  if (s.balance) balanceToParty(pack, s, scaled);
  // Helpers and onlookers stand for the crowd: a few on the grid, the rest is the DM's to tell.
  const limits: Record<string, number> = { ally: 4, bystander: 6 };
  const used: Record<string, number> = { ally: 0, bystander: 0 };
  const fielded = scaled
    .map((c) => {
      const side = sideOf(c);
      const limit = limits[side];
      if (limit === undefined) return c;
      const n = Math.min(c.count, limit - (used[side] ?? 0));
      used[side] = (used[side] ?? 0) + Math.max(0, n);
      return { ...c, count: n };
    })
    .filter((c) => c.count > 0);
  const enemyIds = spawnCreatures(
    pack,
    s,
    prefix,
    scaled.filter((c) => sideOf(c) === "enemy"),
  );
  const allyIds = spawnCreatures(
    pack,
    s,
    prefix,
    scaled.filter((c) => sideOf(c) === "ally"),
  );
  const bystanderIds = spawnCreatures(
    pack,
    s,
    prefix,
    fielded.filter((c) => sideOf(c) === "bystander"),
  );
  const taken = new Set<string>();
  const partyAlive = s.party.filter((id) => !s.world.units[id]?.st.dead);
  const partyWanted = here.map ? here.spawn.party : [{ x: 1, y: map.height - 2 }];
  // Allies stand with the party, bystanders where the module puts them (else mid-field).
  const allyWanted: Point[] = [];
  const bystanderWanted: Point[] = [];
  const enemyWanted: Point[] = [];
  if (enc)
    for (const c of enc.creatures)
      for (const p of c.placement ?? [])
        (sideOf(c) === "ally"
          ? allyWanted
          : sideOf(c) === "bystander"
            ? bystanderWanted
            : enemyWanted
        ).push(p);
  const partyPos = freeSquares(map, partyWanted, partyAlive.length, taken);
  const allyPos = freeSquares(map, [...allyWanted, ...partyWanted], allyIds.length, taken);
  const bystanderPos = freeSquares(
    map,
    [...bystanderWanted, { x: Math.floor(map.width / 2), y: Math.floor(map.height / 2) }],
    bystanderIds.length,
    taken,
  );
  enemyWanted.push(...(here.map ? here.spawn.enemies : [{ x: map.width - 2, y: 1 }]));
  const enemyPos = freeSquares(map, enemyWanted, enemyIds.length, taken);
  const placements: Placement[] = [
    ...partyAlive.map((id, i) => ({ id, pos: partyPos[i] ?? { x: 0, y: 0 } })),
    ...enemyIds.map((id, i) => ({ id, pos: enemyPos[i] ?? { x: map.width - 1, y: 0 } })),
    ...allyIds.map((id, i) => ({ id, pos: allyPos[i] ?? { x: 0, y: map.height - 1 } })),
    ...bystanderIds.map((id, i) => ({ id, pos: bystanderPos[i] ?? { x: 0, y: 0 } })),
  ];
  const surprised =
    surprise === "party"
      ? partyAlive
      : surprise === "enemies"
        ? enemyIds
        : enc?.surprise === "party"
          ? partyAlive
          : enc?.surprise === "enemies"
            ? enemyIds
            : [];
  const r = beginBattle(s.world, {
    id: `battle-${s.seq}`,
    encounterId: enc?.id ?? null,
    map,
    placements,
    surprised,
    partySpawn: partyPos,
  });
  s.world = r.world;
  s.activeEncounter = enc?.id ?? null;
  return [...prelude, ...r.events];
}

function rollDanger(pack: AdventurePack, s: RunState, placement?: Point): EngineEvent[] {
  if (!s.world.battle || !s.activeEncounter)
    refuse("danger tables roll during their encounter's battle");
  const enc = pack.encounters.find((e) => e.id === s.activeEncounter);
  const table = enc?.dangerTable;
  if (!enc || !table) refuse("this encounter has no danger table");
  const events: EngineEvent[] = [];
  const ctx = makeCtx(s.world);
  const r = rollExpr(parseDice(table.die), ctx.rng);
  events.push({
    type: "roll",
    who: "dm",
    purpose: "other",
    label: `Further danger (${table.die})`,
    roll: { expr: r.expr, dice: r.dice, modifier: r.modifier, total: r.total },
  });
  const entry = table.entries.find((e) => r.total >= e.min && r.total <= e.max);
  if (!entry) return events;
  events.push({ type: "narrative", who: null, text: `Further danger: ${entry.text}` });
  const ids = spawnCreatures(pack, s, `${enc.id}-d${s.seq}`, entry.creatures);
  const map = s.world.battle.map;
  const taken = new Set<string>();
  for (const u of Object.values(s.world.units)) if (u.st.pos) taken.add(key(u.st.pos));
  const pos = freeSquares(
    map,
    placement ? [placement] : locationOf(pack, s.location).spawn.enemies,
    ids.length,
    taken,
  );
  ids.forEach((id, i) => {
    const res = joinBattle(s.world, id, pos[i] ?? { x: 0, y: 0 });
    s.world = res.world;
    events.push(...res.events);
  });
  return events;
}

function hazard(pack: AdventurePack, s: RunState, encounterId: string): EngineEvent[] {
  const enc = pack.encounters.find((e) => e.id === encounterId);
  if (!enc || (enc.kind !== "hazard" && enc.kind !== "trap") || !enc.hazard)
    refuse(`"${encounterId}" is not a hazard`);
  if (enc.location !== s.location) refuse(`${enc.name} isn't here`);
  if (s.encounters[enc.id]) refuse(`${enc.name} is already resolved`);
  const h = enc.hazard;
  const ctx = makeCtx(s.world);
  const victims = s.party.filter((id) => !s.world.units[id]?.st.dead);
  ctx.events.push({ type: "narrative", who: null, text: `${enc.name}: ${h.effect}` });
  const onFail = [
    ...(h.damage ? [{ kind: "damage" as const, dice: h.damage.dice, type: h.damage.type }] : []),
    ...(h.condition ? [{ kind: "condition" as const, condition: h.condition }] : []),
  ];
  if (h.avoid && onFail.length > 0) {
    resolveSaveEffect(
      ctx,
      "hazard",
      victims,
      {
        kind: "save",
        ability: h.avoid.ability,
        dc: h.avoid.dc,
        area: null,
        onFail,
        onSuccess: h.damage ? "half" : "none",
      },
      enc.name,
    );
  } else if (onFail.length > 0) {
    for (const v of victims)
      applyOutcomes(ctx, null, v, onFail, { crit: false, label: enc.name, dc: null });
  }
  s.encounters[enc.id] = "won";
  if (enc.winFlag) s.flags[enc.winFlag] = true;
  return ctx.events;
}

function closeBattle(
  pack: AdventurePack,
  s: RunState,
  outcome: "victory" | "defeat" | "fled" | "parley",
): EngineEvent[] {
  const events: EngineEvent[] = [];
  const enemies = Object.values(s.world.units).filter(
    (u) => u.side === "enemy" && u.st.pos !== null,
  );
  const xp =
    outcome === "victory" ? enemies.filter((u) => isDown(u)).reduce((n, u) => n + u.def.xp, 0) : 0;
  const encId = s.activeEncounter;
  const r = finishBattle(s.world, outcome);
  s.world = r.world;
  events.push(...r.events);
  if (encId) {
    s.encounters[encId] = outcome === "victory" ? "won" : outcome === "defeat" ? "lost" : outcome;
    const enc = pack.encounters.find((e) => e.id === encId);
    if (enc?.winFlag && (outcome === "victory" || outcome === "parley"))
      s.flags[enc.winFlag] = true;
  }
  s.activeEncounter = null;
  // Remove the fallen foes from the world (they stay in the log), and the allies and bystanders
  // the fight brought: they were only on the field for it.
  for (const u of enemies) if (isDown(u) || outcome !== "parley") delete s.world.units[u.def.id];
  for (const u of Object.values(s.world.units))
    if (u.side !== "enemy" && !s.party.includes(u.def.id)) delete s.world.units[u.def.id];
  if (xp > 0) {
    const each = Math.floor(xp / Math.max(1, s.party.length));
    grantXp(s, each);
    events.push({ type: "xp", amount: xp, each });
  }
  // Story difficulty: nobody dies — the fallen wake at 1 HP.
  if (s.options.difficulty === "story") {
    for (const u of partyUnits(s)) {
      if (u.st.hp <= 0) {
        u.st.dead = false;
        u.st.hp = 1;
        u.st.deathSaves = { successes: 0, failures: 0 };
        u.st.conditions = u.st.conditions.filter((c) => c.condition !== "unconscious");
        events.push({ type: "revived", who: u.def.id });
      }
    }
  } else {
    // Dying party members left at 0 HP after the fight are stabilized by their friends, and a
    // stable creature comes to with 1 HP (after 1d4 hours in the rules — the DM tells the time).
    // Without this a lost fight left the survivors unconscious for ever and the run stuck.
    for (const u of partyUnits(s)) {
      if (u.st.hp > 0 || u.st.dead) continue;
      u.st.stable = false;
      u.st.hp = 1;
      u.st.deathSaves = { successes: 0, failures: 0 };
      u.st.conditions = u.st.conditions.filter((c) => c.condition !== "unconscious");
      events.push({ type: "revived", who: u.def.id });
    }
  }
  return events;
}

/* ----------------------------------------------------------------- rests */

function shortRest(s: RunState, spend: Record<string, number>): EngineEvent[] {
  if (s.world.battle) refuse("no resting in battle");
  const ctx = makeCtx(s.world);
  for (const u of partyUnits(s)) {
    if (u.st.dead) continue;
    const want = spend[u.def.id] ?? 0;
    for (let i = 0; i < want; i++) {
      const die = Object.entries(u.def.hitDice).find(
        ([d, n]) => n - (u.st.hitDiceUsed[d] ?? 0) > 0,
      )?.[0];
      if (!die) break;
      u.st.hitDiceUsed[die] = (u.st.hitDiceUsed[die] ?? 0) + 1;
      const r = rollExpr(parseDice(`1${die}`), ctx.rng);
      const amount = Math.max(1, r.total + abilityMod(u.def.abilities.con));
      ctx.events.push({
        type: "roll",
        who: u.def.id,
        purpose: "hit-dice",
        label: `Hit Die (${die})`,
        roll: { expr: r.expr, dice: r.dice, modifier: r.modifier, total: r.total },
      });
      heal(ctx, u.def.id, amount);
    }
    for (const [id, res] of Object.entries(u.def.resources))
      if (res.recharge === "short") u.st.resourcesUsed[id] = 0;
    u.st.pactUsed = 0;
    if (u.st.hp <= 0 && u.st.stable) heal(ctx, u.def.id, 1);
  }
  advanceClock(s, 60);
  s.lastRest.short = s.seq;
  ctx.events.push({ type: "rest", kind: "short" });
  return ctx.events;
}

function longRest(s: RunState): EngineEvent[] {
  if (s.world.battle) refuse("no resting in battle");
  if (s.lastRest.long >= 0 && s.seq - s.lastRest.long < 3)
    refuse("the party only just finished a long rest");
  const ctx = makeCtx(s.world);
  for (const u of partyUnits(s)) {
    if (u.st.dead) continue;
    u.st.hp = u.def.maxHp;
    u.st.tempHp = 0;
    u.st.deathSaves = { successes: 0, failures: 0 };
    u.st.stable = false;
    u.st.conditions = u.st.conditions.filter(
      (c) => c.condition !== "unconscious" && c.condition !== "prone",
    );
    u.st.effects = [];
    u.st.concentration = null;
    u.st.slotsUsed = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    u.st.pactUsed = 0;
    u.st.resourcesUsed = {};
    u.st.spent = {};
    u.st.perDayUsed = {};
    u.st.exhaustion = Math.max(0, u.st.exhaustion - 1);
    // Regain all spent Hit Dice (2024).
    u.st.hitDiceUsed = {};
    ctx.events.push({ type: "heal", target: u.def.id, amount: 0, hpAfter: u.st.hp });
  }
  advanceClock(s, 8 * 60);
  s.lastRest.long = s.seq;
  ctx.events.push({ type: "rest", kind: "long" });
  return ctx.events;
}

/* ------------------------------------------------------------ advancement */

function grantXp(s: RunState, each: number): void {
  for (const id of s.party) {
    const u = s.world.units[id];
    if (!u || u.st.dead) continue;
    s.xp[id] = (s.xp[id] ?? 0) + each;
    const lvl = u.def.level ?? 1;
    if (levelForXp(s.xp[id] ?? 0) > lvl && !s.levelUps.includes(id) && lvl < 20)
      s.levelUps.push(id);
  }
}

function levelUp(
  s: RunState,
  unitId: string,
  hp: "average" | "roll",
  spells: readonly string[],
  cantrips: readonly string[],
): EngineEvent[] {
  if (s.world.battle) refuse("level up after the battle");
  if (!s.levelUps.includes(unitId)) refuse("no level-up is waiting");
  const u = s.world.units[unitId];
  const m = s.builds[unitId];
  if (!u || !m) refuse(`no party member "${unitId}"`);
  const next = Math.min(20, (u.def.level ?? 1) + 1);
  if ((s.xp[unitId] ?? 0) < (LEVEL_XP[next - 1] ?? Infinity)) refuse("not enough XP");
  const ctx = makeCtx(s.world);
  let def: CreatureDef;
  if (m.kind === "builder") {
    m.input.spells = [...new Set([...m.input.spells, ...spells])];
    m.input.cantrips = [...new Set([...m.input.cantrips, ...cantrips])];
    def = memberDef(m, next);
  } else {
    // A printed sheet levels by its hit die: average (or rolled) + CON, everything else as printed.
    def = { ...u.def, level: next, proficiency: 2 + Math.floor((next - 1) / 4) };
    const die = Number(Object.keys(u.def.hitDice)[0]?.slice(1) ?? 8);
    let gain = Math.floor(die / 2) + 1;
    if (hp === "roll") {
      const r = rollExpr(parseDice(`1d${die}`), ctx.rng);
      ctx.events.push({
        type: "roll",
        who: unitId,
        purpose: "other",
        label: "Level-up HP",
        roll: { expr: r.expr, dice: r.dice, modifier: 0, total: r.total },
      });
      gain = r.total;
    }
    def.maxHp = u.def.maxHp + Math.max(1, gain + abilityMod(u.def.abilities.con));
    def.hitDice = Object.fromEntries(
      Object.entries(u.def.hitDice).map(([d, n], i) => [d, i === 0 ? n + 1 : n]),
    );
  }
  const gained = def.maxHp - u.def.maxHp;
  u.def = def;
  u.st.hp = Math.min(def.maxHp, u.st.hp + Math.max(0, gained));
  s.levelUps = s.levelUps.filter((x) => x !== unitId);
  if (levelForXp(s.xp[unitId] ?? 0) > next) s.levelUps.push(unitId);
  ctx.events.push({ type: "level-up", who: unitId, level: next });
  return ctx.events;
}

/* ------------------------------------------------------- after commands */

/**
 * Housekeeping after every command: close a battle that has a winner, mark a
 * total party wipe, complete quest stages whose flags now hold.
 */
function afterEveryCommand(pack: AdventurePack, s: RunState, events: EngineEvent[]): void {
  if (s.world.battle) {
    const outcome = battleOutcome(s.world);
    if (outcome) events.push(...closeBattle(pack, s, outcome));
  }
  const party = partyUnits(s);
  const wiped =
    party.length > 0 &&
    party.every((u) => u.st.dead || (u.st.hp <= 0 && !s.world.battle && !u.st.stable));
  // Every person-played hero dead: nobody is left to play, whoever else still stands.
  const heroes = heroesOf(s).map((id) => s.world.units[id]);
  const heroesDead = heroes.length > 0 && heroes.every((u) => !u || u.st.dead);
  if ((wiped || heroesDead) && s.options.difficulty !== "story") {
    s.status = "lost";
    events.push({ type: "narrative", who: null, text: "The party has fallen." });
  }
  for (const q of pack.quests) {
    const st = s.quests[q.id];
    if (!st) continue;
    if (!st.given && q.startsWhen && s.flags[q.startsWhen]) st.given = true;
    if (!st.given) continue;
    for (const stage of q.stages)
      if (s.flags[stage.doneWhen] && !st.stagesDone.includes(stage.id))
        st.stagesDone.push(stage.id);
    if (!st.done && q.stages.every((x) => st.stagesDone.includes(x.id))) {
      st.done = true;
      s.cp += q.rewards.cp;
      const each = Math.floor(q.rewards.xp / Math.max(1, s.party.length));
      if (each > 0) grantXp(s, each);
      for (const it of q.rewards.items)
        addItem(s, itemById(it) ? it : null, itemById(it)?.name ?? it, 1, null);
      events.push({ type: "narrative", who: null, text: `Quest complete: ${q.title}` });
      if (q.rewards.xp > 0) events.push({ type: "xp", amount: q.rewards.xp, each });
    }
  }
}

/** Replay a run from its start and command log (the event-sourcing invariant). */
export function replayRun(
  pack: AdventurePack,
  initial: RunState,
  commands: readonly RunCommand[],
): RunState {
  let s = initial;
  for (const c of commands) {
    const r = applyRunCommand(pack, s, c);
    s = r.state;
  }
  return s;
}

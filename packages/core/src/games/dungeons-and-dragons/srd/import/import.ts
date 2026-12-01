/**
 * SRD 5.2 importer: `pnpm --filter @boardgames/core dnd-srd [--refresh]`.
 *
 * Downloads the 5e-bits 2024 dataset at a PINNED commit into
 * `scratch/dnd-srd/<commit>/` (cached), maps it into the engine's shapes
 * (`srd/schema.ts`), merges the hand-written encodings in `srd/overrides/`,
 * validates the whole bundle with zod and writes `srd/data/*.gen.ts`.
 *
 * Re-running with the same commit and overrides is byte-identical.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ActionDef, ActionEffect, Area } from "../../engine/effects";
import {
  type AbilityKey,
  conditionOf,
  damageTypeOf,
  type Size,
  skillIdOf,
} from "../../engine/types";
import { MONSTER_OVERRIDES } from "../overrides/monsters";
import { SPELL_OVERRIDES } from "../overrides/spells";
import {
  cleanDice,
  parseActionDesc,
  parseArea,
  parseDamages,
  parseMultiattack,
  parseRangeFeet,
  parseSlotScaling,
  parseSpellAttack,
  parseSpellHeal,
  parseSpellSave,
} from "../parse";
import {
  type Background,
  type ClassFeature,
  type ConditionRules,
  type DndClass,
  type Feat,
  type Item,
  type Monster,
  type Species,
  type Spell,
  type SrdBundle,
  SrdBundleSchema,
  type Trait,
} from "../schema";
import { traitHooks } from "./hooks";

export const SRD_REPO = "5e-bits/5e-database";
export const SRD_COMMIT = "a6212beb4b278917c2cff41c2b04c4ef4f3e0d6f";

const FILES = [
  "Backgrounds",
  "Classes",
  "Conditions",
  "Equipment",
  "Feats",
  "Features",
  "Levels",
  "Magic-Items",
  "Monsters",
  "Species",
  "Spells",
  "Subclasses",
  "Subspecies",
  "Traits",
] as const;
type FileName = (typeof FILES)[number];

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../../../../../..");
const cacheDir = join(repoRoot, "scratch", "dnd-srd", SRD_COMMIT);
const outDir = resolve(here, "../data");

/* ------------------------------------------------------- untyped access */

type Json = unknown;
function obj(v: Json): Record<string, Json> {
  return v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, Json>)
    : {};
}
function arr(v: Json): Json[] {
  return Array.isArray(v) ? v : [];
}
function str(v: Json, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}
function num(v: Json, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function idx(v: Json): string {
  return str(obj(v).index);
}

async function load(name: FileName, refresh: boolean): Promise<Json[]> {
  const file = join(cacheDir, `${name}.json`);
  if (refresh || !existsSync(file)) {
    mkdirSync(cacheDir, { recursive: true });
    const url = `https://raw.githubusercontent.com/${SRD_REPO}/${SRD_COMMIT}/src/2024/en/5e-SRD-${name}.json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed ${res.status}: ${url}`);
    writeFileSync(file, await res.text());
  }
  return arr(JSON.parse(readFileSync(file, "utf8")));
}

/* -------------------------------------------------------------- helpers */

export function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function feet(text: Json): number {
  const m = /(\d+)/.exec(str(text));
  return m ? Number(m[1]) : 0;
}

function sizeOf(text: string): Size {
  const first = text.toLowerCase().split(/\s/)[0] ?? "medium";
  return (
    ["tiny", "small", "medium", "large", "huge", "gargantuan"].includes(first) ? first : "medium"
  ) as Size;
}

const ABILITY_SHORT: Record<string, AbilityKey> = {
  str: "str",
  dex: "dex",
  con: "con",
  int: "int",
  wis: "wis",
  cha: "cha",
};

function abilityOf(v: Json): AbilityKey | null {
  return ABILITY_SHORT[idx(v)] ?? ABILITY_SHORT[str(v).toLowerCase().slice(0, 3)] ?? null;
}

function costCp(v: Json): number {
  const o = obj(v);
  const q = num(o.quantity);
  const unit = str(o.unit);
  const mult = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 }[unit] ?? 0;
  return Math.round(q * mult);
}

/* ------------------------------------------------------------- monsters */

function damageList(values: Json[]): { types: Monster["resist"]; note: string[] } {
  const types = new Set<Monster["resist"][number]>();
  const note: string[] = [];
  for (const raw of values) {
    const text = str(raw) || str(obj(raw).name);
    const t = damageTypeOf(text);
    if (t) types.add(t);
    else note.push(text);
  }
  return { types: [...types].sort(), note };
}

function monsterAction(
  raw: Json,
  cost: ActionDef["cost"],
  names: ReadonlyMap<string, string>,
): ActionDef {
  const o = obj(raw);
  const name = str(o.name);
  const desc = str(o.desc);
  const id = slug(name);
  let effects: ActionEffect[];
  if (str(o.multiattack_type) !== "" || /^multiattack$/i.test(name)) {
    const parsed = parseMultiattack(desc, (n) => names.get(n.toLowerCase()) ?? null);
    const structured = arr(o.actions).map((a) => {
      const ao = obj(a);
      return { actionId: slug(str(ao.action_name)), count: Math.max(1, num(ao.count, 1)) };
    });
    effects = parsed
      ? [parsed]
      : structured.length > 0
        ? [{ kind: "multiattack", routines: [structured] }]
        : [{ kind: "narrative", text: desc }];
  } else if (o.spellcasting !== undefined) {
    effects = [{ kind: "narrative", text: desc }];
  } else {
    effects = parseActionDesc(desc);
    // Structured fallbacks the prose parser missed.
    const first = effects[0];
    if (first?.kind === "narrative" && o.attack_bonus !== undefined) {
      const damages = arr(o.damage)
        .map((d) => {
          const dd = obj(d);
          const dice = cleanDice(str(dd.damage_dice));
          const type = damageTypeOf(idx(dd.damage_type));
          return dice && type ? { kind: "damage" as const, dice, type } : null;
        })
        .filter((d) => d !== null);
      effects = [
        {
          kind: "attack",
          attackType: /ranged/i.test(desc) ? "ranged" : "melee",
          bonus: num(o.attack_bonus),
          reach: 5,
          onHit: damages,
          note: desc,
        },
      ];
    }
  }
  const usage = obj(o.usage);
  const usageType = str(usage.type);
  const def: ActionDef = {
    id,
    name,
    cost,
    desc,
    effects,
    ...(usageType === "recharge on roll"
      ? { usage: { recharge: Math.max(2, Math.min(6, num(usage.min_value, 6))) } }
      : usageType === "per day"
        ? { usage: { perDay: Math.max(1, num(usage.times, 1)) } }
        : {}),
  };
  return def;
}

function legendaryCost(name: string, desc: string): number {
  const m = /costs? (\d|two|three) actions/i.exec(`${name} ${desc}`);
  if (!m) return 1;
  const v = m[1] ?? "1";
  return v === "two" ? 2 : v === "three" ? 3 : Number(v);
}

function mapMonster(raw: Json): Monster {
  const o = obj(raw);
  const id = str(o.index);
  // Every action name the monster has (singular forms too) → id, for multiattack prose.
  const names = new Map<string, string>();
  for (const a of [...arr(o.actions), ...arr(o.legendary_actions)]) {
    const n = str(obj(a).name);
    const key = n.toLowerCase().replace(/\s*\(.*\)$/, "");
    names.set(key, slug(n));
    names.set(key.replace(/s$/, ""), slug(n));
    names.set(`${key}s`, slug(n));
  }
  const saves: Monster["saves"] = {};
  const skills: Monster["skills"] = {};
  for (const p of arr(o.proficiencies)) {
    const po = obj(p);
    const pid = idx(po.proficiency);
    const value = num(po.value);
    if (pid.startsWith("saving-throw-")) {
      const a = ABILITY_SHORT[pid.slice("saving-throw-".length)];
      if (a) saves[a] = value;
    } else if (pid.startsWith("skill-")) {
      const s = skillIdOf(pid);
      if (s) skills[s] = value;
    }
  }
  const speedRaw = obj(o.speed);
  const speed: Monster["speed"] = { walk: feet(speedRaw.walk) };
  for (const k of ["fly", "swim", "climb", "burrow"] as const) {
    if (speedRaw[k] !== undefined) speed[k] = feet(speedRaw[k]);
  }
  if (speedRaw.hover === true) speed.hover = true;
  const sensesRaw = obj(o.senses);
  const senses: Monster["senses"] = { passivePerception: num(sensesRaw.passive_perception, 10) };
  for (const k of ["darkvision", "blindsight", "tremorsense", "truesight"] as const) {
    if (sensesRaw[k] !== undefined) senses[k] = feet(sensesRaw[k]);
  }
  const resist = damageList(arr(o.damage_resistances));
  const vulnerable = damageList(arr(o.damage_vulnerabilities));
  const immune = damageList(arr(o.damage_immunities));
  const damageNote = [...resist.note, ...vulnerable.note, ...immune.note].join("; ");
  const conditionImmune = arr(o.condition_immunities)
    .map((c) => conditionOf(idx(c) || str(c)))
    .filter((c) => c !== null);

  const traits: Trait[] = arr(o.special_abilities).map((t) => {
    const to = obj(t);
    const name = str(to.name);
    return { id: slug(name), name, desc: str(to.desc), hooks: traitHooks(name, str(to.desc)) };
  });
  const actions = arr(o.actions).map((a) => monsterAction(a, "action", names));
  const legendaryActions = arr(o.legendary_actions).map((a) => {
    const def = monsterAction(a, "legendary", names);
    return { ...def, usage: { ...def.usage, legendaryCost: legendaryCost(def.name, def.desc) } };
  });
  let spellcasting: Monster["spellcasting"];
  for (const a of arr(o.actions)) {
    const sc = obj(obj(a).spellcasting);
    if (Object.keys(sc).length === 0) continue;
    spellcasting = {
      ability: abilityOf(sc.ability) ?? "int",
      dc: num(sc.dc, 10),
      attackBonus: num(sc.modifier),
      spells: arr(sc.spells).map((s) => {
        const so = obj(s);
        const u = obj(so.usage);
        return {
          spellId: str(so.index),
          level: num(so.level),
          usage:
            str(u.type) === "per day"
              ? { kind: "per-day" as const, times: Math.max(1, num(u.times, 1)) }
              : { kind: "at-will" as const },
        };
      }),
    };
  }
  const legendaryTrait = traits.find((t) => /^legendary actions?/i.test(t.name));
  const legendaryPerRound =
    legendaryActions.length === 0 ? 0 : Number(/(\d)/.exec(legendaryTrait?.desc ?? "")?.[1] ?? 3);

  const ac = arr(o.armor_class)[0];
  const acO = obj(ac);
  const acNote = arr(acO.armor)
    .map((x) => str(obj(x).name))
    .filter((s) => s.length > 0)
    .join(", ");
  const base: Monster = {
    id,
    name: str(o.name),
    size: sizeOf(str(o.size)),
    type: str(o.type),
    alignment: str(o.alignment),
    ac: num(acO.value, 10),
    ...(acNote ? { acNote } : {}),
    hp: num(o.hit_points, 1),
    hitDice: cleanDice(str(o.hit_points_roll) || str(o.hit_dice)) ?? "1d8",
    speed,
    abilities: {
      str: num(o.strength, 10),
      dex: num(o.dexterity, 10),
      con: num(o.constitution, 10),
      int: num(o.intelligence, 10),
      wis: num(o.wisdom, 10),
      cha: num(o.charisma, 10),
    },
    saves,
    skills,
    resist: resist.types,
    vulnerable: vulnerable.types,
    immune: immune.types,
    ...(damageNote ? { damageNote } : {}),
    conditionImmune,
    senses,
    languages: str(o.languages),
    cr: num(o.challenge_rating),
    xp: num(o.xp),
    proficiency: num(o.proficiency_bonus, 2),
    traits,
    actions,
    bonusActions: [],
    reactions: [],
    legendaryActions,
    legendaryPerRound,
    ...(spellcasting ? { spellcasting } : {}),
  };
  const ov = MONSTER_OVERRIDES[id];
  return ov ? ov(base) : base;
}

/* --------------------------------------------------------------- spells */

function spellCost(castingTime: string): Spell["cost"] {
  const t = castingTime.toLowerCase();
  if (t.startsWith("bonus")) return "bonus";
  if (t.startsWith("reaction")) return "reaction";
  if (t.startsWith("action") || t === "1 action") return "action";
  return "long";
}

function mapSpell(raw: Json): Spell {
  const o = obj(raw);
  const id = str(o.index);
  const desc = str(o.description);
  const higher = str(o.higher_level);
  const level = num(o.level);
  const aoe = obj(o.area_of_effect);
  const area: Area | null =
    Object.keys(aoe).length > 0
      ? { shape: str(aoe.type) as Area["shape"], size: num(aoe.size, 5) }
      : parseArea(desc);
  const effects: ActionEffect[] = [];
  let addsMod = false;
  const attack = parseSpellAttack(desc);
  const save = attack ? null : parseSpellSave(desc, area);
  const heal = parseSpellHeal(desc);
  if (attack) effects.push(attack);
  else if (save) effects.push(save);
  if (heal) {
    effects.push({ kind: "heal", dice: heal.dice });
    addsMod = heal.addsMod;
  }
  if (effects.length === 0 && /takes? \d+d\d+ \w+ damage/i.test(desc)) {
    // Auto-hit damage (Magic Missile-like) with no attack or save.
    const dmg = parseDamages(desc);
    if (dmg.length > 0) effects.push(...dmg);
  }
  const dmg = obj(o.damage);
  let scaling: Spell["scaling"];
  const byChar = obj(dmg.damage_at_character_level);
  if (level === 0 && Object.keys(byChar).length > 0) {
    const byLevel: Record<string, string> = {};
    for (const [k, v] of Object.entries(byChar)) {
      const d = cleanDice(str(v));
      if (d) byLevel[k] = d;
    }
    scaling = { kind: "table", byLevel };
  } else if (higher) {
    const per = parseSlotScaling(higher);
    if (per) scaling = { kind: "slot", dicePerSlot: per };
  }
  const material = str(o.material);
  const base: Spell = {
    id,
    name: str(o.name),
    level,
    school: idx(o.school),
    classes: arr(o.classes).map(idx).sort(),
    castingTime: str(o.casting_time),
    cost: spellCost(str(o.casting_time)),
    ritual: o.ritual === true,
    rangeFeet: parseRangeFeet(str(o.range)),
    rangeText: str(o.range),
    components: arr(o.components)
      .map((c) => str(c))
      .filter((c): c is "V" | "S" | "M" => c === "V" || c === "S" || c === "M"),
    ...(material ? { material } : {}),
    duration: str(o.duration),
    concentration: o.concentration === true,
    ...(area ? { area } : {}),
    desc,
    ...(higher ? { higherLevel: higher } : {}),
    effects,
    ...(scaling ? { scaling } : {}),
    addsMod,
    narrative: effects.length === 0,
  };
  const ov = SPELL_OVERRIDES[id];
  if (!ov) return base;
  const merged = { ...base, ...ov };
  return { ...merged, narrative: merged.effects.length === 0 };
}

/* ---------------------------------------------------------------- items */

function mapEquipment(raw: Json): Item {
  const o = obj(raw);
  const cats = arr(o.equipment_categories).map(idx);
  const id = str(o.index);
  const descRaw = o.description ?? o.desc;
  const desc = Array.isArray(descRaw) ? descRaw.map((d) => str(d)).join("\n") : str(descRaw);
  const base = {
    id,
    name: str(o.name),
    categories: cats,
    costCp: costCp(o.cost),
    weight: num(o.weight),
    desc,
  };
  const dmg = obj(o.damage);
  if (cats.includes("weapons")) {
    const ranged = cats.includes("ranged-weapons");
    const range = obj(o.range);
    const thrown = obj(o.throw_range);
    const props = arr(o.properties).map(idx);
    const two = obj(o.two_handed_damage);
    return {
      ...base,
      kind: "weapon",
      weapon: {
        category: cats.includes("martial-weapons") ? "martial" : "simple",
        kind: ranged ? "ranged" : "melee",
        damage: cleanDice(str(dmg.damage_dice)),
        damageType: damageTypeOf(idx(dmg.damage_type)),
        ...(Object.keys(two).length > 0
          ? { versatile: cleanDice(str(two.damage_dice)) ?? undefined }
          : {}),
        range: ranged
          ? { normal: num(range.normal, 5), ...(range.long ? { long: num(range.long) } : {}) }
          : Object.keys(thrown).length > 0
            ? { normal: num(range.normal, 5), long: num(thrown.long, num(thrown.normal)) }
            : { normal: props.includes("reach") ? 10 : 5 },
        properties: props,
        ...(idx(o.mastery) ? { mastery: idx(o.mastery) } : {}),
      },
    };
  }
  const ac = obj(o.armor_class);
  if (cats.includes("armor") || Object.keys(ac).length > 0) {
    const category = cats.includes("shields")
      ? "shield"
      : cats.includes("heavy-armor")
        ? "heavy"
        : cats.includes("medium-armor")
          ? "medium"
          : "light";
    return {
      ...base,
      kind: "armor",
      armor: {
        category,
        base: num(ac.base, category === "shield" ? 2 : 10),
        dexBonus: ac.dex_bonus === true,
        maxDex:
          ac.max_bonus !== undefined && ac.dex_bonus === true ? num(ac.max_bonus) || null : null,
        strMin: o.str_minimum ? num(o.str_minimum) || null : null,
        stealthDisadvantage: o.stealth_disadvantage === true,
      },
    };
  }
  const kind: Item["kind"] = cats.includes("ammunition")
    ? "ammunition"
    : cats.includes("tools")
      ? "tool"
      : cats.some((c) => c.includes("mount") || c.includes("vehicle"))
        ? "mount"
        : cats.includes("equipment-packs")
          ? "pack"
          : "gear";
  return { ...base, kind };
}

function magicBonus(name: string, desc: string): Item["bonus"] {
  const m = /\+(\d)/.exec(name);
  const plus = m ? Number(m[1]) : 0;
  if (/armor|shield/i.test(name) && plus) return { ac: plus };
  if (/weapon|ammunition/i.test(name) && plus) return { attack: plus, damage: plus };
  if (/^ring of protection|cloak of protection/i.test(name)) return { ac: 1, saves: 1 };
  void desc;
  return undefined;
}

function mapMagicItem(raw: Json): Item {
  const o = obj(raw);
  const name = str(o.name);
  const desc = str(o.desc);
  const bonus = magicBonus(name, desc);
  return {
    id: str(o.index),
    name,
    kind: "magic",
    categories: [idx(o.equipment_category)].filter((c) => c.length > 0),
    costCp: 0,
    weight: 0,
    desc,
    rarity: str(obj(o.rarity).name),
    attunement: o.attunement === true,
    ...(bonus ? { bonus } : {}),
  };
}

/* -------------------------------------------------------------- classes */

const ENGINE_FEATURES = new Set<string>([
  // Implemented in engine/classes.ts — kept in sync by classes.test.ts.
  "barbarian-rage",
  "barbarian-unarmored-defense",
  "barbarian-reckless-attack",
  "barbarian-extra-attack",
  "fighter-second-wind",
  "fighter-action-surge",
  "fighter-extra-attack",
  "fighter-fighting-style",
  "rogue-sneak-attack",
  "rogue-cunning-action",
  "rogue-uncanny-dodge",
  "rogue-expertise",
  "monk-martial-arts",
  "monk-unarmored-defense",
  "monk-monks-focus",
  "monk-extra-attack",
  "paladin-lay-on-hands",
  "paladin-paladins-smite",
  "paladin-extra-attack",
  "ranger-extra-attack",
  "cleric-channel-divinity",
  "bard-bardic-inspiration",
  "sorcerer-font-of-magic",
  "warlock-pact-magic",
  "wizard-arcane-recovery",
  "druid-wild-shape",
]);

function mapClasses(
  classes: Json[],
  levels: Json[],
  features: Json[],
  subclasses: Json[],
): { classes: DndClass[]; features: ClassFeature[] } {
  const outFeatures: ClassFeature[] = [];
  for (const f of features) {
    const fo = obj(f);
    const id = str(fo.index);
    const lvlName = str(obj(fo.level).name);
    const lvl = Number(/(\d+)$/.exec(lvlName)?.[1] ?? num(fo.level, 1));
    const sub = idx(fo.subclass);
    outFeatures.push({
      id,
      name: str(fo.name),
      level: Math.max(1, Math.min(20, lvl || 1)),
      ...(sub ? { subclass: sub } : {}),
      desc:
        str(fo.description) ||
        arr(fo.desc)
          .map((d) => str(d))
          .join("\n"),
      engine: ENGINE_FEATURES.has(id),
    });
  }
  const outClasses = classes.map((c): DndClass => {
    const co = obj(c);
    const id = str(co.index);
    const profs = arr(co.proficiencies).map(idx);
    const choice = obj(arr(co.proficiency_choices)[0]);
    const skillFrom = arr(obj(choice.from).options)
      .map((op) => skillIdOf(idx(obj(op).item)))
      .filter((s) => s !== null);
    const lvls = levels
      .map(obj)
      .filter((l) => idx(l.class) === id && l.subclass === undefined)
      .sort((a, b) => num(a.level) - num(b.level))
      .map((l) => {
        const sc = obj(l.spellcasting);
        const slots = Array.from({ length: 9 }, (_, i) => num(sc[`spell_slots_level_${i + 1}`]));
        const extra: Record<string, number | string> = {};
        for (const [k, v] of Object.entries(obj(l.class_specific))) {
          if (typeof v === "number" || typeof v === "string") extra[k] = v;
          else {
            const vo = obj(v);
            if (vo.dice_count !== undefined)
              extra[k] = `${num(vo.dice_count)}d${num(vo.dice_value)}`;
          }
        }
        return {
          level: num(l.level),
          proficiency: num(l.prof_bonus, 2),
          features: arr(l.features).map(idx),
          slots,
          ...(sc.cantrips_known !== undefined ? { cantrips: num(sc.cantrips_known) } : {}),
          ...(sc.prepared_spells !== undefined ? { prepared: num(sc.prepared_spells) } : {}),
          extra,
        };
      });
    // Subclass features join the class's level rows as subclass-tagged features.
    const subs = subclasses
      .map(obj)
      .filter((s) => idx(s.class) === id)
      .map((s) => ({
        id: str(s.index),
        name: str(s.name),
        desc: str(s.summary) || str(s.description),
      }));
    const sc = obj(co.spellcasting);
    const spellAbility = abilityOf(obj(sc).spellcasting_ability ?? sc.ability);
    return {
      id,
      name: str(co.name),
      hitDie: num(co.hit_die, 8),
      primary: arr(obj(co.primary_ability).ability_scores)
        .map(abilityOf)
        .filter((a) => a !== null),
      saves: arr(co.saving_throws)
        .map(abilityOf)
        .filter((a) => a !== null),
      armor: profs.filter((p) => p.endsWith("-armor") || p === "shields"),
      weapons: profs.filter(
        (p) =>
          p.endsWith("-weapons") ||
          (!p.includes("armor") &&
            !p.startsWith("saving") &&
            !p.startsWith("skill") &&
            !p.startsWith("tool") &&
            p !== "shields"),
      ),
      tools: profs.filter((p) => p.startsWith("tool")),
      skillChoices: { choose: num(choice.choose, 2), from: skillFrom },
      ...(spellAbility ? { spellcastingAbility: spellAbility } : {}),
      subclasses: subs,
      levels: lvls,
      startingEquipment: arr(co.starting_equipment_options).map((e) => str(obj(e).desc)),
    };
  });
  return { classes: outClasses, features: outFeatures };
}

const SPELL_ABILITY: Record<string, AbilityKey> = {
  bard: "cha",
  cleric: "wis",
  druid: "wis",
  paladin: "cha",
  ranger: "wis",
  sorcerer: "cha",
  warlock: "cha",
  wizard: "int",
};

/* ------------------------------------------------------ species et al. */

function mapSpecies(species: Json[], subspecies: Json[], traits: Json[]): Species[] {
  const traitDesc = new Map(traits.map((t) => [str(obj(t).index), obj(t)]));
  return species.map((s) => {
    const so = obj(s);
    const sizeText = str(so.size);
    const sizes = sizeText
      .toLowerCase()
      .split(/\s+or\s+/)
      .map((w) => sizeOf(w));
    const id = str(so.index);
    const tr = arr(so.traits).map((t) => {
      const full = traitDesc.get(idx(t)) ?? obj(t);
      const name = str(full.name);
      return {
        id: idx(t),
        name,
        desc: str(full.description),
        hooks: traitHooks(name, str(full.description)),
      };
    });
    const subs = subspecies
      .map(obj)
      .filter((x) => idx(x.species) === id)
      .map((x) => ({
        id: str(x.index),
        name: str(x.name),
        desc: str(x.description) || str(x.desc),
      }));
    return {
      id,
      name: str(so.name),
      size: [...new Set(sizes)],
      speed: num(so.speed, 30),
      traits: tr,
      subspecies: subs,
    };
  });
}

function mapBackgrounds(bgs: Json[]): Background[] {
  return bgs.map((b) => {
    const bo = obj(b);
    const profs = arr(bo.proficiencies).map(idx);
    return {
      id: str(bo.index),
      name: str(bo.name),
      abilities: arr(bo.ability_scores)
        .map(abilityOf)
        .filter((a) => a !== null),
      feat: idx(bo.feat),
      skills: profs.map((p) => skillIdOf(p)).filter((s) => s !== null),
      tools: profs.filter((p) => p.startsWith("tool-")),
      equipment: arr(bo.equipment_options).map((e) => str(obj(e).desc)),
    };
  });
}

function mapFeats(feats: Json[]): Feat[] {
  return feats.map((f) => {
    const fo = obj(f);
    const prereq = arr(fo.prerequisites)
      .map((p) => str(obj(p).type) || JSON.stringify(p))
      .join(", ");
    return {
      id: str(fo.index),
      name: str(fo.name),
      category: str(fo.type, "general"),
      ...(prereq ? { prerequisite: prereq } : {}),
      desc: str(fo.description),
    };
  });
}

function mapConditions(conds: Json[]): ConditionRules[] {
  return conds
    .map((c) => {
      const co = obj(c);
      const id = conditionOf(str(co.index));
      return id ? { id, name: str(co.name), desc: str(co.description) } : null;
    })
    .filter((c) => c !== null);
}

/* ----------------------------------------------------------------- main */

export async function buildBundle(refresh = false): Promise<SrdBundle> {
  const data = {} as Record<FileName, Json[]>;
  for (const f of FILES) data[f] = await load(f, refresh);
  const { classes, features } = mapClasses(
    data.Classes,
    data.Levels,
    data.Features,
    data.Subclasses,
  );
  for (const c of classes) {
    if (!c.spellcastingAbility && SPELL_ABILITY[c.id]) c.spellcastingAbility = SPELL_ABILITY[c.id];
  }
  const bundle: SrdBundle = {
    source: { repo: SRD_REPO, commit: SRD_COMMIT },
    monsters: data.Monsters.map(mapMonster).sort((a, b) => a.id.localeCompare(b.id)),
    spells: data.Spells.map(mapSpell).sort((a, b) => a.id.localeCompare(b.id)),
    items: [...data.Equipment.map(mapEquipment), ...data["Magic-Items"].map(mapMagicItem)].sort(
      (a, b) => a.id.localeCompare(b.id),
    ),
    classes: classes.sort((a, b) => a.id.localeCompare(b.id)),
    features: features.sort((a, b) => a.id.localeCompare(b.id)),
    species: mapSpecies(data.Species, data.Subspecies, data.Traits),
    backgrounds: mapBackgrounds(data.Backgrounds),
    feats: mapFeats(data.Feats),
    conditions: mapConditions(data.Conditions),
  };
  return SrdBundleSchema.parse(bundle);
}

const PARTS = [
  "monsters",
  "spells",
  "items",
  "classes",
  "features",
  "species",
  "backgrounds",
  "feats",
  "conditions",
] as const;

function writeModules(bundle: SrdBundle): void {
  mkdirSync(outDir, { recursive: true });
  for (const part of PARTS) {
    const json = JSON.stringify(bundle[part]);
    const body = [
      "// GENERATED by `pnpm --filter @boardgames/core dnd-srd` — DO NOT EDIT.",
      `// SRD 5.2 (CC-BY-4.0) via ${SRD_REPO}@${SRD_COMMIT.slice(0, 12)}; see ../schema.ts.`,
      `export const DATA = ${JSON.stringify(json)};`,
      "",
    ].join("\n");
    writeFileSync(join(outDir, `${part}.gen.ts`), body);
  }
  writeFileSync(
    join(outDir, "source.gen.ts"),
    `// GENERATED — DO NOT EDIT.\nexport const SOURCE = ${JSON.stringify(bundle.source)} as const;\n`,
  );
  // The repo's formatter has the last word, so a re-run is byte-identical and lint-clean.
  execFileSync("npx", ["biome", "format", "--write", outDir], { cwd: repoRoot, stdio: "ignore" });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const refresh = process.argv.includes("--refresh");
  const bundle = await buildBundle(refresh);
  writeModules(bundle);
  const narrativeSpells = bundle.spells.filter((s) => s.narrative).length;
  const unparsed = bundle.monsters.flatMap((m) =>
    m.actions.filter(
      (a) => a.effects.every((e) => e.kind === "narrative") && !/spellcasting/i.test(a.name),
    ),
  );
  console.log(
    `[dnd-srd] ${bundle.monsters.length} monsters (${unparsed.length} narrative-only actions), ` +
      `${bundle.spells.length} spells (${narrativeSpells} narrative), ${bundle.items.length} items, ` +
      `${bundle.classes.length} classes, ${bundle.features.length} features, ${bundle.species.length} species, ` +
      `${bundle.backgrounds.length} backgrounds, ${bundle.feats.length} feats → ${outDir}`,
  );
}

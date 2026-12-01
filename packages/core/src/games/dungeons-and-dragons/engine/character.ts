/**
 * Player characters as engine creatures, from two sources:
 *
 *  - `buildCharacter` — the hero builder: SRD species, class, background,
 *    ability scores, equipment and spells → a complete CreatureDef.
 *  - `compileSheet` — one of the group's existing (PDF-extracted) sheets.
 *    THE SHEET IS KING: printed HP, AC, speed, skill totals and attack lines
 *    win over anything derived; SRD data only fills what the sheet leaves
 *    out. Whatever can't be mapped is returned in `unmapped` (shown to the
 *    player before they start) and kept as narrative for the DM.
 */
import type { CharacterSheet } from "../../../protocol/http/dnd";
import {
  classById,
  featureById,
  itemById,
  itemByName,
  normalizeName,
  speciesById,
  spellByName,
  srdBackgrounds,
  srdClasses,
  srdFeatures,
} from "../srd";
import { cleanDice } from "../srd/parse";
import type { DndClass, Item, Trait } from "../srd/schema";
import { classResources } from "./classes";
import type { CreatureDef } from "./creature";
import type { ActionDef, AttackEffect } from "./effects";
import {
  ABILITY_KEYS,
  type AbilityKey,
  type AbilityScores,
  abilityMod,
  damageTypeOf,
  proficiencyForLevel,
  SKILL_ABILITY,
  SKILL_IDS,
  type SkillId,
  skillIdOf,
} from "./types";

/* -------------------------------------------------------------- weapons */

export interface WeaponOptions {
  readonly abilities: AbilityScores;
  readonly proficiency: number;
  readonly proficient: boolean;
  /** Fighting style: "archery" (+2 ranged), "dueling" (+2 dmg one-handed melee), "great-weapon", "two-weapon". */
  readonly style?: string | null;
  /** Monk: martial-arts die and DEX for monk weapons / unarmed. */
  readonly martialArtsDie?: string | null;
}

/** An SRD weapon as an Attack-action swing. */
export function weaponAction(item: Item, o: WeaponOptions): ActionDef | null {
  const w = item.weapon;
  if (!w || !w.damage || !w.damageType) return null;
  const props = new Set(w.properties);
  const str = abilityMod(o.abilities.str);
  const dex = abilityMod(o.abilities.dex);
  const ranged = w.kind === "ranged";
  const mod = ranged
    ? dex
    : props.has("finesse")
      ? Math.max(str, dex)
      : o.martialArtsDie
        ? Math.max(str, dex)
        : str;
  const magic = item.bonus?.attack ?? 0;
  const archery = o.style === "archery" && ranged ? 2 : 0;
  const dueling = o.style === "dueling" && !ranged && !props.has("two-handed") ? 2 : 0;
  const bonus = mod + (o.proficient ? o.proficiency : 0) + magic + archery;
  const dmgMod = mod + (item.bonus?.damage ?? 0) + dueling;
  const dice =
    o.martialArtsDie && !ranged && !props.has("two-handed") && !props.has("heavy")
      ? o.martialArtsDie
      : w.damage;
  const dmg = `${dice}${dmgMod > 0 ? `+${dmgMod}` : dmgMod < 0 ? dmgMod : ""}`;
  const thrown = props.has("thrown");
  const attack: AttackEffect = {
    kind: "attack",
    attackType: ranged ? "ranged" : thrown ? "melee-or-ranged" : "melee",
    bonus,
    ...(ranged ? {} : { reach: w.range.normal >= 10 && props.has("reach") ? 10 : 5 }),
    ...(ranged || thrown
      ? {
          range: {
            normal: ranged ? w.range.normal : 20,
            ...(w.range.long ? { long: w.range.long } : thrown ? { long: 60 } : {}),
          },
        }
      : {}),
    onHit: [{ kind: "damage", dice: dmg, type: w.damageType }],
    ...(w.mastery ? { note: `Mastery: ${w.mastery}` } : {}),
  };
  const tags = [
    ...w.properties,
    ranged ? "ranged" : "melee-weapon",
    ...(w.mastery ? [`mastery:${w.mastery}`] : []),
  ];
  return {
    id: item.id,
    name: item.name,
    cost: "action",
    desc: `${ranged ? "Ranged" : "Melee"} weapon attack: +${bonus} to hit${ranged ? `, range ${w.range.normal}/${w.range.long ?? w.range.normal} ft.` : `, reach ${attack.reach} ft.`} Hit: ${dmg} ${w.damageType} damage.${w.versatile ? ` Versatile (${w.versatile}).` : ""}`,
    effects: [attack],
    attackAction: true,
    tags,
  };
}

export function unarmedStrike(
  abilities: AbilityScores,
  proficiency: number,
  martialArtsDie: string | null,
): ActionDef {
  const str = abilityMod(abilities.str);
  const dex = abilityMod(abilities.dex);
  const mod = martialArtsDie ? Math.max(str, dex) : str;
  const dmg = martialArtsDie ? `${martialArtsDie}+${mod}` : String(Math.max(1, 1 + mod));
  return {
    id: "unarmed-strike",
    name: "Unarmed Strike",
    cost: "action",
    desc: `Melee attack: +${mod + proficiency} to hit, reach 5 ft. Hit: ${dmg} bludgeoning damage.`,
    effects: [
      {
        kind: "attack",
        attackType: "melee",
        bonus: mod + proficiency,
        reach: 5,
        onHit: [{ kind: "damage", dice: dmg, type: "bludgeoning" }],
      },
    ],
    attackAction: true,
    tags: ["melee-weapon"],
  };
}

function proficientWith(item: Item, weapons: readonly string[]): boolean {
  const w = item.weapon;
  if (!w) return false;
  if (weapons.includes(`${w.category}-weapons`)) return true;
  if (
    weapons.includes(item.id) ||
    weapons.some((p) => normalizeName(p) === normalizeName(item.name))
  )
    return true;
  // Martial weapons with Finesse or Light (rogue/bard/monk lists in 2024) — the class lists name them.
  return false;
}

/* ------------------------------------------------------------ armour/AC */

export function armorClass(
  abilities: AbilityScores,
  items: readonly Item[],
  unarmored: "barbarian" | "monk" | null,
  style: string | null,
): number {
  const dex = abilityMod(abilities.dex);
  const armor = items.find((i) => i.armor && i.armor.category !== "shield");
  const shield = items.find((i) => i.armor?.category === "shield");
  let ac: number;
  if (armor?.armor) {
    const a = armor.armor;
    ac =
      a.base +
      (a.dexBonus ? (a.maxDex === null ? dex : Math.min(dex, a.maxDex)) : 0) +
      (armor.bonus?.ac ?? 0);
    if (style === "defense") ac += 1;
  } else if (unarmored === "barbarian") ac = 10 + dex + abilityMod(abilities.con);
  else if (unarmored === "monk" && !shield) ac = 10 + dex + abilityMod(abilities.wis);
  else ac = 10 + dex;
  if (shield?.armor) ac += shield.armor.base + (shield.bonus?.ac ?? 0);
  for (const i of items) if (!i.armor && i.bonus?.ac) ac += i.bonus.ac;
  return ac;
}

/* --------------------------------------------------------------- builder */

export interface BuilderInput {
  readonly id: string;
  readonly name: string;
  readonly speciesId: string;
  readonly classId: string;
  readonly subclassId?: string | null;
  readonly level: number;
  readonly backgroundId: string;
  /** Final scores (background increases already applied). */
  readonly abilities: AbilityScores;
  /** Chosen class skills (+ the background's are added automatically). */
  readonly skills: readonly SkillId[];
  readonly expertise?: readonly SkillId[];
  readonly equipment: readonly string[];
  readonly cantrips?: readonly string[];
  readonly spells?: readonly string[];
  readonly fightingStyle?: string | null;
  /** HP per level above 1: "average" (default) or explicit rolls. */
  readonly hpRolls?: readonly number[];
  readonly persona?: string;
  readonly portrait?: string;
}

/** Features a class (and subclass) has at a level. */
export function featuresAt(cls: DndClass, level: number, subclassId: string | null): string[] {
  const ids = new Set<string>();
  for (const l of cls.levels) if (l.level <= level) for (const f of l.features) ids.add(f);
  if (subclassId)
    for (const f of srdFeatures()) if (f.subclass === subclassId && f.level <= level) ids.add(f.id);
  return [...ids];
}

export function slotsAt(cls: DndClass, level: number): number[] {
  return [...(cls.levels.find((l) => l.level === level)?.slots ?? [0, 0, 0, 0, 0, 0, 0, 0, 0])];
}

export function buildCharacter(input: BuilderInput): CreatureDef {
  const cls = classById(input.classId);
  if (!cls) throw new Error(`unknown class ${input.classId}`);
  const species = speciesById(input.speciesId);
  if (!species) throw new Error(`unknown species ${input.speciesId}`);
  const level = Math.max(1, Math.min(20, input.level));
  const pb = proficiencyForLevel(level);
  const ab = input.abilities;
  const con = abilityMod(ab.con);
  const avg = Math.floor(cls.hitDie / 2) + 1;
  let maxHp = cls.hitDie + con;
  for (let l = 2; l <= level; l++) maxHp += Math.max(1, (input.hpRolls?.[l - 2] ?? avg) + con);
  const features = featuresAt(cls, level, input.subclassId ?? null);
  const engineFeatures = features.filter((f) => featureById(f)?.engine);
  if (
    features.includes("fighter-two-extra-attacks") ||
    features.includes("fighter-three-extra-attacks")
  )
    engineFeatures.push("fighter-extra-attack");
  const narrativeFeatures = features
    .map((f) => featureById(f))
    .filter((f) => f && !f.engine)
    .map((f) => `${f?.name}: ${(f?.desc ?? "").slice(0, 600)}`);
  const saves = {} as Record<AbilityKey, number>;
  for (const a of ABILITY_KEYS) saves[a] = abilityMod(ab[a]) + (cls.saves.includes(a) ? pb : 0);
  const skills: Partial<Record<SkillId, number>> = {};
  const bg = input.backgroundId;
  const background = bg ? (srdBackgrounds().find((b) => b.id === bg) ?? null) : null;
  const trained = new Set<SkillId>([...input.skills, ...(background?.skills ?? [])]);
  const keen = species.traits.some((t) => /keen senses/i.test(t.name));
  if (keen) trained.add("perception");
  for (const s of trained) skills[s] = abilityMod(ab[SKILL_ABILITY[s]]) + pb;
  for (const s of input.expertise ?? []) skills[s] = abilityMod(ab[SKILL_ABILITY[s]]) + pb * 2;
  const items = input.equipment.map((id) => itemById(id)).filter((i): i is Item => i !== undefined);
  const monkDie =
    cls.id === "monk"
      ? level >= 17
        ? "1d12"
        : level >= 11
          ? "1d10"
          : level >= 5
            ? "1d8"
            : "1d6"
      : null;
  const weapons = [...cls.weapons];
  const actions: ActionDef[] = [];
  for (const it of items) {
    const a = weaponAction(it, {
      abilities: ab,
      proficiency: pb,
      proficient:
        proficientWith(it, weapons) || cls.id === "monk" || cls.id === "rogue" || cls.id === "bard",
      style: input.fightingStyle ?? null,
      martialArtsDie: monkDie,
    });
    if (a) actions.push(a);
  }
  actions.push(unarmedStrike(ab, pb, monkDie));
  const unarmored = cls.id === "barbarian" ? "barbarian" : cls.id === "monk" ? "monk" : null;
  const ac = armorClass(ab, items, unarmored, input.fightingStyle ?? null);
  const darkvision = species.traits.find((t) => /darkvision/i.test(t.name));
  const dvRange = darkvision ? Number(/(\d+) feet/.exec(darkvision.desc)?.[1] ?? 60) : undefined;
  const spellAbility = cls.spellcastingAbility ?? null;
  const pact = cls.id === "warlock";
  const slots = slotsAt(cls, level);
  const pactCount = pact ? slots.reduce((s, n) => s + n, 0) : 0;
  const pactLevel = pact
    ? Math.max(
        1,
        slots.reduce((best, n, i) => (n > 0 ? i + 1 : best), 1),
      )
    : 0;
  const spellcasting =
    spellAbility && ((input.spells?.length ?? 0) > 0 || (input.cantrips?.length ?? 0) > 0)
      ? {
          ability: spellAbility,
          dc: 8 + pb + abilityMod(ab[spellAbility]),
          attackBonus: pb + abilityMod(ab[spellAbility]),
          slots: pact ? [0, 0, 0, 0, 0, 0, 0, 0, 0] : slots,
          ...(pact ? { pact: { level: pactLevel, count: pactCount } } : {}),
          spells: [...(input.spells ?? [])],
          cantrips: [...(input.cantrips ?? [])],
          atWill: [],
          perDay: {},
          casterLevel: level,
        }
      : null;
  const traits: Trait[] = species.traits;
  const hooks = traits.flatMap((t) => t.hooks);
  return {
    id: input.id,
    name: input.name,
    source: { kind: "builder" },
    size: species.size[0] ?? "medium",
    type: "humanoid",
    abilities: ab,
    proficiency: pb,
    level,
    cr: null,
    xp: 0,
    maxHp,
    ac,
    speed: {
      walk:
        species.speed +
        (cls.id === "monk" && level >= 2
          ? level >= 18
            ? 30
            : level >= 14
              ? 25
              : level >= 10
                ? 20
                : level >= 6
                  ? 15
                  : 10
          : 0),
    },
    saves,
    skills,
    initiative: abilityMod(ab.dex),
    resist: hooks.includes("dwarven-resilience") ? ["poison"] : [],
    vulnerable: [],
    immune: [],
    conditionImmune: [],
    senses: {
      passivePerception: 10 + (skills.perception ?? abilityMod(ab.wis)),
      ...(dvRange ? { darkvision: dvRange } : {}),
    },
    languages: "Common",
    traits,
    actions,
    bonusActions: [],
    reactions: [],
    legendaryActions: [],
    legendaryPerRound: 0,
    spellcasting,
    features: [...new Set(engineFeatures)],
    classes: { [cls.id]: level },
    resources: classResources({ [cls.id]: level }, ab),
    hitDice: { [`d${cls.hitDie}`]: level },
    narrative: narrativeFeatures,
    ...(input.persona ? { persona: input.persona } : {}),
    ...(input.portrait ? { portrait: input.portrait } : {}),
  };
}

/* --------------------------------------------------------- sheet compile */

export interface CompiledSheet {
  readonly def: CreatureDef;
  /** Things on the sheet the engine couldn't map — shown before play, narrative for the DM. */
  readonly unmapped: string[];
}

/** "Rogue 3", "Fighter 2 / Wizard 1", "Paladin (Oath of Devotion) 5" → { rogue: 3 }. */
export function parseClassLine(text: string, fallbackLevel: number | null): Record<string, number> {
  const out: Record<string, number> = {};
  const parts = text.split(/[/,&+]| and /i);
  for (const p of parts) {
    const cls = srdClasses().find((c) => new RegExp(`\\b${c.name}\\b`, "i").test(p));
    if (!cls) continue;
    const lvl = Number(/(\d+)/.exec(p)?.[1] ?? NaN);
    out[cls.id] = Number.isFinite(lvl) ? lvl : (fallbackLevel ?? 1);
  }
  return out;
}

const ATTACK_LINE =
  /^(.+?)[.:]?\s+([+−-]\d+)\s*(?:to hit)?[,;\s]*(?:reach \d+ ?ft\.?,?\s*|range [\d/]+ ?ft\.?,?\s*)?(?:Hit:\s*)?(?:\d+\s*\()?\s*(\d+d\d+(?:\s*[+−-]\s*\d+)?)\)?\s*([A-Za-z]+)?/i;

/** One verbatim attack line → an action (the printed numbers are used as-is). */
export function parseAttackLine(line: string, idx: number): ActionDef | null {
  const m = ATTACK_LINE.exec(line.trim());
  if (!m) return null;
  const name = (m[1] ?? "").replace(/[*_]/g, "").trim();
  const bonus = Number((m[2] ?? "0").replace("−", "-"));
  const dice = cleanDice(m[3] ?? "");
  if (!dice) return null;
  const type = damageTypeOf(m[4] ?? "") ?? itemByName(name)?.weapon?.damageType ?? "bludgeoning";
  const item = itemByName(name.replace(/\s*\(.*\)$/, ""));
  const ranged = item?.weapon?.kind === "ranged" || /bow|sling|dart|crossbow|ranged/i.test(line);
  const thrown =
    item?.weapon?.properties.includes("thrown") ?? /thrown|javelin|handaxe|dagger/i.test(name);
  const rangeM = /range (\d+)\/(\d+)/i.exec(line);
  const reach = /reach 10/i.test(line) || item?.weapon?.properties.includes("reach") ? 10 : 5;
  const attack: AttackEffect = {
    kind: "attack",
    attackType: ranged ? "ranged" : thrown ? "melee-or-ranged" : "melee",
    bonus,
    ...(ranged ? {} : { reach }),
    ...(ranged || thrown
      ? {
          range: rangeM
            ? { normal: Number(rangeM[1]), long: Number(rangeM[2]) }
            : {
                normal: item?.weapon?.range.normal ?? (thrown ? 20 : 80),
                long: item?.weapon?.range.long ?? (thrown ? 60 : 320),
              },
        }
      : {}),
    onHit: [{ kind: "damage", dice, type }],
    ...(line.length > (m[0]?.length ?? 0) + 3 ? { note: line } : {}),
  };
  const props = item?.weapon?.properties ?? [];
  return {
    id: item ? item.id : `attack-${idx}`,
    name,
    cost: "action",
    desc: line,
    effects: [attack],
    attackAction: true,
    tags: [
      ...props,
      ranged ? "ranged" : "melee-weapon",
      ...(/finesse|rapier|dagger|shortsword|scimitar|whip/i.test(line) ? ["finesse"] : []),
    ],
  };
}

function parseSpeed(text: string | null): number {
  const m = /(\d+)/.exec(text ?? "");
  return m ? Number(m[1]) : 30;
}

export function compileSheet(
  sheet: CharacterSheet,
  characterId: string,
  displayName: string,
): CompiledSheet {
  const unmapped: string[] = [];
  const classes = parseClassLine(sheet.class, sheet.level);
  const totalLevel = sheet.level ?? Object.values(classes).reduce((s, n) => s + n, 0) ?? 1;
  const level = Math.max(1, Math.min(20, totalLevel || 1));
  if (Object.keys(classes).length === 0)
    unmapped.push(
      `Class "${sheet.class}" isn't an SRD class — its features are the DM's to rule on.`,
    );
  const pb = proficiencyForLevel(level);
  const ab: AbilityScores = sheet.abilities ?? {
    str: 10,
    dex: 10,
    con: 10,
    int: 10,
    wis: 10,
    cha: 10,
  };
  if (!sheet.abilities) unmapped.push("No ability scores on the sheet — 10s assumed.");
  const saveProf = new Set(
    sheet.savingThrows
      .map((s) => s.toLowerCase().slice(0, 3))
      .filter((s): s is AbilityKey => (ABILITY_KEYS as readonly string[]).includes(s)),
  );
  const saves = {} as Record<AbilityKey, number>;
  for (const a of ABILITY_KEYS) saves[a] = abilityMod(ab[a]) + (saveProf.has(a) ? pb : 0);
  const skills: Partial<Record<SkillId, number>> = {};
  for (const s of sheet.skills) {
    const id = skillIdOf(s.name);
    if (id) skills[id] = s.modifier;
  }
  // Attacks: the printed lines first (sheet is king), then equipment weapons not already listed.
  const actions: ActionDef[] = [];
  sheet.attacks.forEach((line, i) => {
    const a = parseAttackLine(line, i);
    if (a) actions.push(a);
    else unmapped.push(`Attack "${line}" — not machine-readable; the DM will rule on it.`);
  });
  const allClassWeapons = Object.keys(classes).flatMap((c) => classById(c)?.weapons ?? []);
  for (const e of sheet.equipment) {
    const item = itemByName(e.replace(/\s*\(.*\)$/, "").replace(/^\d+\s*x?\s*/i, ""));
    if (!item?.weapon) continue;
    if (actions.some((a) => a.id === item.id || normalizeName(a.name) === normalizeName(item.name)))
      continue;
    const a = weaponAction(item, {
      abilities: ab,
      proficiency: pb,
      proficient: proficientWith(item, allClassWeapons),
    });
    if (a) actions.push(a);
  }
  const monkLevel = classes.monk ?? 0;
  actions.push(
    unarmedStrike(
      ab,
      pb,
      monkLevel > 0
        ? monkLevel >= 17
          ? "1d12"
          : monkLevel >= 11
            ? "1d10"
            : monkLevel >= 5
              ? "1d8"
              : "1d6"
        : null,
    ),
  );
  // Spells: SRD names map; the rest are narrative.
  const cantrips: string[] = [];
  const spells: string[] = [];
  for (const name of sheet.spells) {
    const sp = spellByName(name.replace(/\s*\(.*\)$/, ""));
    if (!sp) {
      unmapped.push(`Spell "${name}" isn't in the SRD — the DM adjudicates it from its name.`);
      continue;
    }
    (sp.level === 0 ? cantrips : spells).push(sp.id);
  }
  const casterClass = Object.keys(classes)
    .map((c) => classById(c))
    .find((c) => c?.spellcastingAbility);
  const spellAbility = casterClass?.spellcastingAbility ?? null;
  const casterLvl = casterClass ? (classes[casterClass.id] ?? level) : level;
  const isPact = casterClass?.id === "warlock";
  const slots = casterClass ? slotsAt(casterClass, casterLvl) : [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const spellcasting =
    spellAbility && (spells.length > 0 || cantrips.length > 0)
      ? {
          ability: spellAbility,
          dc: 8 + pb + abilityMod(ab[spellAbility]),
          attackBonus: pb + abilityMod(ab[spellAbility]),
          slots: isPact ? [0, 0, 0, 0, 0, 0, 0, 0, 0] : slots,
          ...(isPact
            ? {
                pact: {
                  level: Math.max(
                    1,
                    slots.reduce((b, n, i) => (n > 0 ? i + 1 : b), 1),
                  ),
                  count: slots.reduce((s, n) => s + n, 0),
                },
              }
            : {}),
          spells,
          cantrips,
          atWill: [],
          perDay: {},
          casterLevel: level,
        }
      : null;
  const features: string[] = [];
  const narrative: string[] = [];
  for (const [c, lvl] of Object.entries(classes)) {
    const cls = classById(c);
    if (!cls) continue;
    for (const f of featuresAt(cls, lvl, null)) {
      const fd = featureById(f);
      if (!fd) continue;
      if (fd.engine) features.push(f);
      else narrative.push(`${fd.name}: ${fd.desc.slice(0, 400)}`);
    }
  }
  const ac = sheet.armorClass ?? armorClass(ab, [], null, null);
  const maxHp = sheet.maxHp ?? Math.max(1, level * (5 + abilityMod(ab.con)));
  if (!sheet.maxHp) unmapped.push("No max HP on the sheet — estimated.");
  const hitDice: Record<string, number> = {};
  for (const [c, lvl] of Object.entries(classes)) {
    const die = `d${classById(c)?.hitDie ?? 8}`;
    hitDice[die] = (hitDice[die] ?? 0) + lvl;
  }
  if (Object.keys(hitDice).length === 0) hitDice.d8 = level;
  const persona = [sheet.personality, sheet.backstory].filter(Boolean).join("\n\n").slice(0, 3000);
  return {
    def: {
      id: characterId,
      name: displayName,
      source: { kind: "sheet", characterId },
      size: /halfling|gnome/i.test(sheet.race ?? "") ? "small" : "medium",
      type: "humanoid",
      abilities: ab,
      proficiency: pb,
      level,
      cr: null,
      xp: 0,
      maxHp,
      ac,
      speed: { walk: parseSpeed(sheet.speed) },
      saves,
      skills,
      initiative: abilityMod(ab.dex),
      resist: /dwarf/i.test(sheet.race ?? "") ? ["poison"] : [],
      vulnerable: [],
      immune: [],
      conditionImmune: [],
      senses: {
        passivePerception: 10 + (skills.perception ?? abilityMod(ab.wis)),
        ...(/elf|dwarf|gnome|orc|tiefling|drow|half-elf/i.test(sheet.race ?? "")
          ? { darkvision: 60 }
          : {}),
      },
      languages: sheet.languages.join(", ") || "Common",
      traits: [],
      actions,
      bonusActions: [],
      reactions: [],
      legendaryActions: [],
      legendaryPerRound: 0,
      spellcasting,
      features: [...new Set(features)],
      classes,
      resources: classResources(classes, ab),
      hitDice,
      narrative: [
        ...narrative,
        ...sheet.attacks.filter((_, i) => !actions[i]).map((a) => `Attack: ${a}`),
      ],
      ...(persona ? { persona } : {}),
    },
    unmapped,
  };
}

/** Skills with no entry fall back to the ability modifier — the full list, for the sheet view. */
export function allSkills(def: CreatureDef): Record<SkillId, number> {
  const out = {} as Record<SkillId, number>;
  for (const s of SKILL_IDS) out[s] = def.skills[s] ?? abilityMod(def.abilities[SKILL_ABILITY[s]]);
  return out;
}

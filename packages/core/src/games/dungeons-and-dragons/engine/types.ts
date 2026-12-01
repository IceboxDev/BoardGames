/**
 * The rules engine's vocabulary. Everything here is plain serialisable data:
 * a run's whole state is JSON in the DB, and every number in it is produced
 * by the engine — never by the language model (see `docs/` in the plan:
 * "the engine owns every number, the LLM owns words and judgement").
 */
import type { AbilityKey } from "../../../protocol/http/dnd";

export type { AbilityKey } from "../../../protocol/http/dnd";
export { ABILITY_KEYS, DND_SKILLS } from "../../../protocol/http/dnd";

export type AbilityScores = Record<AbilityKey, number>;

export const SKILL_IDS = [
  "acrobatics",
  "animal-handling",
  "arcana",
  "athletics",
  "deception",
  "history",
  "insight",
  "intimidation",
  "investigation",
  "medicine",
  "nature",
  "perception",
  "performance",
  "persuasion",
  "religion",
  "sleight-of-hand",
  "stealth",
  "survival",
] as const;
export type SkillId = (typeof SKILL_IDS)[number];

export const SKILL_ABILITY: Record<SkillId, AbilityKey> = {
  acrobatics: "dex",
  "animal-handling": "wis",
  arcana: "int",
  athletics: "str",
  deception: "cha",
  history: "int",
  insight: "wis",
  intimidation: "cha",
  investigation: "int",
  medicine: "wis",
  nature: "int",
  perception: "wis",
  performance: "cha",
  persuasion: "cha",
  religion: "int",
  "sleight-of-hand": "dex",
  stealth: "dex",
  survival: "wis",
};

/** "Sleight of Hand" / "sleight_of_hand" / "skill-sleight-of-hand" → "sleight-of-hand". */
export function skillIdOf(name: string): SkillId | null {
  const id = name
    .toLowerCase()
    .replace(/^skill[:\s-]*/, "")
    .trim()
    .replace(/[\s_]+/g, "-");
  return (SKILL_IDS as readonly string[]).includes(id) ? (id as SkillId) : null;
}

export const DAMAGE_TYPES = [
  "acid",
  "bludgeoning",
  "cold",
  "fire",
  "force",
  "lightning",
  "necrotic",
  "piercing",
  "poison",
  "psychic",
  "radiant",
  "slashing",
  "thunder",
] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export function damageTypeOf(name: string): DamageType | null {
  const id = name.toLowerCase().trim();
  return (DAMAGE_TYPES as readonly string[]).includes(id) ? (id as DamageType) : null;
}

export const CONDITIONS = [
  "blinded",
  "charmed",
  "deafened",
  "exhaustion",
  "frightened",
  "grappled",
  "incapacitated",
  "invisible",
  "paralyzed",
  "petrified",
  "poisoned",
  "prone",
  "restrained",
  "stunned",
  "unconscious",
] as const;
export type Condition = (typeof CONDITIONS)[number];

export function conditionOf(name: string): Condition | null {
  const id = name.toLowerCase().trim();
  return (CONDITIONS as readonly string[]).includes(id) ? (id as Condition) : null;
}

export const SIZES = ["tiny", "small", "medium", "large", "huge", "gargantuan"] as const;
export type Size = (typeof SIZES)[number];

/** Squares a creature of this size occupies along one side (tiny shares a square). */
export const SIZE_SQUARES: Record<Size, number> = {
  tiny: 1,
  small: 1,
  medium: 1,
  large: 2,
  huge: 3,
  gargantuan: 4,
};

export type Advantage = "advantage" | "disadvantage" | "normal";

/** Combine sources: any advantage and any disadvantage cancel to normal (PHB). */
export function combineAdvantage(sources: readonly Advantage[]): Advantage {
  const adv = sources.includes("advantage");
  const dis = sources.includes("disadvantage");
  if (adv && !dis) return "advantage";
  if (dis && !adv) return "disadvantage";
  return "normal";
}

export function abilityMod(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** Proficiency bonus by total character level / creature CR-derived level. */
export function proficiencyForLevel(level: number): number {
  return 2 + Math.floor((Math.max(1, Math.min(20, level)) - 1) / 4);
}

/** Proficiency bonus by challenge rating (SRD stat block rule). */
export function proficiencyForCr(cr: number): number {
  if (cr < 5) return 2;
  return 2 + Math.floor((Math.min(30, cr) - 1) / 4);
}

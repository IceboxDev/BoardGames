/**
 * The quick hero: a complete, sensible SRD character from four choices
 * (name, species, class, background). The standard array goes to the class's
 * priorities, the class kit and a starting spell list are picked for play
 * (spells the engine can execute first), skills come from the class list.
 * The full builder can refine any of it; this is the "just let me play" path.
 */

import type { SkillId } from "../engine/types";
import { classById, spellById } from "../srd";
import type { PartyMember } from "./state";

type Abilities = { str: number; dex: number; con: number; int: number; wis: number; cha: number };

const ARRAY = [15, 14, 13, 12, 10, 8] as const;

/** Ability priority per class (highest first). */
const PRIORITY: Record<string, (keyof Abilities)[]> = {
  barbarian: ["str", "con", "dex", "wis", "cha", "int"],
  bard: ["cha", "dex", "con", "wis", "int", "str"],
  cleric: ["wis", "con", "str", "dex", "cha", "int"],
  druid: ["wis", "con", "dex", "int", "cha", "str"],
  fighter: ["str", "con", "dex", "wis", "cha", "int"],
  monk: ["dex", "wis", "con", "str", "int", "cha"],
  paladin: ["str", "cha", "con", "wis", "dex", "int"],
  ranger: ["dex", "wis", "con", "str", "int", "cha"],
  rogue: ["dex", "con", "int", "wis", "cha", "str"],
  sorcerer: ["cha", "con", "dex", "wis", "int", "str"],
  warlock: ["cha", "con", "dex", "wis", "int", "str"],
  wizard: ["int", "con", "dex", "wis", "cha", "str"],
};

const KIT: Record<string, string[]> = {
  barbarian: ["greataxe", "handaxe", "javelin"],
  bard: ["rapier", "dagger", "leather-armor"],
  cleric: ["mace", "shield", "chain-shirt", "light-crossbow"],
  druid: ["quarterstaff", "sickle", "leather-armor", "shield"],
  fighter: ["longsword", "shield", "chain-mail", "light-crossbow"],
  monk: ["spear", "dagger"],
  paladin: ["longsword", "shield", "chain-mail", "javelin"],
  ranger: ["longbow", "shortsword", "scimitar", "studded-leather-armor"],
  rogue: ["rapier", "shortbow", "dagger", "leather-armor"],
  sorcerer: ["dagger", "light-crossbow"],
  warlock: ["dagger", "light-crossbow", "leather-armor"],
  wizard: ["quarterstaff", "dagger"],
};

/** Starting magic, executable spells first. */
const MAGIC: Record<string, { cantrips: string[]; spells: string[] }> = {
  bard: {
    cantrips: ["vicious-mockery", "starry-wisp"],
    spells: ["healing-word", "dissonant-whispers", "thunderwave", "charm-person"],
  },
  cleric: {
    cantrips: ["sacred-flame", "guidance", "light"],
    spells: ["cure-wounds", "guiding-bolt", "bless", "healing-word"],
  },
  druid: {
    cantrips: ["produce-flame", "guidance"],
    spells: ["cure-wounds", "entangle", "ice-knife", "healing-word"],
  },
  paladin: { cantrips: [], spells: ["bless", "cure-wounds", "searing-smite"] },
  ranger: { cantrips: [], spells: ["cure-wounds", "ensnaring-strike", "entangle"] },
  sorcerer: {
    cantrips: ["fire-bolt", "ray-of-frost", "shocking-grasp", "light"],
    spells: ["magic-missile", "shield"],
  },
  warlock: {
    cantrips: ["eldritch-blast", "chill-touch"],
    spells: ["hellish-rebuke", "charm-person"],
  },
  wizard: {
    cantrips: ["fire-bolt", "ray-of-frost", "light"],
    spells: ["magic-missile", "shield", "sleep", "burning-hands", "thunderwave", "false-life"],
  },
};

const STYLE: Record<string, string | null> = {
  fighter: "defense",
  paladin: "defense",
  ranger: "archery",
};

export interface QuickHeroInput {
  readonly id: string;
  readonly name: string;
  readonly speciesId: string;
  readonly classId: string;
  readonly backgroundId: string;
  readonly control: "player" | "companion";
  readonly persona?: string;
}

export function quickHero(q: QuickHeroInput): PartyMember {
  const cls = classById(q.classId);
  if (!cls) throw new Error(`unknown class ${q.classId}`);
  const order = PRIORITY[q.classId] ?? ["str", "dex", "con", "int", "wis", "cha"];
  const abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } as Abilities;
  order.forEach((a, i) => {
    abilities[a] = ARRAY[i] ?? 10;
  });
  // Background increases (2024): +2 to the best of its three abilities, +1 to the next.
  const bgAbilities: Record<string, (keyof Abilities)[]> = {
    acolyte: ["int", "wis", "cha"],
    criminal: ["dex", "con", "int"],
    sage: ["con", "int", "wis"],
    soldier: ["str", "dex", "con"],
  };
  const pool = (bgAbilities[q.backgroundId] ?? []).sort(
    (a, b) => order.indexOf(a) - order.indexOf(b),
  );
  if (pool[0]) abilities[pool[0]] = Math.min(20, abilities[pool[0]] + 2);
  if (pool[1]) abilities[pool[1]] = Math.min(20, abilities[pool[1]] + 1);
  const skills = cls.skillChoices.from.slice(0, cls.skillChoices.choose) as SkillId[];
  const magic = MAGIC[q.classId] ?? { cantrips: [], spells: [] };
  const known = (ids: string[]) => ids.filter((id) => spellById(id));
  return {
    kind: "builder",
    id: q.id,
    control: q.control,
    input: {
      name: q.name,
      speciesId: q.speciesId,
      classId: q.classId,
      subclassId: null,
      backgroundId: q.backgroundId,
      abilities,
      skills,
      expertise: q.classId === "rogue" ? (skills.slice(0, 2) as SkillId[]) : [],
      equipment: KIT[q.classId] ?? ["dagger"],
      cantrips: known(magic.cantrips),
      spells: known(magic.spells),
      fightingStyle: STYLE[q.classId] ?? null,
      persona: q.persona ?? "",
      portrait: null,
    },
  };
}

export const QUICK_CLASSES = Object.keys(PRIORITY);

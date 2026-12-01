/**
 * The SRD 5.2 bundle, parsed once on first use. Each part is a separate
 * generated module so a browser chunk only pays for what it reads (the web
 * compendium imports `srdSpells` without the 1 MB of monsters).
 *
 * The data is generated and validated by the importer (zod, SrdBundleSchema)
 * and re-validated by srd.test.ts, so the parse here only types it.
 */
import { DATA as BACKGROUNDS } from "./data/backgrounds.gen";
import { DATA as CLASSES } from "./data/classes.gen";
import { DATA as CONDITIONS } from "./data/conditions.gen";
import { DATA as FEATS } from "./data/feats.gen";
import { DATA as FEATURES } from "./data/features.gen";
import { DATA as ITEMS } from "./data/items.gen";
import { DATA as MONSTERS } from "./data/monsters.gen";
import { DATA as SPECIES } from "./data/species.gen";
import { DATA as SPELLS } from "./data/spells.gen";
import type {
  Background,
  ClassFeature,
  ConditionRules,
  DndClass,
  Feat,
  Item,
  Monster,
  Species,
  Spell,
} from "./schema";

function lazy<T>(json: string): () => readonly T[] {
  let cache: readonly T[] | null = null;
  return () => {
    if (cache === null) cache = JSON.parse(json) as readonly T[];
    return cache;
  };
}

function indexed<T extends { id: string }>(
  list: () => readonly T[],
): (id: string) => T | undefined {
  let map: Map<string, T> | null = null;
  return (id) => {
    if (map === null) map = new Map(list().map((x) => [x.id, x]));
    return map.get(id);
  };
}

export const srdMonsters = lazy<Monster>(MONSTERS);
export const srdSpells = lazy<Spell>(SPELLS);
export const srdItems = lazy<Item>(ITEMS);
export const srdClasses = lazy<DndClass>(CLASSES);
export const srdFeatures = lazy<ClassFeature>(FEATURES);
export const srdSpecies = lazy<Species>(SPECIES);
export const srdBackgrounds = lazy<Background>(BACKGROUNDS);
export const srdFeats = lazy<Feat>(FEATS);
export const srdConditions = lazy<ConditionRules>(CONDITIONS);

export const monsterById = indexed(srdMonsters);
export const spellById = indexed(srdSpells);
export const itemById = indexed(srdItems);
export const classById = indexed(srdClasses);
export const featureById = indexed(srdFeatures);
export const speciesById = indexed(srdSpecies);
export const backgroundById = indexed(srdBackgrounds);
export const featById = indexed(srdFeats);

/** Loose name lookup ("Giant Spider", "giant spiders", "Longsword +1") → id. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9+]+/g, " ")
    .trim();
}

function byName<T extends { id: string; name: string }>(list: () => readonly T[]) {
  let map: Map<string, T> | null = null;
  return (name: string): T | undefined => {
    if (map === null) {
      map = new Map();
      for (const x of list()) {
        map.set(normalizeName(x.name), x);
        map.set(normalizeName(x.id.replace(/-/g, " ")), x);
      }
    }
    const key = normalizeName(name);
    return map.get(key) ?? map.get(key.replace(/s$/, "")) ?? map.get(key.replace(/ves$/, "f"));
  };
}

export const monsterByName = byName(srdMonsters);
export const spellByName = byName(srdSpells);
export const itemByName = byName(srdItems);

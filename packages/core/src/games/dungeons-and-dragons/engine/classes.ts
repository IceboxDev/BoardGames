/**
 * Class features the engine executes. Each is keyed by its SRD feature id
 * (the importer marks these `engine: true`); every other feature stays rules
 * text for the DM. Reactions are taken AUTOMATICALLY by policy (the player
 * sets the policy in settings): a reaction that can only help is always used,
 * so play never stops to ask "use Shield?".
 */
import { effectMod, hasFeature, resourceLeft, slotsLeft, type Unit } from "./creature";
import type { BuffEffect } from "./effects";
import { proficiencyForLevel } from "./types";
import type { Battle } from "./world";

export function classLevel(u: Unit, cls: string): number {
  return u.def.classes[cls] ?? 0;
}

/** Attacks per Attack action. */
export function attacksPerAction(u: Unit): number {
  const fighter = classLevel(u, "fighter");
  if (fighter >= 20) return 4;
  if (fighter >= 11) return 3;
  if (
    hasFeature(u, "fighter-extra-attack") ||
    hasFeature(u, "barbarian-extra-attack") ||
    hasFeature(u, "monk-extra-attack") ||
    hasFeature(u, "paladin-extra-attack") ||
    hasFeature(u, "ranger-extra-attack") ||
    hasFeature(u, "extra-attack")
  ) {
    return 2;
  }
  return 1;
}

/** Sneak Attack dice ("3d6"), or null. */
export function sneakAttackDice(u: Unit): string | null {
  if (!hasFeature(u, "rogue-sneak-attack")) return null;
  const lvl = Math.max(1, classLevel(u, "rogue"));
  return `${Math.ceil(lvl / 2)}d6`;
}

export function rageDamage(u: Unit): number {
  const lvl = classLevel(u, "barbarian");
  return lvl >= 16 ? 4 : lvl >= 9 ? 3 : 2;
}

export function rageBuff(u: Unit): BuffEffect {
  return {
    kind: "buff",
    name: "Rage",
    mods: {
      rage: true,
      damage: rageDamage(u),
      "resist.bludgeoning": true,
      "resist.piercing": true,
      "resist.slashing": true,
    },
    rounds: 100,
  };
}

export function martialArtsDie(u: Unit): string {
  const lvl = classLevel(u, "monk");
  return lvl >= 17 ? "1d12" : lvl >= 11 ? "1d10" : lvl >= 5 ? "1d8" : "1d6";
}

export function secondWindDice(u: Unit): string {
  return `1d10+${Math.max(1, classLevel(u, "fighter"))}`;
}

export function divineSmiteDice(slot: number, fiendOrUndead: boolean): string {
  const n = Math.min(5, 1 + slot) + (fiendOrUndead ? 1 : 0);
  return `${n}d8`;
}

export function bardicDie(u: Unit): string {
  const lvl = classLevel(u, "bard");
  return lvl >= 15 ? "1d12" : lvl >= 10 ? "1d10" : lvl >= 5 ? "1d8" : "1d6";
}

/** Class resources a character gets at a level (max uses + recharge). */
export function classResources(
  classes: Record<string, number>,
  abilities: Record<string, number>,
): Record<string, { max: number; recharge: "short" | "long"; die?: string }> {
  const out: Record<string, { max: number; recharge: "short" | "long"; die?: string }> = {};
  const mod = (a: string) => Math.floor(((abilities[a] ?? 10) - 10) / 2);
  const total = Object.values(classes).reduce((s, n) => s + n, 0);
  const pb = proficiencyForLevel(total);
  const barb = classes.barbarian ?? 0;
  if (barb > 0)
    out.rage = {
      max: barb >= 17 ? 6 : barb >= 12 ? 5 : barb >= 6 ? 4 : barb >= 3 ? 3 : 2,
      recharge: "long",
    };
  const fighter = classes.fighter ?? 0;
  if (fighter > 0) {
    out["second-wind"] = { max: fighter >= 10 ? 4 : fighter >= 4 ? 3 : 2, recharge: "long" };
    if (fighter >= 2) out["action-surge"] = { max: fighter >= 17 ? 2 : 1, recharge: "short" };
  }
  const monk = classes.monk ?? 0;
  if (monk >= 2) out.focus = { max: monk, recharge: "short" };
  const paladin = classes.paladin ?? 0;
  if (paladin > 0) out["lay-on-hands"] = { max: paladin * 5, recharge: "long" };
  if (paladin >= 3) out["channel-divinity"] = { max: paladin >= 11 ? 3 : 2, recharge: "short" };
  const cleric = classes.cleric ?? 0;
  if (cleric >= 2)
    out["channel-divinity"] = { max: cleric >= 18 ? 4 : cleric >= 6 ? 3 : 2, recharge: "short" };
  const bard = classes.bard ?? 0;
  if (bard > 0)
    out["bardic-inspiration"] = {
      max: Math.max(1, mod("cha")),
      recharge: bard >= 5 ? "short" : "long",
      die: "1d6",
    };
  const sorc = classes.sorcerer ?? 0;
  if (sorc >= 2) out["sorcery-points"] = { max: sorc, recharge: "long" };
  const druid = classes.druid ?? 0;
  if (druid >= 2)
    out["wild-shape"] = { max: druid >= 17 ? 4 : druid >= 6 ? 3 : 2, recharge: "short" };
  const wizard = classes.wizard ?? 0;
  if (wizard > 0) out["arcane-recovery"] = { max: 1, recharge: "long" };
  void pb;
  return out;
}

/* ------------------------------------------------------------ reactions */

export interface BeingHit {
  /** Turn the hit into a miss (Shield +5 AC, Parry +2). */
  readonly acBonus: number;
  /** Halve the attack's damage (Uncanny Dodge). */
  readonly halve: boolean;
  /** What was spent, for events. */
  readonly used: string | null;
}

/**
 * The target's reaction when an attack would hit, by policy: Shield when +5 AC
 * turns the hit into a miss, Parry likewise for +2, else Uncanny Dodge.
 */
export function reactToHit(
  target: Unit,
  battle: Battle | null,
  total: number,
  ac: number,
  crit: boolean,
  melee: boolean,
): BeingHit {
  const none: BeingHit = { acBonus: 0, halve: false, used: null };
  if (!battle || battle.reactionsUsed.includes(target.def.id)) return none;
  if (
    target.st.hp <= 0 ||
    target.st.conditions.some((c) =>
      ["incapacitated", "paralyzed", "stunned", "unconscious", "petrified"].includes(c.condition),
    )
  )
    return none;
  const knowsShield = target.def.spellcasting?.spells.includes("shield") ?? false;
  if (!crit && knowsShield && total < ac + 5 && slotsLeft(target, 1) > 0)
    return { acBonus: 5, halve: false, used: "shield" };
  const parry = target.def.reactions.find((r) => r.id === "parry");
  if (!crit && parry && melee && total < ac + 2) return { acBonus: 2, halve: false, used: "parry" };
  if (hasFeature(target, "rogue-uncanny-dodge"))
    return { acBonus: 0, halve: true, used: "uncanny-dodge" };
  return none;
}

export function canUseResource(u: Unit, id: string): boolean {
  return resourceLeft(u, id) > 0;
}

export function spendResource(u: Unit, id: string, n = 1): void {
  u.st.resourcesUsed[id] = (u.st.resourcesUsed[id] ?? 0) + n;
}

export function inspirationDie(u: Unit): string | null {
  const v = u.st.effects.find((e) => typeof e.mods.inspiration === "string")?.mods.inspiration;
  return typeof v === "string" ? v : null;
}

export function bonusOf(u: Unit, key: string): number {
  return effectMod(u, key);
}

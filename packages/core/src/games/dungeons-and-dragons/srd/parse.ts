/**
 * Turns SRD 5.2 rules prose into effects. The 2024 stat blocks are written in
 * a fixed register ("Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2)
 * Piercing damage."), so a careful parser encodes almost every monster
 * action; spells are freer prose and fall back to `narrative` more often (with
 * hand-written overrides in `overrides/spells.ts`).
 *
 * Every parser here is conservative: text it does not fully understand stays
 * in a `note` / `narrative` so the DM still sees it — nothing is silently lost.
 */
import { parseDice } from "../engine/dice";
import type {
  ActionEffect,
  Area,
  AttackEffect,
  Duration,
  MultiattackEffect,
  OutcomeEffect,
  SaveEffect,
} from "../engine/effects";
import { type AbilityKey, conditionOf, damageTypeOf, SIZES, type Size } from "../engine/types";

const ABILITY_WORDS: Record<string, AbilityKey> = {
  strength: "str",
  dexterity: "dex",
  constitution: "con",
  intelligence: "int",
  wisdom: "wis",
  charisma: "cha",
};

/** Normalise "1d6 + 2" → "1d6+2"; returns null when not a dice expression. */
export function cleanDice(text: string): string | null {
  const t = text.replace(/\s+/g, "");
  try {
    parseDice(t);
    return t;
  } catch {
    return null;
  }
}

const DAMAGE_RE =
  /(?:(\d+)\s*\(([\dd\s+−-]+)\)|(\d+d\d+(?:\s*[+−-]\s*\d+)?)|(\d+))\s+(Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder)\s+damage/gi;

/** Every "5 (1d6 + 2) Piercing damage" / "8d6 Fire damage" / "1 Piercing damage" in a text. */
export function parseDamages(text: string): OutcomeEffect[] {
  const out: OutcomeEffect[] = [];
  for (const m of text.matchAll(DAMAGE_RE)) {
    const type = damageTypeOf(m[5] ?? "");
    if (!type) continue;
    const diceSrc = (m[2] ?? m[3] ?? m[4] ?? "").replace(/−/g, "-");
    const dice = cleanDice(diceSrc);
    if (!dice) continue;
    out.push({ kind: "damage", dice, type });
  }
  return out;
}

function sizeWord(word: string): Size | null {
  const w = word.toLowerCase();
  return (SIZES as readonly string[]).includes(w) ? (w as Size) : null;
}

function durationIn(sentence: string): Duration | undefined {
  const s = sentence.toLowerCase();
  if (/until the end of (?:the target's|its) next turn/.test(s)) {
    return { unit: "end-of-turn", amount: 1, turnOf: "target" };
  }
  if (/until the end of the (?:\w+'s|\w+’s) next turn|until the end of your next turn/.test(s)) {
    return { unit: "end-of-turn", amount: 1, turnOf: "source" };
  }
  if (/until the start of (?:the \w+'s|the \w+’s|your) next turn/.test(s)) {
    return { unit: "start-of-turn", amount: 1, turnOf: "source" };
  }
  const m = /for (\d+|one|1) (minute|hour|round)s?/.exec(s);
  if (m) {
    const n = m[1] === "one" ? 1 : Number(m[1]);
    return { unit: m[2] as "minute" | "hour" | "round", amount: n, turnOf: "target" };
  }
  return undefined;
}

/** "…it has the Prone condition…", with a size limit and a repeat save when stated. */
export function parseConditions(text: string): OutcomeEffect[] {
  const out: OutcomeEffect[] = [];
  const sentences = text.split(/(?<=[.!])\s+/);
  for (const sentence of sentences) {
    for (const m of sentence.matchAll(/has the (\w+) condition/gi)) {
      const condition = conditionOf(m[1] ?? "");
      if (!condition) continue;
      const sizeM = /if the target is (?:a |an )?(\w+) or smaller/i.exec(sentence);
      const maxSize = sizeM ? sizeWord(sizeM[1] ?? "") : null;
      const repeat = /repeats? the save at the end of each of its turns/i.test(text);
      const saveM =
        /(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw: DC (\d+)/i.exec(
          text,
        );
      const duration = durationIn(sentence);
      out.push({
        kind: "condition",
        condition,
        ...(duration ? { duration } : {}),
        ...(maxSize && maxSize !== "gargantuan" ? { maxSize } : {}),
        ...(repeat && saveM
          ? {
              repeatSave: {
                ability: ABILITY_WORDS[(saveM[1] ?? "").toLowerCase()] ?? "con",
                dc: Number(saveM[2]),
              },
            }
          : {}),
      });
    }
  }
  return out;
}

function pushPull(text: string): OutcomeEffect[] {
  const m = /(?:pushed|pushes the target|push(?:es)? it) (?:up to )?(\d+) feet/i.exec(text);
  if (m) return [{ kind: "forced-move", direction: "push", feet: Number(m[1]) }];
  const p = /(?:pulled|pulls the target) (?:up to )?(\d+) feet/i.exec(text);
  if (p) return [{ kind: "forced-move", direction: "pull", feet: Number(p[1]) }];
  return [];
}

/** Text with every recognised clause removed — what is left becomes the note. */
function leftover(text: string): string {
  return text.replace(DAMAGE_RE, "").replace(/\s+/g, " ").trim();
}

const ATTACK_HEAD_RE =
  /^(Melee or Ranged|Melee|Ranged) (?:Weapon |Spell )?Attack Roll:\s*([+−-]\d+)[^,.]*(?:,\s*([^.]*?))?\.\s*Hit:\s*(.*)$/is;

/** Parse an attack-roll action description. Null when the text isn't one. */
export function parseAttack(desc: string): AttackEffect | null {
  const m = ATTACK_HEAD_RE.exec(desc.trim());
  if (!m) return null;
  const head = (m[1] ?? "").toLowerCase();
  const attackType: AttackEffect["attackType"] =
    head === "melee" ? "melee" : head === "ranged" ? "ranged" : "melee-or-ranged";
  const bonus = Number((m[2] ?? "0").replace("−", "-"));
  const reachRange = m[3] ?? "";
  const reachM = /reach (\d+) f(?:ee)?t/i.exec(reachRange);
  const rangeM = /range (\d+)(?:\/(\d+))? f(?:ee)?t/i.exec(reachRange);
  const hit = m[4] ?? "";
  // The damage clause is the first sentence; later sentences are riders.
  const [first = "", ...rest] = hit.split(/(?<=\.)\s+/);
  const damages = parseDamages(first);
  const riders = rest.join(" ");
  const conditions = parseConditions(`${first} ${riders}`);
  const moves = pushPull(riders);
  const firstLeft = leftover(first)
    .replace(/^(?:plus|and)\s*/i, "")
    .replace(/^[.\s]+$/, "");
  const noteParts = [firstLeft.length > 2 ? firstLeft : "", riders].filter((s) => s.length > 0);
  const effect: AttackEffect = {
    kind: "attack",
    attackType,
    bonus,
    ...(reachM ? { reach: Number(reachM[1]) } : attackType !== "ranged" ? { reach: 5 } : {}),
    ...(rangeM
      ? {
          range: rangeM[2]
            ? { normal: Number(rangeM[1]), long: Number(rangeM[2]) }
            : { normal: Number(rangeM[1]) },
        }
      : {}),
    onHit: [...damages, ...conditions, ...moves],
    ...(noteParts.length > 0 ? { note: noteParts.join(" ").slice(0, 2000) } : {}),
  };
  return effect;
}

/** "each creature in a 60-foot Cone" / "20-foot-radius Sphere" / "a 30-foot-long, 5-foot-wide Line". */
export function parseArea(text: string): Area | null {
  const line = /(\d+)-foot-long,?\s*(\d+)-foot-wide Line/i.exec(text);
  if (line) return { shape: "line", size: Number(line[1]), width: Number(line[2]) };
  const m =
    /(\d+)-foot(?:-radius|-tall)?(?:,?\s*\d+-foot-(?:radius|tall|high))?\s+(Sphere|Cube|Cone|Line|Cylinder|Emanation)/i.exec(
      text,
    );
  if (!m) return null;
  const shape = (m[2] ?? "").toLowerCase() as Area["shape"];
  return { shape, size: Number(m[1]) };
}

const SAVE_HEAD_RE =
  /^(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw:\s*DC (\d+),\s*([^.]*)\.\s*(.*)$/is;

/** Parse a "Dexterity Saving Throw: DC 13, … Failure: … Success: …" action. */
export function parseSaveAction(desc: string): SaveEffect | null {
  const m = SAVE_HEAD_RE.exec(desc.trim());
  if (!m) return null;
  const ability = ABILITY_WORDS[(m[1] ?? "").toLowerCase()];
  if (!ability) return null;
  const dc = Number(m[2]);
  const who = m[3] ?? "";
  const body = m[4] ?? "";
  const failM = /Failure:\s*(.*?)(?=\s*(?:Success:|Failure or Success:|$))/is.exec(body);
  const succM = /Success:\s*(.*?)(?=\s*(?:Failure or Success:|$))/is.exec(body);
  const bothM = /Failure or Success:\s*(.*)$/is.exec(body);
  const failText = failM?.[1] ?? "";
  const succText = succM?.[1] ?? "";
  const onFail: OutcomeEffect[] = [
    ...parseDamages(failText),
    ...parseConditions(failText),
    ...pushPull(failText),
  ];
  let onSuccess: SaveEffect["onSuccess"];
  if (/^half damage/i.test(succText.trim())) onSuccess = "half";
  else if (succText.trim() === "" || /^none/i.test(succText.trim())) onSuccess = "none";
  else {
    const eff = [...parseDamages(succText), ...parseConditions(succText)];
    onSuccess = eff.length > 0 ? eff : "none";
  }
  const area = parseArea(who);
  const rangeM = /within (\d+) feet/i.exec(who);
  const countM = /^(one|two|three|up to (\w+))/i.exec(who.trim());
  const countWord = (countM?.[2] ?? countM?.[1] ?? "one").toLowerCase();
  const targets = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }[countWord] ?? 1;
  const noteBits = [
    leftover(failText).length > 3 && onFail.length === 0 ? failText : "",
    bothM?.[1] ?? "",
  ].filter((s) => s.length > 0);
  return {
    kind: "save",
    ability,
    dc,
    area,
    ...(area ? {} : { targets, ...(rangeM ? { range: Number(rangeM[1]) } : {}) }),
    onFail: onFail.length > 0 ? onFail : [{ kind: "narrative", text: failText.slice(0, 4000) }],
    onSuccess,
    ...(noteBits.length > 0 ? { note: noteBits.join(" ").slice(0, 2000) } : {}),
  };
}

/** Best-effort: any action description → effects (narrative when unparsed). */
export function parseActionDesc(desc: string): ActionEffect[] {
  const attack = parseAttack(desc);
  if (attack) return [attack];
  const save = parseSaveAction(desc);
  if (save) return [save];
  return [{ kind: "narrative", text: desc.slice(0, 4000) }];
}

/* ------------------------------------------------------------------ spells */

/** A spell's saving throw sentence ("…makes a Dexterity saving throw, taking 8d6 Fire damage on a failed save or half as much…"). */
export function parseSpellSave(desc: string, area: Area | null): SaveEffect | null {
  const m =
    /(?:makes?|must (?:succeed on|make)) an? (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/i.exec(
      desc,
    );
  if (!m) return null;
  const ability = ABILITY_WORDS[(m[1] ?? "").toLowerCase()];
  if (!ability) return null;
  // Restrict to the sentence(s) after the save mention.
  const tail = desc.slice(m.index);
  const firstPara = tail.split(/\n/)[0] ?? tail;
  const damages = parseDamages(firstPara);
  const conditions = parseConditions(
    firstPara.replace(/or have the (\w+) condition/gi, "has the $1 condition"),
  );
  const onFail: OutcomeEffect[] = [...damages, ...conditions];
  if (onFail.length === 0) return null;
  const half = /half as much damage|half damage/i.test(firstPara);
  // Spell DCs are the caster's — the engine fills in dc at cast time (0 = caster's).
  return {
    kind: "save",
    ability,
    dc: 1,
    area,
    ...(area ? {} : { targets: 1 }),
    onFail,
    onSuccess: half ? "half" : "none",
  };
}

/** "Make a ranged spell attack against the target. On a hit, the target takes 1d10 Fire damage." */
export function parseSpellAttack(desc: string): AttackEffect | null {
  const m = /make an? (melee|ranged) spell attack/i.exec(desc);
  if (!m) return null;
  const tail = desc.slice(m.index).split(/\n/)[0] ?? "";
  const damages = parseDamages(tail);
  const conditions = parseConditions(tail);
  if (damages.length === 0 && conditions.length === 0) return null;
  return {
    kind: "attack",
    attackType: (m[1] ?? "").toLowerCase() === "melee" ? "melee" : "ranged",
    bonus: 0, // the caster's spell attack bonus, filled in at cast time
    onHit: [...damages, ...conditions],
  };
}

/** "regains a number of Hit Points equal to 2d8 plus your spellcasting ability modifier". */
export function parseSpellHeal(desc: string): { dice: string; addsMod: boolean } | null {
  const m =
    /regains? (?:a number of )?Hit Points equal to (\d+d\d+)( plus your spellcasting ability modifier)?/i.exec(
      desc,
    );
  if (!m) return null;
  const dice = cleanDice(m[1] ?? "");
  return dice ? { dice, addsMod: m[2] !== undefined } : null;
}

/** "The damage increases by 1d6 for each spell slot level above 3." → "1d6". */
export function parseSlotScaling(higher: string): string | null {
  const m = /increases by (\d+d\d+) for each (?:spell )?slot level above/i.exec(higher);
  return m ? cleanDice(m[1] ?? "") : null;
}

/** Feet from "150 feet" / "Self" / "Touch" / "Self (30-foot Cone)". */
export function parseRangeFeet(range: string): number | null {
  const r = range.toLowerCase();
  if (r.startsWith("self")) return 0;
  if (r.startsWith("touch")) return 5;
  const m = /(\d+)\s*(feet|foot|ft)/.exec(r);
  if (m) return Number(m[1]);
  const mile = /(\d+)\s*miles?/.exec(r);
  if (mile) return Number(mile[1]) * 5280;
  return null;
}

/* ---------------------------------------------------------- multiattack */

const COUNT_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

function countOf(word: string): number {
  return COUNT_WORDS[word.toLowerCase()] ?? (Number(word) || 1);
}

/**
 * Multiattack prose → routines / pool / options, resolving action names
 * through `idOf` (name → action id; null = unknown action).
 *  "makes three attacks, using Shortsword or Light Crossbow in any combination"
 *  "makes one Claws attack and one Tail attack, or it makes two Hurl Flame attacks"
 *  "makes two Javelin or Morningstar attacks"
 *  "It can replace one attack with a use of Spellcasting to cast Scorching Ray."
 */
export function parseMultiattack(
  desc: string,
  idOf: (name: string) => string | null,
): MultiattackEffect | null {
  const text = desc.replace(/\s+/g, " ");
  const options: string[] = [];
  for (const m of text.matchAll(
    /replace (?:one|any) attack with (?:a use of )?(?:an? )?([A-Z][\w’' -]+?)(?: to cast| attack|\.|,)/g,
  )) {
    const id = idOf((m[1] ?? "").trim());
    if (id) options.push(id);
  }
  const names = (list: string): string[] =>
    list
      .split(/,\s*|\s+or\s+/)
      .map((s) => s.replace(/^or\s+/, "").trim())
      .filter((s) => s.length > 0);
  // Pool: "makes N attacks, using A, B, or C in any combination"
  const pool = /makes (\w+) attacks?,? using (.+?) in any combination/i.exec(text);
  if (pool) {
    const from = names(pool[2] ?? "")
      .map(idOf)
      .filter((x): x is string => x !== null);
    if (from.length > 0) {
      return {
        kind: "multiattack",
        routines: [],
        pool: { count: countOf(pool[1] ?? "1"), from },
        ...(options.length > 0 ? { options } : {}),
      };
    }
  }
  // Pool without the "combination" wording: "makes two Javelin or Morningstar attacks"
  const either = /makes (\w+) ([A-Z][\w’' ]+?) or ([A-Z][\w’' ]+?) attacks/.exec(text);
  if (either) {
    const from = [either[2] ?? "", either[3] ?? ""]
      .map((n) => idOf(n.trim()))
      .filter((x): x is string => x !== null);
    if (from.length === 2) {
      return {
        kind: "multiattack",
        routines: [],
        pool: { count: countOf(either[1] ?? "1"), from },
        ...(options.length > 0 ? { options } : {}),
      };
    }
  }
  // Routines: split on ", or it makes" / "; or"
  const routines: { actionId: string; count: number }[][] = [];
  const firstSentence = text.split(/\.\s/)[0] ?? text;
  for (const alt of firstSentence.split(/,? or (?:it )?(?:makes |uses )/i)) {
    const routine: { actionId: string; count: number }[] = [];
    for (const m of alt.matchAll(/(one|two|three|four|five|\d+) ([A-Z][\w’' ]+?) attacks?/g)) {
      const id = idOf((m[2] ?? "").trim());
      if (id) routine.push({ actionId: id, count: countOf(m[1] ?? "1") });
    }
    const uses = /uses ([A-Z][\w’' ]+?) (twice|three times)/.exec(alt);
    if (uses) {
      const id = idOf((uses[1] ?? "").trim());
      if (id) routine.push({ actionId: id, count: uses[2] === "twice" ? 2 : 3 });
    }
    if (routine.length > 0) routines.push(routine);
  }
  if (routines.length === 0) return null;
  return { kind: "multiattack", routines, ...(options.length > 0 ? { options } : {}) };
}

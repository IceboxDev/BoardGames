/**
 * Hand-written spell encodings, merged over what the prose parser produced
 * (srd/import). A spell listed here replaces the parsed fields it names.
 * Spell attack bonuses and save DCs are 0/1 placeholders: the caster's values
 * are filled in at cast time (engine/spells.ts).
 */
import type { Spell } from "../schema";

type SpellFix = Partial<Pick<Spell, "effects" | "scaling" | "addsMod" | "area">>;

export const SPELL_OVERRIDES: Record<string, SpellFix> = {
  "magic-missile": {
    effects: [{ kind: "damage", dice: "1d4+1", type: "force" }],
    scaling: { kind: "targets-per-slot", per: 1 },
  },
  "healing-word": {
    effects: [{ kind: "heal", dice: "2d4" }],
    scaling: { kind: "slot", dicePerSlot: "2d4" },
    addsMod: true,
  },
  "cure-wounds": {
    effects: [{ kind: "heal", dice: "2d8" }],
    scaling: { kind: "slot", dicePerSlot: "2d8" },
    addsMod: true,
  },
  "false-life": {
    effects: [{ kind: "temp-hp", dice: "2d4+4" }],
    scaling: { kind: "slot", dicePerSlot: "5" },
  },
  sleep: {
    effects: [
      {
        kind: "save",
        ability: "wis",
        dc: 1,
        area: { shape: "sphere", size: 5 },
        onFail: [
          {
            kind: "condition",
            condition: "incapacitated",
            duration: { unit: "end-of-turn", amount: 1, turnOf: "target" },
          },
        ],
        onSuccess: "none",
        note: "Failed: Incapacitated until the end of its next turn, then repeats the save; a second failure → Unconscious for the duration (ends if it takes damage or someone uses an action to shake it awake).",
      },
    ],
  },
  thunderwave: {
    effects: [
      {
        kind: "save",
        ability: "con",
        dc: 1,
        area: { shape: "cube", size: 15 },
        onFail: [
          { kind: "damage", dice: "2d8", type: "thunder" },
          { kind: "forced-move", direction: "push", feet: 10 },
        ],
        onSuccess: "half",
      },
    ],
    scaling: { kind: "slot", dicePerSlot: "1d8" },
  },
  shield: {
    effects: [
      {
        kind: "narrative",
        text: "+5 AC until the start of your next turn, including against the triggering attack; no damage from Magic Missile.",
      },
    ],
  },

  bless: {
    effects: [
      {
        kind: "buff",
        name: "Bless",
        mods: { "attack.dice": "1d4", "save.dice": "1d4" },
        rounds: 10,
      },
    ],
  },
  bane: {
    effects: [
      {
        kind: "save",
        ability: "cha",
        dc: 1,
        area: null,
        targets: 3,
        onFail: [
          {
            kind: "buff",
            name: "Bane",
            mods: { "attack.dice": "-1d4", "save.dice": "-1d4" },
            rounds: 10,
            endsOn: "target",
          },
        ],
        onSuccess: "none",
      },
    ],
  },
  "shield-of-faith": {
    effects: [{ kind: "buff", name: "Shield of Faith", mods: { ac: 2 }, rounds: 100 }],
  },
  "mage-armor": { effects: [{ kind: "buff", name: "Mage Armor", mods: { ac: 3 }, rounds: 4800 }] },
  barkskin: { effects: [{ kind: "buff", name: "Barkskin", mods: { ac: 3 }, rounds: 600 }] },
  "faerie-fire": {
    area: { shape: "cube", size: 20 },
    effects: [
      {
        kind: "save",
        ability: "dex",
        dc: 1,
        area: { shape: "cube", size: 20 },
        onFail: [{ kind: "buff", name: "Faerie Fire", mods: { outlined: true }, rounds: 10 }],
        onSuccess: "none",
      },
    ],
  },
  "chromatic-orb": {
    effects: [
      {
        kind: "attack",
        attackType: "ranged",
        bonus: 0,
        range: { normal: 90 },
        onHit: [{ kind: "damage", dice: "3d8", type: "fire" }],
        note: "The caster chooses the damage type (acid, cold, fire, lightning, poison or thunder).",
      },
    ],
    scaling: { kind: "slot", dicePerSlot: "1d8" },
  },
  "sorcerous-burst": {
    effects: [
      {
        kind: "attack",
        attackType: "ranged",
        bonus: 0,
        range: { normal: 120 },
        onHit: [{ kind: "damage", dice: "1d8", type: "fire" }],
        note: "The caster chooses the damage type; 8s explode (roll again, up to the spellcasting modifier).",
      },
    ],
    scaling: { kind: "table", byLevel: { "1": "1d8", "5": "2d8", "11": "3d8", "17": "4d8" } },
  },
  haste: {
    effects: [
      { kind: "buff", name: "Haste", mods: { ac: 2, speed: 30, "save.dex": 2 }, rounds: 10 },
    ],
  },
  slow: {
    area: { shape: "cube", size: 40 },
    effects: [
      {
        kind: "save",
        ability: "wis",
        dc: 1,
        area: { shape: "cube", size: 40 },
        onFail: [
          {
            kind: "buff",
            name: "Slow",
            mods: { ac: -2, speed: -15, "save.dex": -2 },
            rounds: 10,
            endsOn: "target",
          },
        ],
        onSuccess: "none",
      },
    ],
  },
  fear: {
    area: { shape: "cone", size: 30 },
    effects: [
      {
        kind: "save",
        ability: "wis",
        dc: 1,
        area: { shape: "cone", size: 30 },
        onFail: [
          {
            kind: "condition",
            condition: "frightened",
            duration: { unit: "minute", amount: 1, turnOf: "target" },
          },
        ],
        onSuccess: "none",
        note: "A frightened creature must Dash away from the caster on its turns; it repeats the save when it ends a turn out of the caster's sight.",
      },
    ],
  },
  "blindness-deafness": {
    effects: [
      {
        kind: "save",
        ability: "con",
        dc: 1,
        area: null,
        targets: 1,
        onFail: [
          {
            kind: "condition",
            condition: "blinded",
            duration: { unit: "minute", amount: 1, turnOf: "target" },
            repeatSave: { ability: "con", dc: 13 },
          },
        ],
        onSuccess: "none",
      },
    ],
  },
  aid: { effects: [{ kind: "temp-hp", dice: "5" }], scaling: { kind: "slot", dicePerSlot: "5" } },
  "prayer-of-healing": {
    effects: [{ kind: "heal", dice: "2d8" }],
    scaling: { kind: "slot", dicePerSlot: "1d8" },
    addsMod: true,
  },
  blur: { effects: [{ kind: "buff", name: "Blur", mods: { blurred: true }, rounds: 10 }] },
  invisibility: {
    effects: [
      {
        kind: "condition",
        condition: "invisible",
        duration: { unit: "hour", amount: 1, turnOf: "target" },
      },
    ],
  },
};

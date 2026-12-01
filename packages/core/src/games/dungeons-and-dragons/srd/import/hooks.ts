/**
 * Trait names → engine hooks. A hook is a rule the engine implements for any
 * creature carrying it (engine/hooks.ts); the trait's text still reaches the
 * DM either way. Matching is by name first, then by unmistakable wording.
 */
const BY_NAME: Record<string, string> = {
  "pack tactics": "pack-tactics",
  "magic resistance": "magic-resistance",
  "legendary resistance": "legendary-resistance",
  regeneration: "regeneration",
  "keen smell": "keen-senses",
  "keen hearing and smell": "keen-senses",
  "keen sight": "keen-senses",
  "keen senses": "keen-senses",
  "sunlight sensitivity": "sunlight-sensitivity",
  "spider climb": "spider-climb",
  amphibious: "amphibious",
  "water breathing": "amphibious",
  "undead fortitude": "undead-fortitude",
  flyby: "flyby",
  "nimble escape": "nimble-escape",
  incorporeal: "incorporeal",
  "incorporeal movement": "incorporeal",
  "siege monster": "siege-monster",
  aggressive: "aggressive",
  brute: "brute",
  relentless: "relentless",
  pounce: "pounce",
  charge: "charge",
  "trampling charge": "charge",
  darkvision: "darkvision",
  "fey ancestry": "fey-ancestry",
  brave: "brave",
  lucky: "lucky",
  "halfling nimbleness": "nimbleness",
  "dwarven resilience": "dwarven-resilience",
  "gnomish cunning": "gnomish-cunning",
  "relentless endurance": "relentless-endurance",
  "savage attacks": "savage-attacks",
  "stone's endurance": "stones-endurance",
  "powerful build": "powerful-build",
  "death burst": "death-burst",
  "false appearance": "false-appearance",
};

export function traitHooks(name: string, desc: string): string[] {
  const key = name
    .toLowerCase()
    .replace(/\s*\(.*\)$/, "")
    .trim();
  const hooks = new Set<string>();
  const direct = BY_NAME[key];
  if (direct) hooks.add(direct);
  if (/advantage on saving throws against spells and other magical effects/i.test(desc)) {
    hooks.add("magic-resistance");
  }
  if (/regains \d+ Hit Points at the start of (?:each of )?its turns?/i.test(desc)) {
    hooks.add("regeneration");
  }
  return [...hooks].sort();
}

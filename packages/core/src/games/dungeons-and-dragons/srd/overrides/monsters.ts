/**
 * Hand-written monster corrections, merged by the importer (srd/import). The
 * 5e-bits 2024 dataset omits Bonus Actions and Reactions entirely, so every
 * monster an adventure pack uses gets them here from the SRD 5.2 text.
 */
import type { Monster } from "../schema";

type Fix = (m: Monster) => Monster;

const nimbleEscape = {
  id: "nimble-escape",
  name: "Nimble Escape",
  cost: "bonus" as const,
  desc: "The goblin takes the Disengage or Hide action.",
  effects: [{ kind: "narrative" as const, text: "Disengage or Hide." }],
};

export const MONSTER_OVERRIDES: Record<string, Fix> = {
  "goblin-warrior": (m) => ({ ...m, bonusActions: [nimbleEscape] }),
  "goblin-boss": (m) => ({ ...m, bonusActions: [nimbleEscape] }),
  "goblin-minion": (m) => ({ ...m, bonusActions: [nimbleEscape] }),
  bandit: (m) => m,
  "bandit-captain": (m) => ({
    ...m,
    reactions: [
      {
        id: "parry",
        name: "Parry",
        cost: "reaction",
        desc: "Trigger: The bandit is hit by a melee attack roll while holding a weapon. Response: The bandit adds 2 to its AC against that attack, possibly causing it to miss.",
        effects: [{ kind: "narrative", text: "+2 AC against the triggering melee attack." }],
      },
    ],
  }),
};

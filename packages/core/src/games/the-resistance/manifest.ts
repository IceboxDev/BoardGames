import { z } from "zod";
import { defineManifest } from "../../machines/manifest";
import { ModulesSchema } from "./record";
import { AI_STRATEGY_DESCRIPTIONS, AI_STRATEGY_LABELS } from "./types";

export const ResistanceConfigSchema = z.object({
  /** The leader picks which mission to attempt; mission 5 opens after two successes. */
  targeting: z.boolean().default(false),
  /** Skip the spy reveal: spies don't know each other. */
  blindSpies: z.boolean().default(false),
  /** The Plot Thickens. */
  plotCards: z.boolean().default(false),
  /** The eight modules (`record.ts:ModulesSchema`); `{}` = none. */
  modules: ModulesSchema.default(ModulesSchema.parse({})),
  /** Show every seat the Solver panel (its own view only) during play — "Coach". */
  liveSolver: z.boolean().default(true),
  /** The language the operatives talk in. The screens stay English. */
  language: z.enum(["en", "de"]).default("en"),
});
export type ResistanceConfig = z.infer<typeof ResistanceConfigSchema>;

export const DEFAULT_TIER = "res-operative";

// Hidden-role team game for 5–10. LLM operatives fill empty seats; the
// model-free Analyst answers for any of them that can't (no key, a timeout,
// the game's budget spent) and still plays the local tournament.
export const resistanceManifest = defineManifest({
  slug: "the-resistance",
  seats: { min: 5, max: 10 },
  strategies: [
    {
      id: "res-recruit",
      label: AI_STRATEGY_LABELS["res-recruit"],
      description: AI_STRATEGY_DESCRIPTIONS["res-recruit"],
      difficulty: "Easy",
    },
    {
      id: "res-operative",
      label: AI_STRATEGY_LABELS["res-operative"],
      description: AI_STRATEGY_DESCRIPTIONS["res-operative"],
      difficulty: "Medium",
    },
    {
      id: "res-mastermind",
      label: AI_STRATEGY_LABELS["res-mastermind"],
      description: AI_STRATEGY_DESCRIPTIONS["res-mastermind"],
      difficulty: "Hard",
    },
  ],
  retiredStrategies: [
    { id: "random", label: AI_STRATEGY_LABELS.random },
    { id: "analyst", label: AI_STRATEGY_LABELS.analyst },
  ],
  defaultStrategy: DEFAULT_TIER,
  config: ResistanceConfigSchema,
});

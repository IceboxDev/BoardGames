import { z } from "zod";
import { defineManifest } from "../../machines/manifest";
import {
  AI_STRATEGY_DESCRIPTIONS,
  AI_STRATEGY_LABELS,
  DURAK_VARIANTS,
  type DurakConfig,
  THROW_IN_RULES,
} from "./types";

export const DurakConfigSchema = z.object({
  /** Podkidnoy (throw-in) is the classic; Perevodnoy lets the defender pass the attack on. */
  variant: z.enum(DURAK_VARIANTS).default("podkidnoy"),
  /** Everyone but the defender may throw in, or only the defender's two neighbours. */
  throwIn: z.enum(THROW_IN_RULES).default("all"),
  /** The first bout holds at most five attack cards. */
  firstBoutFive: z.boolean().default(true),
}) satisfies z.ZodType<DurakConfig>;

export const durakManifest = defineManifest({
  slug: "durak",
  seats: { min: 2, max: 5 },
  strategies: [
    {
      id: "heuristic-v1",
      label: AI_STRATEGY_LABELS["heuristic-v1"],
      description: AI_STRATEGY_DESCRIPTIONS["heuristic-v1"],
      difficulty: "Easy",
    },
    {
      id: "counter",
      label: AI_STRATEGY_LABELS.counter,
      description: AI_STRATEGY_DESCRIPTIONS.counter,
      difficulty: "Medium",
    },
    {
      id: "shark",
      label: AI_STRATEGY_LABELS.shark,
      description: AI_STRATEGY_DESCRIPTIONS.shark,
      difficulty: "Hard",
    },
  ],
  defaultStrategy: "counter",
  /** Off the ladder since 2026-11-26; old games still name it. */
  retiredStrategies: [{ id: "random", label: AI_STRATEGY_LABELS.random }],
  config: DurakConfigSchema,
});

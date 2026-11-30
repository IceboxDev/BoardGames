import { z } from "zod";
import { defineManifest } from "../../machines/manifest";
import {
  AFTER_TAKE_RULES,
  AI_STRATEGY_DESCRIPTIONS,
  AI_STRATEGY_LABELS,
  ATTACK_LIMITS,
  DURAK_VARIANTS,
  type DurakConfig,
  THROW_IN_OPENS,
  THROW_IN_RULES,
  THROW_ORDERS,
} from "./types";

export const DurakConfigSchema = z.object({
  /** Podkidnoy (throw-in) is the classic; Perevodnoy lets the defender pass the attack on. */
  variant: z.enum(DURAK_VARIANTS).default("podkidnoy"),
  /** Everyone but the defender may throw in, or only the defender's two neighbours. */
  throwIn: z.enum(THROW_IN_RULES).default("all"),
  /** The first bout holds at most five attack cards. */
  firstBoutFive: z.boolean().default(true),
  /** Six attack cards at most (Pagat), or as many as the defender holds. */
  attackLimit: z.enum(ATTACK_LIMITS).default("six"),
  /** When the others may join: once a card is beaten (Pagat), any time, or once all are. */
  throwInOpens: z.enum(THROW_IN_OPENS).default("first-beaten"),
  /** The lead attacker first, then round from the defender's left — or the quickest. */
  throwOrder: z.enum(THROW_ORDERS).default("priority"),
  /** After a take the attackers may still add cards, or it's too late. */
  afterTake: z.enum(AFTER_TAKE_RULES).default("pile-on"),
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

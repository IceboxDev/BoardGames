import { z } from "zod";
import { defineManifest } from "../../machines/manifest";

export const SevenWondersConfigSchema = z.object({
  /** Wonder board sides: each seat chooses (as at the table), all A, all B, or dealt at random. */
  sideMode: z.enum(["choose", "A", "B", "random"]).default("choose"),
  /** The Edifice expansion — communal projects. */
  edifice: z.boolean().default(false),
  /** The Leaders expansion: a Leaders draft, then a Recruitment turn opening each Age. */
  leaders: z.boolean().default(false),
  /** The Cities expansion: Black cards, Coin losses and Debt, Diplomacy. */
  cities: z.boolean().default(false),
  /** The Armada expansion: Shipyards, Naval Conflicts, Islands. */
  armada: z.boolean().default(false),
});
export type SevenWondersConfig = z.infer<typeof SevenWondersConfigSchema>;

export const sevenWondersManifest = defineManifest({
  slug: "7-wonders",
  seats: { min: 3, max: 7 },
  strategies: [
    {
      id: "tuned",
      label: "Mason",
      description: "Weighs every card by tuned rules of thumb: points, war, science and coins.",
      difficulty: "Easy",
    },
    {
      id: "learned",
      label: "Scholar",
      description: "A neural network that taught itself the game over a million self-play games.",
      difficulty: "Medium",
    },
    {
      id: "search",
      label: "Oracle",
      description: "Plays out thousands of possible futures before every move. The strongest.",
      difficulty: "Hard",
    },
  ],
  retiredStrategies: [
    { id: "random", label: "Random" },
    { id: "heuristic", label: "Architect" },
  ],
  defaultStrategy: "learned",
  config: SevenWondersConfigSchema,
});

import { z } from "zod";
import { defineManifest } from "../../machines/manifest";

export const SevenWondersConfigSchema = z.object({
  /** Wonder board sides: each seat chooses (as at the table), all A, all B, or dealt at random. */
  sideMode: z.enum(["choose", "A", "B", "random"]).default("choose"),
  /** The Edifice expansion — communal projects. */
  edifice: z.boolean().default(false),
});
export type SevenWondersConfig = z.infer<typeof SevenWondersConfigSchema>;

export const sevenWondersManifest = defineManifest({
  slug: "7-wonders",
  seats: { min: 3, max: 7 },
  strategies: [
    {
      id: "random",
      label: "Random",
      description: "Picks a random legal move — trades, wonders and all.",
      difficulty: "Easy",
    },
    {
      id: "heuristic",
      label: "Architect",
      description:
        "Weighs every card for points, war, science, the goods it saves buying, and what it denies the next city. Won all 300 of its tournament games against Random.",
      difficulty: "Medium",
    },
    {
      id: "search",
      label: "Strategist",
      description:
        "Searches sampled deals for the strongest play at 5 players. Plays as Architect where the search engine can't.",
      difficulty: "Hard",
    },
  ],
  defaultStrategy: "heuristic",
  config: SevenWondersConfigSchema,
});

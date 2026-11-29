import { z } from "zod";
import { defineManifest } from "../../machines/manifest";
import { DECRYPTO_AI_MODELS, DEFAULT_DECRYPTO_MODEL } from "./ai/models";

export const DecryptoConfigSchema = z.object({
  /** A 30-second limit on writing clues. */
  timerEnabled: z.boolean().default(false),
  /** A 90-second limit on each team's guess (not in the rulebook — a room option). */
  guessTimerEnabled: z.boolean().default(false),
});
export type DecryptoConfig = z.infer<typeof DecryptoConfigSchema>;

// Four to eight seats are two teams: seats 0–1 White, 2–3 Black, then
// White 3, Black 3, White 4, Black 4 (`rules.ts` TEAM_BY_SEAT) — the
// rulebook's 3–8 players. Three seats are the official Interceptor variant:
// seats 0–1 transmit, seat 2 intercepts.
export const decryptoManifest = defineManifest({
  slug: "decrypto",
  seats: { min: 3, max: 8 },
  seatNames: [
    "White 1",
    "White 2",
    "Black 1",
    "Black 2",
    "White 3",
    "Black 3",
    "White 4",
    "Black 4",
  ],
  strategies: DECRYPTO_AI_MODELS.map((m) => ({
    id: m.id,
    label: m.label,
    description: m.description,
    difficulty: m.difficulty,
  })),
  defaultStrategy: DEFAULT_DECRYPTO_MODEL,
  config: DecryptoConfigSchema,
});

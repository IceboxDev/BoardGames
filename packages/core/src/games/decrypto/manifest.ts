import { z } from "zod";
import { defineManifest } from "../../machines/manifest";
import { DECRYPTO_AI_MODELS } from "./ai/models";
import { TEAM_BY_SEAT } from "./rules";

export const DecryptoConfigSchema = z.object({
  /** The keyword deck and the AI's language: English or German. */
  language: z.enum(["en", "de"]).default("en"),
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
  // Three seats: White's two transmit, seat 2 intercepts alone.
  teams: {
    names: ["White", "Black"],
    colors: ["light", "dark"],
    of: (seat, seatCount) => (seatCount === 3 ? (seat < 2 ? 0 : 1) : (TEAM_BY_SEAT[seat] ?? 0)),
    role: (seat, seatCount) => (seatCount === 3 && seat === 2 ? "Interceptor" : undefined),
  },
  strategies: DECRYPTO_AI_MODELS.map((m) => ({
    id: m.id,
    label: m.label,
    description: m.description,
    difficulty: m.difficulty,
  })),
  defaultStrategy: "decrypto-hard",
  config: DecryptoConfigSchema,
});

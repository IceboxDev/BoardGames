import { DECRYPTO_AI_MODELS } from "@boardgames/core/games/decrypto/ai/models";

// The solo setup, remembered on this device: mode, the rivals' level, the
// teammate's level (null = same as the rivals), the clue timer and the
// language (the keyword deck and the AI's clues).
//
// Modes: 2v2 ("standard"), and the official 3-player variant from either
// side — "interceptor" (you intercept a two-AI team) or "transmit" (you and
// an AI partner transmit while an AI intercepts).

export type SoloMode = "standard" | "interceptor" | "transmit";

const MODES: readonly SoloMode[] = ["standard", "interceptor", "transmit"];

/** The rivals' tier the first-game preset sets: the gentlest AI. */
export const FIRST_GAME_RIVALS = "decrypto-medium";

export interface DecryptoSetupPrefs {
  mode: SoloMode;
  rivals: string;
  teammate: string | null;
  timerEnabled: boolean;
  language: "en" | "de";
}

const KEY = "decrypto.setup.v1";
const TIERS = new Set(DECRYPTO_AI_MODELS.map((m) => m.id));

export function readSetup(): DecryptoSetupPrefs | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<DecryptoSetupPrefs>;
    return {
      mode: MODES.includes(v.mode as SoloMode) ? (v.mode as SoloMode) : "standard",
      rivals: typeof v.rivals === "string" && TIERS.has(v.rivals) ? v.rivals : "decrypto-expert",
      teammate: typeof v.teammate === "string" && TIERS.has(v.teammate) ? v.teammate : null,
      timerEnabled: v.timerEnabled === true,
      language: v.language === "de" ? "de" : "en",
    };
  } catch {
    return null;
  }
}

export function saveSetup(prefs: DecryptoSetupPrefs): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Private mode: nothing to remember.
  }
}

/** Whether a mode is the 3-player variant (one transmission a round, no clue timer). */
export function isVariantMode(mode: SoloMode): boolean {
  return mode !== "standard";
}

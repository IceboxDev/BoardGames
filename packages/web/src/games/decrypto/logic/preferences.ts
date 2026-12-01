import { DECRYPTO_AI_MODELS } from "@boardgames/core/games/decrypto/ai/models";

// The solo setup, remembered on this device: mode, the rivals' level, the
// teammate's level (null = same as the rivals), the clue timer and the
// language (the keyword deck and the AI's clues).

export type SoloMode = "standard" | "interceptor";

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
      mode: v.mode === "interceptor" ? "interceptor" : "standard",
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

import type { DecryptoLanguage } from "@boardgames/core/games/decrypto/types";

/** The language choice, as the setup screen and the room lobby show it. */
export const DECRYPTO_LANGUAGES: readonly {
  value: DecryptoLanguage;
  label: string;
  title: string;
}[] = [
  { value: "en", label: "English", title: "English keywords; the AI clues in English" },
  { value: "de", label: "Deutsch", title: "German keywords; the AI clues in German" },
];

export function languageLabel(language: DecryptoLanguage): string {
  return language === "de" ? "Deutsch" : "English";
}

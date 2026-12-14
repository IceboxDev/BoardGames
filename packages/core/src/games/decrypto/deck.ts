// The keyword deck as players may consult it. The deck is public — it comes in
// the box, and strong players know it by heart (owner, 2026-12-14) — so every
// field where a person names a keyword (the tiebreak, the pencilled guesses at
// the rival's keywords) may suggest and check deck words. Knowing the deck
// never says WHICH four words the rival holds.

import { keywordForm } from "./rules";
import type { DecryptoLanguage } from "./types";
import { DECRYPTO_WORDS } from "./words";
import { DECRYPTO_WORDS_DE } from "./words-de";

/** The deck a game in `language` deals from. */
export function keywordDeck(language: DecryptoLanguage): readonly string[] {
  return language === "de" ? DECRYPTO_WORDS_DE : DECRYPTO_WORDS;
}

const formIndex = new Map<DecryptoLanguage, Map<string, string>>();

function indexOf(language: DecryptoLanguage): Map<string, string> {
  let index = formIndex.get(language);
  if (!index) {
    index = new Map(keywordDeck(language).map((w) => [keywordForm(w), w]));
    formIndex.set(language, index);
  }
  return index;
}

/**
 * The deck word `text` names under the tiebreak's own matcher (`keywordForm`:
 * case, accents, umlaut spellings and a plural "s" don't matter), or null.
 */
export function deckWordFor(text: string, language: DecryptoLanguage): string | null {
  const form = keywordForm(text);
  if (!form) return null;
  return indexOf(language).get(form) ?? null;
}

/**
 * Deck words for what has been typed so far: words starting with it first,
 * then words containing it, each group in deck order. Empty for blank input
 * or an exact deck word (nothing left to suggest).
 */
export function deckSuggestions(text: string, language: DecryptoLanguage, limit = 6): string[] {
  const typed = keywordForm(text);
  if (!typed) return [];
  const deck = keywordDeck(language);
  const starts: string[] = [];
  const contains: string[] = [];
  for (const word of deck) {
    const form = keywordForm(word);
    if (form === typed) return [];
    if (form.startsWith(typed)) starts.push(word);
    else if (form.includes(typed)) contains.push(word);
  }
  return [...starts, ...contains].slice(0, limit);
}

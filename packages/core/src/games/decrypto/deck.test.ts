import { describe, expect, it } from "vitest";
import { deckSuggestions, deckWordFor, keywordDeck } from "./deck";
import { keywordsNamed } from "./rules";

describe("the keyword deck players may consult", () => {
  it("is the deck the game deals from, per language", () => {
    expect(keywordDeck("en")).toContain("octopus");
    expect(keywordDeck("de")).toContain("Oktopus");
  });

  it("finds the deck word a typed name means, as the tiebreak would score it", () => {
    expect(deckWordFor("OCTOPUS", "en")).toBe("octopus");
    expect(deckWordFor(" octopuses ", "en")).toBeNull();
    expect(deckWordFor("octopus!", "en")).toBe("octopus");
    expect(deckWordFor("octop", "en")).toBeNull();
    expect(deckWordFor("", "en")).toBeNull();
    // German: umlauts and ß may be spelled out.
    const umlaut = keywordDeck("de").find((w) => /[äöüß]/.test(w)) as string;
    const spelled = umlaut
      .replace(/ß/g, "ss")
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .toUpperCase();
    expect(deckWordFor(spelled, "de")).toBe(umlaut);
  });

  it("suggests words starting with what's typed, then containing it", () => {
    const got = deckSuggestions("pan", "en");
    expect(got[0]?.startsWith("pan")).toBe(true);
    expect(got.length).toBeLessThanOrEqual(6);
    for (const w of got) expect(w).toContain("pan");
    expect(deckSuggestions("", "en")).toEqual([]);
    // An exact deck word needs no suggestions.
    expect(deckSuggestions("octopus", "en")).toEqual([]);
  });
});

describe("the tiebreak matcher spells umlauts out", () => {
  it("counts BAER for Bär and Strasse for Straße", () => {
    expect(keywordsNamed(["BAER", "strasse", "", ""], ["Bär", "Straße", "Hund", "Katze"])).toBe(2);
    expect(keywordsNamed(["Bär", "Straße", "", ""], ["Bär", "Straße", "Hund", "Katze"])).toBe(2);
  });
});

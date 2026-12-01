import type { EncryptInput, GuessInput } from "@boardgames/core/games/decrypto/ai/agent";
import { describe, expect, it } from "vitest";
import { encryptUser, guessUser, languageNote } from "./decrypto-prompts";

const encrypt: EncryptInput = {
  model: "decrypto-medium",
  keywords: ["Bär", "Insel", "Kompass", "Nebel"],
  code: [1, 2, 3],
  round: 1,
  ownRevealedClues: [],
  oppRevealedClues: [],
  forbiddenClues: [],
  ownDecodeMistakes: [],
  tokens: {
    own: { interceptions: 0, miscommunications: 0 },
    opp: { interceptions: 0, miscommunications: 0 },
  },
  variant: "standard",
  decoder: null,
  interceptor: null,
};

const guess: GuessInput = {
  model: "decrypto-medium",
  purpose: "intercept",
  keywords: null,
  currentClues: ["Honig", "Strand", "Norden"],
  targetRevealedClues: [],
  pastDecodeMistakes: [],
  round: 2,
};

describe("the Decrypto prompts' language", () => {
  it("tells the model to play in German for a German game, and says nothing for English", () => {
    expect(languageNote("en")).toBeNull();
    expect(languageNote(undefined)).toBeNull();
    expect(encryptUser({ ...encrypt, language: "de" })).toMatch(/^LANGUAGE: .*GERMAN/);
    expect(guessUser({ ...guess, language: "de" })).toMatch(/^LANGUAGE: .*GERMAN/);
    expect(encryptUser(encrypt)).not.toMatch(/LANGUAGE:/);
    expect(guessUser({ ...guess, language: "en" })).not.toMatch(/LANGUAGE:/);
  });
});

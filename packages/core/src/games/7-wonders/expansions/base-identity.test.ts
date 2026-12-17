import { describe, expect, it } from "vitest";
import { IDENTITY_CASES, stateDigest } from "./base-identity";
import fixture from "./base-identity.fixture.json";

/**
 * A game with Leaders, Cities and Armada all off must run exactly as the engine
 * did before they were written: the digests below were recorded from the
 * engine of 2026-12-15, before the expansion code existed.
 */
describe("7 Wonders base game is untouched by the expansions", () => {
  for (const c of IDENTITY_CASES) {
    const name = `${c.playerCount}p seed ${c.seed} ${c.sideMode}${c.edifice ? " + Edifice" : ""}`;
    it(`replays every state of ${name}`, () => {
      const recorded = fixture.find(
        (f) =>
          f.playerCount === c.playerCount &&
          f.seed === c.seed &&
          f.sideMode === c.sideMode &&
          f.edifice === c.edifice,
      );
      expect(recorded).toBeDefined();
      expect(stateDigest(c)).toBe(recorded?.digest);
    });
  }
});

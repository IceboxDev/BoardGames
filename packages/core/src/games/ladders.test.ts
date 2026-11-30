// Every AI ladder reads by position: Easy · Medium · Hard for three AIs,
// Easy · Hard for two, and a game starts on its middle AI (the stronger of
// two, since a two-AI ladder's bottom rung is a random mover). How strong an
// AI really is lives in its description, never in the tier word.

import { describe, expect, it } from "vitest";
import { GAME_MANIFESTS } from "./manifests";

const BY_SIZE: Record<number, readonly string[]> = {
  2: ["Easy", "Hard"],
  3: ["Easy", "Medium", "Hard"],
};

describe("AI ladders", () => {
  for (const m of GAME_MANIFESTS) {
    const ladder = m.strategies;
    if (ladder.length < 2) continue;
    it(`${m.slug}: tiers by position, starting on the middle AI`, () => {
      expect(ladder.map((s) => s.difficulty)).toEqual(BY_SIZE[ladder.length]);
      expect(m.defaultStrategy).toBe(ladder[Math.floor(ladder.length / 2)]?.id);
    });
  }
});

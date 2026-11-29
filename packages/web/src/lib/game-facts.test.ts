import type { BggGame } from "@boardgames/core/bgg";
import { describe, expect, it } from "vitest";
import { gameFactsLine } from "./game-facts";

const bgg = (o: Partial<BggGame>) => o as BggGame;

describe("gameFactsLine", () => {
  it("names the player range and the time", () => {
    expect(gameFactsLine(bgg({ minPlayers: 2, maxPlayers: 8, playingTime: 15 }))).toBe(
      "2–8 players · 15 min",
    );
  });
  it("collapses a fixed count and skips a missing time", () => {
    expect(gameFactsLine(bgg({ minPlayers: 2, maxPlayers: 2, playingTime: 0 }))).toBe("2 players");
  });
  it("reads an open-ended table as N+", () => {
    expect(
      gameFactsLine(
        bgg({ minPlayers: 2, maxPlayers: "infinity" as unknown as number, playingTime: 15 }),
      ),
    ).toBe("2+ players · 15 min");
  });
  it("says nothing without data", () => {
    expect(gameFactsLine(undefined)).toBeUndefined();
    expect(gameFactsLine(bgg({ minPlayers: 0, maxPlayers: 0, playingTime: 0 }))).toBeUndefined();
  });
});

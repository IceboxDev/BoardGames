import { describe, expect, it } from "vitest";
import { BGA_BOARDS, BGA_OPENINGS, bgaElo, boardOfBgaValue, openingOfBgaValue } from "./options";

describe("BGA Connect 4 options", () => {
  it("maps every offered board both ways", () => {
    for (const [id, value] of Object.entries(BGA_BOARDS)) {
      const [cols, rows] = id.split("x").map(Number);
      expect(boardOfBgaValue(value)).toEqual({ cols, rows });
    }
    expect(boardOfBgaValue("67")).toEqual({ cols: 7, rows: 6 });
    expect(boardOfBgaValue("abc")).toBeNull();
  });

  it("maps the opening rules both ways", () => {
    for (const [rule, value] of Object.entries(BGA_OPENINGS)) {
      expect(openingOfBgaValue(value)).toBe(rule);
    }
    expect(openingOfBgaValue("9")).toBeNull();
  });

  it("shows BGA's Elo the way BGA does", () => {
    expect(bgaElo(1562)).toEqual({ elo: 262, level: "Good" });
    expect(bgaElo(1300)).toEqual({ elo: 0, level: "Beginner" });
    expect(bgaElo(1366.4)).toEqual({ elo: 66, level: "Apprentice" });
    expect(bgaElo(1250)).toEqual({ elo: 0, level: "Apprentice" });
    expect(bgaElo(2050)).toEqual({ elo: 750, level: "Master" });
  });
});

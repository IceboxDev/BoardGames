import {
  ARMADA_CARDS,
  ISLANDS,
  SHIPYARDS,
} from "@boardgames/core/games/7-wonders/expansions/armada";
import { CITIES_CARDS } from "@boardgames/core/games/7-wonders/expansions/cities";
import { LEADERS } from "@boardgames/core/games/7-wonders/expansions/leaders";
import { EXPANSION_WONDERS } from "@boardgames/core/games/7-wonders/expansions/wonders";
import { describe, expect, it } from "vitest";
import {
  ARMADA_CELL,
  ARMADA_SHEET,
  CITIES_CELL,
  CITIES_SHEET,
  expansionCardArt,
  expansionWonderBoard,
  ISLAND_CELL,
  ISLANDS_SHEET,
  islandArt,
  LEADER_CELL,
  LEADERS_SHEET,
  leaderArt,
  printedWonderBoard,
  type SpriteSheet,
  sheetGeometry,
  sheetStyle,
  shipyardArt,
} from "./expansion-art";

const SETS: [string, readonly { name: string }[], Readonly<Record<string, number>>, SpriteSheet][] =
  [
    ["leaders", LEADERS, LEADER_CELL, LEADERS_SHEET],
    ["cities", CITIES_CARDS, CITIES_CELL, CITIES_SHEET],
    ["armada", ARMADA_CARDS, ARMADA_CELL, ARMADA_SHEET],
    ["islands", ISLANDS, ISLAND_CELL, ISLANDS_SHEET],
  ];

describe("7 Wonders expansion art", () => {
  it.each(SETS)("every %s entry in core has a cell", (_, defs, map) => {
    const missing = defs.map((d) => d.name).filter((n) => map[n] === undefined);
    expect(missing).toEqual([]);
  });

  it.each(SETS)("%s cells are real names, distinct and inside the sheet", (_, defs, map, sheet) => {
    const names = new Set(defs.map((d) => d.name));
    for (const name of Object.keys(map)) expect(names.has(name), name).toBe(true);
    const cells = Object.values(map);
    expect(new Set(cells).size).toBe(cells.length);
    for (const c of cells) {
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThan(sheet.cols * sheet.rows);
    }
  });

  it("islands keep one row per level", () => {
    for (const island of ISLANDS) {
      const cell = ISLAND_CELL[island.name] ?? -1;
      expect(Math.floor(cell / ISLANDS_SHEET.cols), island.name).toBe(island.level - 1);
    }
  });

  it("looks cards up by name", () => {
    for (const l of LEADERS) expect(leaderArt(l.name)?.sheet).toBe(LEADERS_SHEET);
    for (const c of CITIES_CARDS) expect(expansionCardArt(c.name)?.sheet).toBe(CITIES_SHEET);
    for (const c of ARMADA_CARDS) expect(expansionCardArt(c.name)?.sheet).toBe(ARMADA_SHEET);
    for (const i of ISLANDS) expect(islandArt(i.name)?.sheet).toBe(ISLANDS_SHEET);
    expect(expansionCardArt("Nonexistent")).toBeUndefined();
  });

  it("has every Shipyard board", () => {
    for (const s of SHIPYARDS) expect(shipyardArt(s.id)?.cell).toBe(s.id - 1);
    expect(shipyardArt(0)).toBeUndefined();
    expect(shipyardArt(8)).toBeUndefined();
  });

  it("has a board for both sides of every expansion Wonder", () => {
    for (const w of EXPANSION_WONDERS) {
      for (const side of ["A", "B"] as const) {
        expect(printedWonderBoard(w.id, side), `${w.id} ${side}`).toBeTruthy();
        expect(expansionWonderBoard(w.id, side).url).toBeTruthy();
      }
    }
  });

  it("shows a whole cell at its own aspect, nothing cropped", () => {
    const { placed, x, y } = sheetGeometry(ISLANDS_SHEET, 13);
    expect(placed.left).toBeCloseTo(0, 9);
    expect(placed.top).toBeCloseTo(0, 9);
    expect(x).toBeCloseTo((4 / 8) * 100, 9);
    expect(y).toBeCloseTo((1 / 2) * 100, 9);
    const style = sheetStyle({ sheet: LEADERS_SHEET, cell: 9 });
    expect(style.backgroundPosition).toMatch(/^100% /);
  });
});

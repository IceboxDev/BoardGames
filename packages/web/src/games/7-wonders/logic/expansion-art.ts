import type { ExpansionWonderId } from "@boardgames/core/games/7-wonders/expansions/types";
import type { CardId } from "@boardgames/core/games/7-wonders/types";
import { cardIdName, isLeaderCardId, leaderNameOf } from "@boardgames/core/games/7-wonders/types";
import type { CSSProperties } from "react";
import armadaSheet from "../assets/armada-cards.webp";
import citiesSheet from "../assets/cities-cards.webp";
import islandsSheet from "../assets/islands.webp";
import leadersSheet from "../assets/leaders.webp";
import shipyardsSheet from "../assets/shipyards.webp";
import { artUrl } from "./art";

/**
 * The printed second-edition art of the Leaders, Cities and Armada expansions.
 *
 * Four card sheets at the base sheet's cell (`cards.webp`, 255 × 393, a 65 × 100 mm
 * card), ten to a row, cells in the order of core's lists at the time they were
 * built: `leaders.webp` (55, 10 × 6), `cities-cards.webp` (42, 10 × 5),
 * `armada-cards.webp` (24, 10 × 3). The Armada islands are landscape cards:
 * `islands.webp` holds them at 393 × 255, nine to a row — one row per level
 * (I, II, III). `shipyards.webp` is the seven Shipyard boards side by side,
 * 600 × 1300 each, by id (1–7).
 *
 * Unlike the base sheet, these cells keep the card's PRINTED name on its scroll:
 * draw them as they are, never letter a name over them.
 *
 * The maps are keyed by core's card names and fixed here (not derived from
 * core's order), so a reordered core list never moves the art; the test checks
 * every name in core has a cell. Sources: publisher press-kit files where one
 * exists, else Tabletop Simulator scans colour-matched to those files
 * (`packages/web/art-src/7-wonders-expansions/`).
 */
export interface SpriteSheet {
  url: string;
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
}

export const LEADERS_SHEET: SpriteSheet = {
  url: leadersSheet,
  cols: 10,
  rows: 6,
  cellW: 255,
  cellH: 393,
};
export const CITIES_SHEET: SpriteSheet = {
  url: citiesSheet,
  cols: 10,
  rows: 5,
  cellW: 255,
  cellH: 393,
};
export const ARMADA_SHEET: SpriteSheet = {
  url: armadaSheet,
  cols: 10,
  rows: 3,
  cellW: 255,
  cellH: 393,
};
/** Landscape cells, one row per island level. */
export const ISLANDS_SHEET: SpriteSheet = {
  url: islandsSheet,
  cols: 9,
  rows: 3,
  cellW: 393,
  cellH: 255,
};
/** The seven Shipyard boards, cell `id - 1`. */
export const SHIPYARDS_SHEET: SpriteSheet = {
  url: shipyardsSheet,
  cols: 7,
  rows: 1,
  cellW: 600,
  cellH: 1300,
};

const cells = (names: readonly string[]): Readonly<Record<string, number>> =>
  Object.fromEntries(names.map((n, i) => [n, i]));

export const LEADER_CELL = cells([
  "Alexander",
  "Amytis",
  "Archimedes",
  "Aristotle",
  "Bilkis",
  "Caesar",
  "Cleopatra",
  "Croesus",
  "Euclid",
  "Hammurabi",
  "Hannibal",
  "Hiram",
  "Hypatia",
  "Imhotep",
  "Justinian",
  "Leonidas",
  "Maecenas",
  "Midas",
  "Nebuchadnezzar",
  "Nefertiti",
  "Nero",
  "Pericles",
  "Phidias",
  "Plato",
  "Praxiteles",
  "Ptolemy",
  "Pythagoras",
  "Ramses",
  "Sappho",
  "Solomon",
  "Varro",
  "Vitruvius",
  "Xenophon",
  "Zenobia",
  "Aganice",
  "Agrippina",
  "Berenice",
  "Cornelia",
  "Cynisca",
  "Enheduanna",
  "Eurypyle",
  "Gorgo",
  "Hatshepsut",
  "Makeda",
  "Nitocris",
  "Phryne",
  "Telesilla",
  "Theano",
  "Tomyris",
  "Arsinoe",
  "Aspasia",
  "Caligula",
  "Darius",
  "Diocletian",
  "Octavia",
]);

export const CITIES_CELL = cells([
  "Cells",
  "City Gates",
  "Smuggler's Cache",
  "Residence",
  "Opium Stash",
  "Raider Camp",
  "Hideout",
  "Pigeonhole",
  "Secret Warehouse",
  "Militia",
  "Dive",
  "East Clandestine Wharf",
  "West Clandestine Wharf",
  "Customs",
  "Consulate",
  "Gambling Den",
  "Black Market",
  "Opium Den",
  "Lair",
  "Forging Agency",
  "Architect Firm",
  "Trade Center",
  "Mercenaries",
  "Band of Spies",
  "Tabularium",
  "Raider Fort",
  "Sepulcher",
  "Guardhouse",
  "Brotherhood",
  "Torture Chamber",
  "Cenotaph",
  "Mint",
  "Memorial",
  "Capitol",
  "Embassy",
  "Contingent",
  "Prison",
  "Raider Garrison",
  "Opium Distillery",
  "Chamber of Builders",
  "Slave Market",
  "Secret Network",
]);

export const ARMADA_CELL = cells([
  "Dry Hold",
  "Pirate Hideout",
  "Cabinet of Explorers",
  "Coastal Defenses",
  "Helmsman's Rest",
  "Construction Zone",
  "Eastern Emporium",
  "Pontoon",
  "Fortified Port",
  "Boathouse",
  "Navigation Firm",
  "Pirate's Den",
  "Ship Repair",
  "Cartographers Office",
  "Ballista",
  "Western Emporium",
  "Pier",
  "Naval Headquarters",
  "Harbor Master's Office",
  "Pirate Crew",
  "Coastal Fortifications",
  "Port Customs",
  "Circle of Captains",
  "Nautical Archives",
]);

export const ISLAND_CELL = cells([
  "Amber Island",
  "Foggy Island",
  "Overgrown Island",
  "Lost Island",
  "Whistling Island",
  "Topaz Island",
  "Bronze Island",
  "Inhabited Island",
  "Virgin Island",
  "Ancient Oasis",
  "Abandoned Oasis",
  "Windy Oasis",
  "Iron Oasis",
  "Pirate Oasis",
  "Stormy Oasis",
  "Oasis of Statues",
  "Wonderous Oasis",
  "Forgotten Oasis",
  "Torrential Archipelago",
  "Scarlet Archipelago",
  "Royal Archipelago",
  "Lush Archipelago",
  "Golden Archipelago",
  "Sheltered Archipelago",
  "Rainbow Archipelago",
  "Emerald Archipelago",
  "Breezy Archipelago",
]);

export interface SpriteRef {
  sheet: SpriteSheet;
  cell: number;
}

const ref = (sheet: SpriteSheet, cell: number | undefined): SpriteRef | undefined =>
  cell === undefined ? undefined : { sheet, cell };

export function leaderArt(name: string): SpriteRef | undefined {
  return ref(LEADERS_SHEET, LEADER_CELL[name]);
}

/** An expansion Age card (Cities black card or Armada card) by name. */
export function expansionCardArt(name: string): SpriteRef | undefined {
  return ref(CITIES_SHEET, CITIES_CELL[name]) ?? ref(ARMADA_SHEET, ARMADA_CELL[name]);
}

/** Any card id's printed expansion face: a Leader (`leader:<name>`) or a Cities / Armada card. */
export function cardFaceArt(id: CardId): SpriteRef | undefined {
  return isLeaderCardId(id) ? leaderArt(leaderNameOf(id)) : expansionCardArt(cardIdName(id));
}

export function islandArt(name: string): SpriteRef | undefined {
  return ref(ISLANDS_SHEET, ISLAND_CELL[name]);
}

export function shipyardArt(id: number): SpriteRef | undefined {
  return Number.isInteger(id) && id >= 1 && id <= SHIPYARDS_SHEET.cols
    ? { sheet: SHIPYARDS_SHEET, cell: id - 1 }
    : undefined;
}

/** A rectangle of a cell, in the cell's own pixels. */
export interface CellRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * `card-art`'s `spriteGeometry` for any sheet: fills a box of the given aspect
 * (width / height) with one region of one cell, cropped like `object-fit: cover`
 * and centred, all in percentages.
 */
export function sheetGeometry(
  sheet: SpriteSheet,
  cell: number,
  boxAspect = sheet.cellW / sheet.cellH,
  region: CellRegion = { x: 0, y: 0, w: sheet.cellW, h: sheet.cellH },
) {
  const { cols, rows, cellW, cellH } = sheet;
  const sheetW = cols * cellW;
  const sheetH = rows * cellH;
  const boxW = 1;
  const boxH = 1 / boxAspect;
  const scale = Math.max(boxW / region.w, boxH / region.h);
  const left = (cell % cols) * cellW + region.x;
  const top = Math.floor(cell / cols) * cellH + region.y;
  const offX = -left * scale + (boxW - region.w * scale) / 2;
  const offY = -top * scale + (boxH - region.h * scale) / 2;
  const pct = (off: number, box: number, size: number) =>
    size * scale === box ? 0 : (off / (box - size * scale)) * 100;
  return {
    sizePct: sheetW * scale * 100,
    x: pct(offX, boxW, sheetW),
    y: pct(offY, boxH, sheetH),
    placed: {
      left: offX + left * scale,
      top: offY + top * scale,
      width: region.w * scale,
      height: region.h * scale,
    },
  };
}

/** Background styles drawing one cell (or a region of it) into a box. */
export function sheetStyle(
  { sheet, cell }: SpriteRef,
  boxAspect = sheet.cellW / sheet.cellH,
  region?: CellRegion,
): CSSProperties {
  const { x, y, sizePct } = sheetGeometry(sheet, cell, boxAspect, region);
  return {
    backgroundImage: `url(${sheet.url})`,
    backgroundSize: `${sizePct}% auto`,
    backgroundPosition: `${x}% ${y}%`,
    backgroundRepeat: "no-repeat",
  };
}

const BOARD_URLS = import.meta.glob<string>("../assets/expansion-boards/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

const boardByName = new Map<string, string>();
for (const [path, url] of Object.entries(BOARD_URLS)) {
  boardByName.set(path.slice(path.lastIndexOf("/") + 1).replace(/\.webp$/, ""), url);
}

/** The printed board's shape (≈ 2.035 : 1), the stand-in scans' size. */
export const EXPANSION_BOARD_ASPECT = 1600 / 786;

/**
 * An expansion Wonder's board, side A by day and B by night as printed. The
 * painted panorama (`assets/art/wonder-<id>-<day|night>.webp`, ART-PROMPTS.md
 * batches 16–18) wins once it exists; until then the printed board
 * (`assets/expansion-boards/`, press kit or colour-matched scan) stands in —
 * `painted` tells which, since the printed one carries its own stage plaques.
 */
export function expansionWonderBoard(
  id: ExpansionWonderId,
  side: "A" | "B",
): { url: string; painted: boolean } {
  const name = `wonder-${id}-${side === "A" ? "day" : "night"}`;
  const painted = artUrl(name);
  if (painted) return { url: painted, painted: true };
  const printed = boardByName.get(name);
  if (!printed) throw new Error(`no board art for ${name}`);
  return { url: printed, painted: false };
}

/** The printed stand-in alone, whatever has been painted. */
export function printedWonderBoard(id: ExpansionWonderId, side: "A" | "B"): string | undefined {
  return boardByName.get(`wonder-${id}-${side === "A" ? "day" : "night"}`);
}

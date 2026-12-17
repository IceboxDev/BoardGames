import { EDIFICES } from "@boardgames/core/games/7-wonders/edifice";
import { isExpansionWonder } from "@boardgames/core/games/7-wonders/expansions/defs";
import type { AnyWonderId } from "@boardgames/core/games/7-wonders/types";
import manifest from "../assets/art/manifest.json" with { type: "json" };
import edificeSheet from "../assets/edifice-cards.webp";
import edificeBuiltSheet from "../assets/edifice-cards-built.webp";
import { EDIFICE_SHEET } from "./card-art";
// A cycle (expansion-art reads artUrl), safe: both sides use it only inside functions.
import { expansionWonderBoard } from "./expansion-art";

/**
 * 7 Wonders' painted art (ART-PROMPTS.md): wonder boards by day and night,
 * crests, Age backs, tokens, icons, backdrops
 * and ornaments. `manifest.json` names every image and the size the
 * optimiser (`card-art --game=7-wonders`) shrinks it to; a missing file
 * means that spot draws its drawn fallback.
 */
export type ArtName = keyof typeof manifest;

const ART_URLS = import.meta.glob<string>("../assets/art/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

const urlByName = new Map<string, string>();
for (const [path, url] of Object.entries(ART_URLS)) {
  urlByName.set(path.slice(path.lastIndexOf("/") + 1).replace(/\.webp$/, ""), url);
}

/** The URL of an image, or `undefined` while it has not been generated. */
export function artUrl(name: string): string | undefined {
  return urlByName.get(name);
}

export function missingArt(): ArtName[] {
  return (Object.keys(manifest) as ArtName[]).filter((n) => !urlByName.has(n));
}

/** CSS `url(...)` for a background layer, or `none`. */
export function artBg(name: string): string {
  const url = urlByName.get(name);
  return url ? `url("${url}")` : "none";
}

/** Side A is the wonder by day, side B by night — as on the printed boards. */
export function wonderBoardArt(id: AnyWonderId, side: "A" | "B"): string | undefined {
  // The expansions' boards: the painting once made, else the printed board stands in.
  if (isExpansionWonder(id)) return expansionWonderBoard(id, side).url;
  return urlByName.get(`wonder-${id}-${side === "A" ? "day" : "night"}`);
}

/** A wonder's crest; the expansions' boards have none yet (their drawn medallion stands in). */
export function crestArt(id: AnyWonderId): string | undefined {
  return urlByName.get(`crest-${id}`);
}

export function ageBackArt(age: 1 | 2 | 3): string | undefined {
  return urlByName.get(`back-age-${age}`);
}

/**
 * An Edifice project's printed card: its sheet (the open project, or the
 * finished building) and its cell there, by its place in core's `EDIFICES`.
 */
export function edificeCard(
  name: string,
  built: boolean,
): { url: string; col: number; row: number } {
  const i = EDIFICES.findIndex((e) => e.name === name);
  return {
    url: built ? edificeBuiltSheet : edificeSheet,
    col: i % EDIFICE_SHEET.cols,
    row: Math.floor(i / EDIFICE_SHEET.cols),
  };
}

/**
 * Where each wonder's subject sits in its 21:9 board painting (x, y as a
 * fraction), so a crop to a narrower frame keeps the wonder in view.
 * Day and night share one composition.
 */
export const WONDER_FOCUS: Record<AnyWonderId, { x: number; y: number }> = {
  giza: { x: 0.55, y: 0.45 },
  ephesos: { x: 0.68, y: 0.35 },
  olympia: { x: 0.62, y: 0.45 },
  babylon: { x: 0.45, y: 0.4 },
  alexandria: { x: 0.35, y: 0.4 },
  halikarnassos: { x: 0.32, y: 0.4 },
  rhodes: { x: 0.68, y: 0.35 },
  // The expansions' printed boards centre their wonder.
  roma: { x: 0.5, y: 0.4 },
  "abu-simbel": { x: 0.5, y: 0.4 },
  petra: { x: 0.5, y: 0.4 },
  byzantium: { x: 0.5, y: 0.4 },
  siracusa: { x: 0.5, y: 0.4 },
};

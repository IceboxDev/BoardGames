import type { CharacterId } from "@boardgames/core/games/the-resistance/characters";
import type { PlotCardId } from "@boardgames/core/games/the-resistance/plot-cards";
import manifest from "./assets/art/manifest.json" with { type: "json" };

/**
 * The Resistance's painted parts (ART-PROMPTS.md): the safehouse table and
 * the city, mission and vote pieces, seat rims and tokens, loyalty and
 * character cards, plot cards, phase medallions, scenes and the operatives'
 * portraits. `manifest.json` names every image; a missing file means that
 * spot draws its CSS fallback, so the art can land batch by batch.
 */
export type ArtName = keyof typeof manifest;

const ART_URLS = import.meta.glob<string>("./assets/art/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

const urlByName = new Map<string, string>();
for (const [path, url] of Object.entries(ART_URLS)) {
  urlByName.set(path.slice(path.lastIndexOf("/") + 1).replace(/\.webp$/, ""), url);
}

/** The URL of an image, or `undefined` while it has not been generated. */
export function artUrl(name: ArtName): string | undefined {
  return urlByName.get(name);
}

/** `url(...)` for a CSS background, or `none` while the image is missing. */
export function artBg(name: ArtName): string {
  const url = artUrl(name);
  return url ? `url("${url}")` : "none";
}

/** An operative's portrait by seat name ("Vera" → `operative-vera`), if there is one. */
export function operativeUrl(name: string | undefined): string | undefined {
  if (!name) return undefined;
  const key = `operative-${name.toLowerCase()}`;
  return key in manifest ? artUrl(key as ArtName) : undefined;
}

/** A character's card: a special character's own, else the side's loyalty card. */
export function characterArt(c: CharacterId): ArtName {
  if (c === "resistance") return "role-resistance";
  if (c === "spy") return "role-spy";
  const key = `char-${c}`;
  return (key in manifest ? key : "loyalty-back") as ArtName;
}

export function plotArt(card: PlotCardId): ArtName {
  return `plot-${card}` as ArtName;
}

/**
 * Under the whole board: the city through the rain at the top, fading to dark
 * where the painting shows a table of its own.
 */
export function boardBackdrop(): string {
  return `radial-gradient(ellipse at 50% 45%, rgba(200,155,94,0.10), transparent 60%), linear-gradient(rgba(10,12,16,0.72), rgba(10,12,16,0.97) 42%), ${artBg("backdrop-city")}`;
}

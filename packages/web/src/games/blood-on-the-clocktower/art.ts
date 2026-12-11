import manifest from "./assets/art/manifest.json" with { type: "json" };

/**
 * Blood on the Clocktower's painted parts (ART-PROMPTS.md): the plaza, token
 * rims and shroud, vote markers, phase medallions, announcement scenes,
 * crests and seals, note cards, textures and the AI residents' portraits.
 * `manifest.json` names every image; a missing file means that spot draws its
 * emoji / CSS fallback. The character icons live in `assets/icons/`.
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

/** An AI resident's portrait by seat name ("Ada" → `resident-ada`), if there is one. */
export function residentUrl(name: string | undefined): string | undefined {
  if (!name) return undefined;
  const key = `resident-${name.toLowerCase()}`;
  return key in manifest ? artUrl(key as ArtName) : undefined;
}

/** Under the whole board: the Grimoire's leather, nearly black, with a lamp's warmth at the centre. */
export function boardBackdrop(night: boolean): string {
  const glow = night ? "rgba(88,52,140,0.18)" : "rgba(200,155,94,0.12)";
  return `radial-gradient(ellipse at 50% 45%, ${glow}, transparent 65%), linear-gradient(rgba(9,7,10,0.9), rgba(9,7,10,0.9)), ${artBg("tex-leather")}`;
}

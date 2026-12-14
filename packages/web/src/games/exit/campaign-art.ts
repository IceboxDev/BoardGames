/**
 * Each EXIT box's painting for the box gallery (ART-PROMPTS.md), keyed by the
 * box slug. `manifest.json` lists every box that has a prompt; a missing file
 * means the tile draws its painted stand-in.
 */
const URLS = import.meta.glob<string>("./assets/campaigns/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

const bySlug = new Map<string, string>();
for (const [path, url] of Object.entries(URLS)) {
  bySlug.set(path.slice(path.lastIndexOf("/") + 1).replace(/\.webp$/, ""), url);
}

/** The box's painting, if it has been made. */
export function exitBoxArt(slug: string): string | undefined {
  return bySlug.get(slug);
}

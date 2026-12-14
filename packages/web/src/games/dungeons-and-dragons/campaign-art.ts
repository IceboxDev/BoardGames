/**
 * Each adventure's cover painting for the shelf (ART-PROMPTS.md, "Adventure
 * covers"), keyed by the adventure's pack id. `manifest.json` lists every
 * adventure that has a prompt; a missing file means the shelf draws the
 * tile's painted stand-in, or the art the adventure pipeline uploaded.
 */
const URLS = import.meta.glob<string>("./assets/campaigns/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

const byId = new Map<string, string>();
for (const [path, url] of Object.entries(URLS)) {
  byId.set(path.slice(path.lastIndexOf("/") + 1).replace(/\.webp$/, ""), url);
}

/** The adventure's cover, if it has been painted. */
export function adventureCover(packId: string): string | undefined {
  return byId.get(packId);
}

// Completeness guard for the campaign covers: every box the EXIT gallery
// offers and every D&D cover in the manifest has a prompt in its game's
// ART-PROMPTS.md, and every prompted image is in that game's manifest (the
// file names `card-art` converts); an image whose batch is no longer pending
// must exist as a webp.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import dndManifest from "../../games/dungeons-and-dragons/assets/campaigns/manifest.json" with {
  type: "json",
};
import exitManifest from "../../games/exit/assets/campaigns/manifest.json" with { type: "json" };
import { galleryBoxes } from "../../games/exit/boxes";

const GAMES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "games");

function prompts(game: string) {
  const doc = readFileSync(join(GAMES, game, "ART-PROMPTS.md"), "utf8");
  const files = [...doc.matchAll(/\*\*`([a-z0-9-]+)\.png`\*\*/g)].map((m) => m[1]);
  const pending = new Set(
    doc
      .split(/\n## Batch \d+/)
      .filter((b) => /^[^\n]*— pending/.test(b))
      .flatMap((b) => [...b.matchAll(/\*\*`([a-z0-9-]+)\.png`\*\*/g)].map((m) => m[1])),
  );
  return { files, pending };
}

describe.each([
  ["exit", exitManifest],
  ["dungeons-and-dragons", dndManifest],
] as const)("%s campaign covers", (game, manifest) => {
  const { files, pending } = prompts(game);

  it("prompts each image once, and only the manifest's images", () => {
    expect(new Set(files).size).toBe(files.length);
    expect([...files].sort()).toEqual(Object.keys(manifest).sort());
  });

  it("has a webp for every image whose batch is no longer pending", () => {
    for (const name of files) {
      if (pending.has(name)) continue;
      expect(existsSync(join(GAMES, game, "assets", "campaigns", `${name}.webp`)), name).toBe(true);
    }
  });
});

describe("EXIT box gallery", () => {
  it("has a cover prompt for every box it offers", () => {
    // Pinned to a day, so a box released later doesn't fail the build before its prompt exists.
    const offered = galleryBoxes(new Date("2026-12-14")).map((g) => g.slug);
    expect(offered.sort()).toEqual(Object.keys(exitManifest).sort());
  });
});

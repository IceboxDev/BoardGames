// The card photo archive in `packages/quiz-archive/` matches the bank: every
// printed card in `./content/sources/` has exactly one manifest entry whose
// photo is in the assets bucket, and every manifest entry is a real card.
// The photos are not in git (docs/assets.md): the archive's lockfile
// (`assets.lock.json`, what the bucket holds) must list each one with the
// manifest's sha256 and size. A photo present on this machine is hashed too.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CONTENT = fileURLToPath(new URL("./content/sources/", import.meta.url));
const ARCHIVE = fileURLToPath(new URL("../../../quiz-archive/", import.meta.url));

interface StoredFile {
  file: string;
  originalName: string;
  sha256Original: string;
  sha256Stored: string;
}
interface ManifestCard extends StoredFile {
  card: string;
  bytes: number;
  width: number;
  height: number;
  takenAt: string | null;
  device: string | null;
  rotate: number;
  duplicates: StoredFile[];
}
interface SourceFile {
  source: string;
  cards: { id: string; image: string }[];
}
interface Manifest {
  source: string;
  cards: ManifestCard[];
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

/** The bucket's copy of the archive: path inside quiz-archive/ → sha256 + bytes. */
const locked = (
  readJson(`${ARCHIVE}assets.lock.json`) as {
    files: Record<string, { sha256: string; bytes: number }>;
  }
).files;

const sources = readdirSync(CONTENT)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => readJson(`${CONTENT}${f}`) as SourceFile);

describe("quiz card archive", () => {
  for (const source of sources) {
    describe(source.source, () => {
      const manifestPath = `${ARCHIVE}manifest/${source.source}.json`;
      const manifest = readJson(manifestPath) as Manifest;

      it("has exactly one entry per card, in source order", () => {
        expect(manifest.source).toBe(source.source);
        expect(manifest.cards.map((c) => c.card)).toEqual(source.cards.map((c) => c.id));
        const byId = new Map(source.cards.map((c) => [c.id, c.image]));
        for (const entry of manifest.cards) expect(entry.originalName).toBe(byId.get(entry.card));
      });

      it("points every entry at a photo in the bucket, with the manifest's bytes", () => {
        for (const entry of manifest.cards) {
          expect([0, 90, 180, 270]).toContain(entry.rotate);
          expect(locked[entry.file]?.bytes, entry.file).toBe(entry.bytes);
          for (const f of [entry, ...entry.duplicates]) {
            expect(f.file.startsWith(`photos/${source.source}/${entry.card}.`), f.file).toBe(true);
            expect(locked[f.file]?.sha256, f.file).toBe(f.sha256Stored);
          }
        }
      });

      it("holds photos here (when pulled) whose bytes match the manifest", () => {
        for (const entry of manifest.cards) {
          for (const f of [entry, ...entry.duplicates]) {
            const p = `${ARCHIVE}${f.file}`;
            if (!existsSync(p)) continue; // not pulled on this machine: `pnpm assets pull quiz-archive`
            const sha = createHash("sha256").update(readFileSync(p)).digest("hex");
            expect(sha, f.file).toBe(f.sha256Stored);
          }
        }
      });
    });
  }

  it("has no manifest for a source the bank doesn't have", () => {
    const manifests = readdirSync(`${ARCHIVE}manifest`)
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.replace(/\.json$/, ""))
      .sort();
    expect(manifests).toEqual(sources.map((s) => s.source).sort());
  });
});

// Completeness guard for ART-PROMPTS.md: every image in the manifest has a
// prompt, every prompt is in the manifest, no batch holds more than nine, and
// every image whose batch is no longer pending has its webp.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import manifest from "./assets/art/manifest.json" with { type: "json" };

const HERE = dirname(fileURLToPath(import.meta.url));
const DOC = readFileSync(join(HERE, "ART-PROMPTS.md"), "utf8");
const FILE = /^### `([a-z0-9-]+)\.png`/gm;
const FILES = new Set([...DOC.matchAll(FILE)].map((m) => m[1]));
const BATCHES = DOC.split(/\n## Batch \d+/).slice(1);

/** Files in a batch marked "pending": prompted, not generated yet. */
const PENDING = new Set(
  BATCHES.filter((b) => /^[^\n]*— pending/.test(b)).flatMap((b) =>
    [...b.matchAll(FILE)].map((m) => m[1]),
  ),
);

describe("The Resistance art prompts", () => {
  it("prompts every image in the manifest", () => {
    for (const name of Object.keys(manifest)) expect(FILES).toContain(name);
  });

  it("lists every prompted image in the manifest", () => {
    for (const file of FILES) expect(Object.keys(manifest)).toContain(file);
  });

  it("keeps every batch to nine images", () => {
    expect(BATCHES.length).toBeGreaterThan(0);
    for (const b of BATCHES) expect([...b.matchAll(FILE)].length).toBeLessThanOrEqual(9);
  });

  it("has a webp for every image whose batch is no longer pending", () => {
    for (const name of Object.keys(manifest)) {
      if (PENDING.has(name)) continue;
      expect(existsSync(join(HERE, "assets", "art", `${name}.webp`)), name).toBe(true);
    }
  });
});

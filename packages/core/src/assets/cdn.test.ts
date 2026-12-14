import { describe, expect, it } from "vitest";
import {
  ASSETS_CDN_BASE,
  assetExtension,
  publicBlobKey,
  publicBlobUrl,
  quizArchiveUrl,
} from "./cdn.ts";

const SHA = "a".repeat(64);

describe("assets CDN", () => {
  it("has an https origin without a trailing slash", () => {
    expect(ASSETS_CDN_BASE).toMatch(/^https:\/\/[^/]+$/);
  });

  it("takes the lower-cased extension of the last segment only", () => {
    expect(assetExtension("games/x/assets/rules.PDF")).toBe(".pdf");
    expect(assetExtension("snapshots/abc.txt.gz")).toBe(".gz");
    expect(assetExtension("a.b/README")).toBe("");
    expect(assetExtension(".hidden")).toBe("");
  });

  it("keys a public file by its hash and extension", () => {
    expect(publicBlobKey(SHA, "src/games/go/assets/rules.pdf")).toBe(`public/${SHA}.pdf`);
    expect(publicBlobUrl(SHA, "rules.pdf")).toBe(`${ASSETS_CDN_BASE}/public/${SHA}.pdf`);
    expect(() => publicBlobKey("nope", "rules.pdf")).toThrow(/sha256/);
  });

  it("mirrors the quiz archive path for path, segments encoded", () => {
    expect(quizArchiveUrl("photos/quiztopia/c001.jpg")).toBe(
      `${ASSETS_CDN_BASE}/quiz-archive/photos/quiztopia/c001.jpg`,
    );
    expect(quizArchiveUrl("photos/a b/c#1.jpg")).toBe(
      `${ASSETS_CDN_BASE}/quiz-archive/photos/a%20b/c%231.jpg`,
    );
    expect(() => quizArchiveUrl("photos/../../secret")).toThrow(/archive path/);
  });
});

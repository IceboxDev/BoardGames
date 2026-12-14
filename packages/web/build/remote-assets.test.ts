import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { describe, expect, it } from "vitest";
import { ASSETS_CDN_BASE } from "../../core/src/assets/cdn.ts";
import { remoteAssets } from "./remote-assets.ts";

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const lock = JSON.parse(readFileSync(join(WEB, "assets.lock.json"), "utf8")) as {
  files: Record<string, { sha256: string; bytes: number }>;
};

type Resolve = (this: unknown, source: string, importer?: string) => string | null;
type Load = (this: unknown, id: string) => string | null;

function harness() {
  const plugin = remoteAssets() as Plugin & { resolveId: Resolve; load: Load };
  const warnings: string[] = [];
  const ctx = {
    error(msg: string): never {
      throw new Error(msg);
    },
    warn(msg: string) {
      warnings.push(msg);
    },
  };
  return {
    resolve: (source: string, importer: string) => plugin.resolveId.call(ctx, source, importer),
    load: (id: string) => plugin.load.call(ctx, id),
    warnings,
  };
}

const goIndex = join(WEB, "src/games/go/index.ts");

describe("remote-assets plugin", () => {
  it("links a locked rulebook from the CDN by its hash", () => {
    const h = harness();
    const id = h.resolve("./assets/rules.pdf", goIndex);
    const { sha256 } = lock.files["src/games/go/assets/rules.pdf"];
    expect(id).toBe(`\0remote-asset:${ASSETS_CDN_BASE}/public/${sha256}.pdf`);
    expect(h.load(id as string)).toBe(
      `export default ${JSON.stringify(`${ASSETS_CDN_BASE}/public/${sha256}.pdf`)};`,
    );
  });

  it("resolves the same file from a deeper importer and through a query", () => {
    const h = harness();
    const deep = join(WEB, "src/games/decrypto/components/desk/Rails.tsx");
    expect(h.resolve("../../assets/rules.pdf", deep)).toBe(
      `\0remote-asset:${ASSETS_CDN_BASE}/public/${lock.files["src/games/decrypto/assets/rules.pdf"].sha256}.pdf`,
    );
    expect(h.resolve("./assets/rules.pdf?url", goIndex)).toMatch(/^\0remote-asset:/);
  });

  it("fails the build for a PDF the lockfile doesn't have", () => {
    expect(() => harness().resolve("./assets/not-pushed.pdf", goIndex)).toThrow(
      /pnpm assets push web/,
    );
  });

  it("fails the build for a game PNG import (the board imports the webp)", () => {
    expect(() =>
      harness().resolve("./assets/cards/sashimi.png", join(WEB, "src/games/sushi-go/index.ts")),
    ).toThrow(/import the \.webp/);
  });

  it("leaves everything else to Vite", () => {
    const h = harness();
    expect(
      h.resolve("./assets/cards/sashimi.webp", join(WEB, "src/games/sushi-go/index.ts")),
    ).toBeNull();
    expect(h.resolve("react", goIndex)).toBeNull();
    expect(h.resolve("./elsewhere.pdf", join(WEB, "src/lib/x.ts"))).toBeNull();
    expect(h.load("/some/module.ts")).toBeNull();
  });
});

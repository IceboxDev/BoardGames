/**
 * Serves the games' rulebook PDFs from the assets CDN instead of bundling
 * them. Call sites stay plain imports:
 *
 *   import rulesUrl from "./assets/rules.pdf";   // → "https://<cdn>/public/<sha256>.pdf"
 *
 * The file itself is git-ignored and may be absent (Vercel, CI): the URL comes
 * from packages/web/assets.lock.json, which `pnpm assets push web` writes only
 * once the bucket holds the bytes. A PDF missing from the lockfile fails the
 * build rather than shipping a dead link. A game PNG import fails too: PNGs in
 * src/games are originals — the board imports the webp beside it
 * (`pnpm --filter @boardgames/web game-images`). docs/assets.md.
 */
import { existsSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Plugin } from "vite";
import { areaByName } from "../../../scripts/assets/areas.ts";
import { type Lock, lockPath, ROOT, readLock } from "../../../scripts/assets/lock.ts";
import { assetExtension, publicBlobUrl } from "../../core/src/assets/cdn.ts";

const PREFIX = "\0remote-asset:";

export function remoteAssets(): Plugin {
  const area = areaByName("web");
  const webRoot = join(ROOT, area.root);
  let cached: { mtimeMs: number; lock: Lock } | null = null;
  const lock = (): Lock => {
    const p = lockPath(area);
    const mtimeMs = existsSync(p) ? statSync(p).mtimeMs : 0;
    if (!cached || cached.mtimeMs !== mtimeMs) cached = { mtimeMs, lock: readLock(area) };
    return cached.lock;
  };

  return {
    name: "boardgames:remote-assets",
    enforce: "pre",
    resolveId(source, importer) {
      if (!importer || source.startsWith("\0")) return null;
      const path = source.split("?")[0];
      const ext = assetExtension(path);
      if (ext !== ".pdf" && ext !== ".png") return null;
      if (!path.startsWith(".") && !isAbsolute(path)) return null;
      const abs = isAbsolute(path) ? path : resolve(dirname(importer.split("?")[0]), path);
      const rel = relative(webRoot, abs).split(sep).join("/");
      if (rel.startsWith("..") || !area.includes(rel)) return null;

      if (ext === ".png") {
        this.error(
          `${rel}: PNGs in src/games are originals kept in the assets bucket — import the .webp ` +
            "beside it (pnpm --filter @boardgames/web game-images)",
        );
      }
      const entry = lock().files[rel];
      if (!entry) {
        this.error(`${rel} is not in ${area.lock} — run \`pnpm assets push web\` (docs/assets.md)`);
      }
      if (existsSync(abs) && statSync(abs).size !== entry.bytes) {
        this.warn(
          `${rel} differs from its lockfile entry: the build links the pushed copy — run \`pnpm assets push web\``,
        );
      }
      return `${PREFIX}${publicBlobUrl(entry.sha256, rel)}`;
    },
    load(id) {
      if (!id.startsWith(PREFIX)) return null;
      return `export default ${JSON.stringify(id.slice(PREFIX.length))};`;
    },
  };
}

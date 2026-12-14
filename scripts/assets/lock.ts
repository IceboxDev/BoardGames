/**
 * An area's lockfile: which files the bucket holds for it, by path, with the
 * bytes' sha256 and size. Tracked in git; the files themselves are not.
 *
 *   { "schemaVersion": 1, "area": "web",
 *     "files": { "src/games/go/assets/rules.pdf": { "sha256": "…", "bytes": 123 } } }
 *
 * Paths are relative to the area's root, forward slashes, sorted, so a diff
 * shows exactly what was added or replaced. Hand-validated (no zod) because
 * the web build's Vite config imports it.
 */
import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assetExtension } from "../../packages/core/src/assets/cdn.ts";
import type { AssetArea } from "./areas.ts";

/** The repo root (no `new URL()`: under jsdom the global URL is not Node's). */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export interface LockEntry {
  sha256: string;
  bytes: number;
}
export interface Lock {
  schemaVersion: 1;
  area: string;
  files: Record<string, LockEntry>;
}

const SHA256 = /^[0-9a-f]{64}$/;

export function isSafeRel(rel: string): boolean {
  return rel.length > 0 && !rel.startsWith("/") && !rel.includes("\\") && !rel.split("/").includes("..");
}

/** Parse a lockfile's text; throws with the first problem. */
export function parseLock(text: string, area: string): Lock {
  const raw: unknown = JSON.parse(text);
  if (typeof raw !== "object" || raw === null) throw new Error("lock: not an object");
  const o = raw as Record<string, unknown>;
  if (o.schemaVersion !== 1) throw new Error("lock: schemaVersion must be 1");
  if (o.area !== area) throw new Error(`lock: area is ${String(o.area)}, expected ${area}`);
  if (typeof o.files !== "object" || o.files === null) throw new Error("lock: files missing");
  const files: Record<string, LockEntry> = {};
  for (const [rel, e] of Object.entries(o.files as Record<string, unknown>)) {
    if (!isSafeRel(rel)) throw new Error(`lock: bad path ${rel}`);
    const entry = e as Record<string, unknown>;
    if (typeof entry?.sha256 !== "string" || !SHA256.test(entry.sha256)) {
      throw new Error(`lock: ${rel}: bad sha256`);
    }
    if (typeof entry.bytes !== "number" || !Number.isInteger(entry.bytes) || entry.bytes < 0) {
      throw new Error(`lock: ${rel}: bad bytes`);
    }
    files[rel] = { sha256: entry.sha256, bytes: entry.bytes };
  }
  return { schemaVersion: 1, area, files };
}

export function lockPath(area: AssetArea): string {
  return join(ROOT, area.lock);
}

/** The area's lockfile, or an empty one when it doesn't exist yet. */
export function readLock(area: AssetArea): Lock {
  const p = lockPath(area);
  if (!existsSync(p)) return { schemaVersion: 1, area: area.name, files: {} };
  return parseLock(readFileSync(p, "utf8"), area.name);
}

export function serializeLock(lock: Lock): string {
  const files: Record<string, LockEntry> = {};
  for (const rel of Object.keys(lock.files).sort()) {
    const e = lock.files[rel];
    files[rel] = { sha256: e.sha256, bytes: e.bytes };
  }
  return `${JSON.stringify({ schemaVersion: 1, area: lock.area, files }, null, 2)}\n`;
}

export function writeLock(area: AssetArea, lock: Lock): void {
  const p = lockPath(area);
  const tmp = `${p}.tmp`;
  writeFileSync(tmp, serializeLock(lock));
  renameSync(tmp, p);
}

/** The bucket key of one file of an area. */
export function keyOf(area: AssetArea, rel: string, entry: LockEntry): string {
  if (area.keying === "path") return `${area.prefix}${rel}`;
  return `${area.prefix}${entry.sha256}${assetExtension(rel)}`;
}

// ── Hashing, with a local cache keyed by (size, mtime) ─────────────────

const HASH_CACHE = join(ROOT, "scratch", "cache", "assets-hashes.json");
type HashCache = Record<string, { size: number; mtimeMs: number; sha256: string }>;
let cache: HashCache | null = null;
let cacheDirty = false;

function loadCache(): HashCache {
  if (cache) return cache;
  try {
    cache = JSON.parse(readFileSync(HASH_CACHE, "utf8")) as HashCache;
  } catch {
    cache = {};
  }
  return cache;
}

export function saveHashCache(): void {
  if (!cache || !cacheDirty) return;
  mkdirSync(dirname(HASH_CACHE), { recursive: true });
  writeFileSync(HASH_CACHE, JSON.stringify(cache));
  cacheDirty = false;
}

export function sha256File(abs: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(abs)
      .on("data", (d) => h.update(d))
      .on("error", reject)
      .on("end", () => resolve(h.digest("hex")));
  });
}

/** sha256 + size of a local file, from the cache when its size and mtime are unchanged. */
export async function hashLocal(abs: string, fresh = false): Promise<LockEntry> {
  const st = statSync(abs);
  const c = loadCache();
  const hit = c[abs];
  if (!fresh && hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs) {
    return { sha256: hit.sha256, bytes: st.size };
  }
  const sha256 = await sha256File(abs);
  c[abs] = { size: st.size, mtimeMs: st.mtimeMs, sha256 };
  cacheDirty = true;
  return { sha256, bytes: st.size };
}

/** Run `fn` over `items`, at most `limit` at once. */
export async function pool<T, R>(items: readonly T[], limit: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

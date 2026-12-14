/**
 * The areas of large files that live in the assets bucket instead of git.
 *
 * Each area is a folder of the repo whose matching files are git-ignored and
 * indexed by a tracked lockfile (path → sha256 + bytes). `pnpm assets push`
 * uploads them, `pnpm assets pull` restores them on a fresh clone. Layout,
 * rules and the reasons: docs/assets.md.
 *
 * Bucket keys:
 * - `content` keying: `<prefix><sha256><ext>` — a changed file is a new key,
 *   so a key is immutable and a lockfile pins exact bytes.
 * - `path` keying: `<prefix><path>` — the file's own path, for files whose
 *   paths are their identity and which never change (the quiz archive).
 *
 * Browser-free: imported by the CLI, the lint policy and the web build's
 * Vite plugin (packages/web/build/remote-assets.ts).
 */
import { PUBLIC_BLOB_PREFIX, QUIZ_ARCHIVE_PREFIX } from "../../packages/core/src/assets/cdn.ts";

export const BUCKET = "icebox-boardgames-assets";
export const REGION = "eu-north-1";
/** The AWS CLI profile that may write the bucket (account 825651620851). */
export const PROFILE = "boardgames-research";

export type AreaName = "web" | "art-src" | "quiz-archive";

export interface AssetArea {
  name: AreaName;
  /** What lives here, for `pnpm assets status`. */
  description: string;
  /** The folder, repo-relative, forward slashes. */
  root: string;
  /** The tracked lockfile, repo-relative. */
  lock: string;
  keying: "content" | "path";
  /** Bucket key prefix (ends in `/`). */
  prefix: string;
  /** Served by the CDN (bucket policy). A public area pulls over HTTPS without credentials. */
  public: boolean;
  /** Cache-Control the objects are uploaded with. */
  cacheControl?: string;
  /**
   * Which files under `root` belong to the area — a path relative to `root`.
   * They must be git-ignored, except those `alsoTracked` keeps in git.
   */
  includes(rel: string): boolean;
  /** Files of the area that stay tracked in git as well (mirrored, not moved). */
  alsoTracked?(rel: string): boolean;
  /** A file present locally but missing from the lockfile fails `pnpm lint` (else it warns). */
  strict: boolean;
}

const ext = (rel: string) => rel.slice(rel.lastIndexOf(".")).toLowerCase();

export const AREAS: readonly AssetArea[] = [
  {
    name: "web",
    description: "rulebook PDFs the bundle links, and the full-size PNG originals of shipped webp art",
    root: "packages/web",
    lock: "packages/web/assets.lock.json",
    keying: "content",
    prefix: PUBLIC_BLOB_PREFIX,
    public: true,
    cacheControl: "public, max-age=31536000, immutable",
    // Only the games' assets: a stray screenshot elsewhere in src/ (one with a
    // member's name in it) must never land in a public bucket.
    includes: (rel) => rel.startsWith("src/games/") && (ext(rel) === ".pdf" || ext(rel) === ".png"),
    strict: true,
  },
  {
    name: "quiz-archive",
    description: "the quiz card archive's photos, page snapshots and research-report PDFs",
    root: "packages/quiz-archive",
    lock: "packages/quiz-archive/assets.lock.json",
    keying: "path",
    prefix: QUIZ_ARCHIVE_PREFIX,
    public: true,
    cacheControl: "public, max-age=86400",
    includes: (rel) =>
      rel.startsWith("photos/") ||
      rel.startsWith("snapshots/") ||
      (rel.startsWith("research-reports/") && ext(rel) === ".pdf"),
    // Research reports stay in git LFS too: the evidence ledger cites them by
    // GitHub's LFS media URL (scripts/quiz/lib/research-report-io.ts), and
    // that URL serves LFS objects only. docs/assets.md "The one LFS exception".
    alsoTracked: (rel) => rel.startsWith("research-reports/"),
    strict: true,
  },
  {
    name: "art-src",
    description: "raw generated art (private: never served)",
    root: "packages/web/art-src",
    lock: "packages/web/art-src.lock.json",
    keying: "content",
    prefix: "private/art-src/",
    public: false,
    includes: () => true,
    strict: false,
  },
];

export function areaByName(name: string): AssetArea {
  const a = AREAS.find((x) => x.name === name);
  if (!a) throw new Error(`unknown area "${name}" (one of: ${AREAS.map((x) => x.name).join(", ")})`);
  return a;
}

/** Content types by extension, set explicitly on upload (never guessed). */
export const CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gz": "application/gzip",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
};

export function contentTypeOf(rel: string): string {
  return CONTENT_TYPES[ext(rel)] ?? "application/octet-stream";
}

/**
 * Tracked files over this size fail `pnpm lint` unless listed in
 * scripts/assets/large-files.json: binaries belong in the bucket.
 */
export const TRACKED_MAX_BYTES = 1024 * 1024;

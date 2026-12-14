// Where the site's large files are served from: the assets bucket
// (`icebox-boardgames-assets`, eu-north-1, private + versioned) behind one
// CloudFront distribution. Git holds none of these bytes — only lockfiles
// (`assets.lock.json`, path → sha256 + size) and `pnpm assets` moves them
// (scripts/assets/, docs/assets.md).
//
// The distribution can read two prefixes only (bucket policy):
// - `public/<sha256>.<ext>` — content-addressed files the web bundle links
//   (rulebook PDFs), served `immutable`: a changed file is a new key.
// - `quiz-archive/<path>` — the quiz card archive mirrored path for path
//   (card photos, page snapshots): its files are byte-exact originals that
//   never change, and their paths are what the archive's manifests name.
// Everything else (`private/…`: art originals) is never served.
//
// Browser-safe: no node imports.

/** The CloudFront origin, no trailing slash. */
export const ASSETS_CDN_BASE = "https://de53zbfy39ums.cloudfront.net";

/** Bucket prefix of the content-addressed public files. */
export const PUBLIC_BLOB_PREFIX = "public/";
/** Bucket prefix of the quiz archive mirror. */
export const QUIZ_ARCHIVE_PREFIX = "quiz-archive/";

const SHA256 = /^[0-9a-f]{64}$/;

/** `.pdf` from `games/x/assets/rules.pdf`; "" when the name has none. */
export function assetExtension(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "";
}

/** The bucket key of a content-addressed public file. */
export function publicBlobKey(sha256: string, path: string): string {
  if (!SHA256.test(sha256)) throw new Error(`not a sha256: ${sha256}`);
  return `${PUBLIC_BLOB_PREFIX}${sha256}${assetExtension(path)}`;
}

/** The public URL of a content-addressed file (`path` only gives the extension). */
export function publicBlobUrl(sha256: string, path: string): string {
  return `${ASSETS_CDN_BASE}/${publicBlobKey(sha256, path)}`;
}

/**
 * The public URL of a quiz archive file, by its path inside
 * `packages/quiz-archive/` (`photos/quiztopia/c001.jpg`). Each segment is
 * URL-encoded; the key in the bucket is the raw path.
 */
export function quizArchiveUrl(file: string): string {
  const path = file.replace(/^\/+/, "");
  if (path.split("/").includes("..")) throw new Error(`not an archive path: ${file}`);
  return `${ASSETS_CDN_BASE}/${QUIZ_ARCHIVE_PREFIX}${path.split("/").map(encodeURIComponent).join("/")}`;
}

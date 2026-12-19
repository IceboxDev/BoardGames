/**
 * Where AI research lives on disk (Node only: benches, collectors, trainers, never the app).
 *
 * research/<game>/
 *   NOTES.md        the research log (tracked)
 *   runs/           launch scripts and bench summaries (tracked, small text)
 *   data/           datasets, nets, raw game records (git-ignored; the private bucket holds the
 *                   canonical copy, research/<game>/datasets.json indexes it — `pnpm research`)
 *
 * Rebuildable caches are not research: they go under scratch/cache/<game>/.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The repository root (this file is packages/core/src/lib/research.ts). */
export const REPO_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

/** Every game with a research folder: its catalog slug. */
export type ResearchGame =
  | "7-wonders"
  | "blood-on-the-clocktower"
  | "codenames"
  | "decrypto"
  | "dungeons-and-dragons"
  | "senso-battle-for-japan"
  | "the-hunger"
  | "the-resistance";

/** research/<game>/data/…: bulk research output (git-ignored, pushed to the bucket). */
export function researchData(game: ResearchGame, ...parts: string[]): string {
  return join(REPO_ROOT, "research", game, "data", ...parts);
}

/** research/<game>/runs/…: small text results that are tracked in git. */
export function researchRuns(game: ResearchGame, ...parts: string[]): string {
  return join(REPO_ROOT, "research", game, "runs", ...parts);
}

/** scratch/cache/<game>/…: rebuildable caches (never research, never pushed). */
export function scratchCache(game: ResearchGame, ...parts: string[]): string {
  return join(REPO_ROOT, "scratch", "cache", game, ...parts);
}

/** The code a result was made with: `<short sha>` plus `+dirty` when the tree had local changes. */
export function gitStamp(): string {
  try {
    const sha = execFileSync("git", ["rev-parse", "--short=12", "HEAD"], { cwd: REPO_ROOT })
      .toString()
      .trim();
    const dirty = execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], {
      cwd: REPO_ROOT,
    })
      .toString()
      .trim();
    return dirty ? `${sha}+dirty` : sha;
  } catch {
    return "unknown";
  }
}

/**
 * One comment line for a generated weights file: the code it was made with and every input by
 * repo path and sha256 prefix, so the file can be traced to the datasets in research/<game>/datasets.json.
 */
export function provenanceComment(inputs: readonly string[]): string {
  const parts = inputs.map((p) => {
    const abs = resolve(p);
    const sha = createHash("sha256").update(readFileSync(abs)).digest("hex").slice(0, 12);
    return `${relative(REPO_ROOT, abs)}@${sha}`;
  });
  return `// Provenance: git ${gitStamp()} · inputs ${parts.join(", ") || "none"}`;
}

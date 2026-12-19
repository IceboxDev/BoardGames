/**
 * research/<game>/datasets.json: the tracked index of a game's bulk research data.
 *
 * The data itself (datasets, nets, raw game records, production exports) lives in
 * research/<game>/data/ (git-ignored) and in the private bucket named by research/research.json.
 * This file says what exists, how big it is and what each file's bytes are (sha256), so a
 * clone without the data can still see it, fetch it (`pnpm research pull`) and prove it intact.
 *
 * `files` is generated (`pnpm research index`); `datasets` is written by hand and survives
 * every index: one entry per meaningful folder or file, saying what it is and what made it.
 *
 * A list too long for one tracked file (thousands of files: 7 Wonders' VM mirror) is written
 * as shards, research/<game>/datasets/files-NN.json (`FileShardSchema`), each under
 * TRACKED_MAX_BYTES; datasets.json then names them in `fileShards` and keeps `files` empty.
 * Readers see one `files` list either way (`readManifest` in cli.ts joins the shards).
 */
import { z } from "zod";

export const RESEARCH_GAMES = [
  "7-wonders",
  "blood-on-the-clocktower",
  "codenames",
  "decrypto",
  "dungeons-and-dragons",
  "senso-battle-for-japan",
  "the-hunger",
  "the-resistance",
] as const;
export type ResearchGame = (typeof RESEARCH_GAMES)[number];

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);
/** A path inside research/<game>/data/, forward slashes, no `..`. */
const DataPath = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith("/") && !p.split("/").includes(".."), "relative path inside data/");

export const DataFileSchema = z.strictObject({
  path: DataPath,
  bytes: z.number().int().nonnegative(),
  sha256: Sha256,
});
export type DataFile = z.infer<typeof DataFileSchema>;

export const DatasetSchema = z.strictObject({
  /** A folder or file inside data/ (a folder covers everything under it). */
  path: DataPath,
  description: z.string().min(1),
  /** The command or script that made it, as exactly as known. */
  producer: z.string().optional(),
  /** Code it was made with: a git commit, a VM build tree (e.g. `b39`), or a note. */
  code: z.string().optional(),
  /** Holds production or personal data: never leaves the private bucket. */
  private: z.boolean().optional(),
});
export type Dataset = z.infer<typeof DatasetSchema>;

export const ManifestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  game: z.enum(RESEARCH_GAMES),
  /** Where the canonical copy lives: s3://<bucket>/<game>/data/. */
  remote: z.string(),
  totals: z.strictObject({ files: z.number().int(), bytes: z.number().int() }),
  datasets: z.array(DatasetSchema),
  files: z.array(DataFileSchema),
  /** The file list's shards, relative to research/<game>/, in path order (absent = all in `files`). */
  fileShards: z.array(z.string().regex(/^datasets\/files-\d{2}\.json$/)).optional(),
});
export type Manifest = z.infer<typeof ManifestSchema>;

/** One shard of a long file list. */
export const FileShardSchema = z.strictObject({
  schemaVersion: z.literal(1),
  game: z.enum(RESEARCH_GAMES),
  files: z.array(DataFileSchema),
});

/** A shard's budget: well under TRACKED_MAX_BYTES, so a shard never trips the policy. */
export const SHARD_MAX_BYTES = 800_000;

export const ConfigSchema = z.strictObject({
  bucket: z.string().min(3),
  region: z.string(),
  profile: z.string(),
});
export type Config = z.infer<typeof ConfigSchema>;

/** Tracked research files must be small text; anything else belongs in data/. */
export const TRACKED_MAX_BYTES = 1_000_000;
export const DATA_ONLY_EXTENSIONS = [
  ".bin",
  ".jsonl",
  ".pol",
  ".pt",
  ".npz",
  ".npy",
  ".tar",
  ".gz",
  ".zst",
  ".zip",
] as const;

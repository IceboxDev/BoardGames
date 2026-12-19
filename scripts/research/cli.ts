/**
 * pnpm research <command> [game|all] — the research folders' data index and private bucket.
 *
 *   index  [game|all]          hash research/<game>/data/ into research/<game>/datasets.json
 *   verify [game|all]          local data/ matches the manifest byte for byte (sha256)
 *   push   [game|all]          upload data/ to the bucket, then check the bucket against the manifest
 *   pull   <game> [path]      download data/ (or one folder/file of it) and verify it
 *   remote [game|all]          check the bucket alone against the manifest (sizes)
 *   status                     one line per game: notes, files, bytes, what is here locally
 *   policy                     fast check for `pnpm lint`: tracked research files are small text,
 *                              every manifest parses, every dataset entry points at data
 *
 * Layout and rules: research/README.md. Bucket settings: research/research.json.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ConfigSchema,
  DATA_ONLY_EXTENSIONS,
  type DataFile,
  FileShardSchema,
  type Manifest,
  ManifestSchema,
  RESEARCH_GAMES,
  type ResearchGame,
  SHARD_MAX_BYTES,
  TRACKED_MAX_BYTES,
} from "./manifest.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const RESEARCH = join(ROOT, "research");
/** Local hash cache (machine-specific mtimes never enter the tracked manifest). */
const HASH_CACHE = join(ROOT, "scratch", "cache", "research-hashes.json");

const config = () => ConfigSchema.parse(JSON.parse(readFileSync(join(RESEARCH, "research.json"), "utf8")));
const dataDir = (g: ResearchGame) => join(RESEARCH, g, "data");
const manifestPath = (g: ResearchGame) => join(RESEARCH, g, "datasets.json");
const remoteOf = (g: ResearchGame) => `s3://${config().bucket}/${g}/data/`;

function readManifest(g: ResearchGame): Manifest | null {
  const p = manifestPath(g);
  if (!existsSync(p)) return null;
  const m = ManifestSchema.parse(JSON.parse(readFileSync(p, "utf8")));
  if (!m.fileShards?.length) return m;
  // A long list is kept in shards: join them back into one list.
  const files = m.fileShards.flatMap((shard) => {
    const s = FileShardSchema.parse(JSON.parse(readFileSync(join(RESEARCH, g, shard), "utf8")));
    if (s.game !== g) throw new Error(`research/${g}/${shard}: game is "${s.game}"`);
    return s.files;
  });
  return { ...m, files };
}

/** `[\n    item,\n    item\n  ]`: one item per line keeps diffs readable at thousands of files. */
const listLines = (items: readonly unknown[]) =>
  items.length ? `[\n${items.map((x) => `    ${JSON.stringify(x)}`).join(",\n")}\n  ]` : "[]";

/** The file list cut into consecutive shards, each under SHARD_MAX_BYTES as written. */
function shardFiles(files: readonly DataFile[]): DataFile[][] {
  const shards: DataFile[][] = [];
  let current: DataFile[] = [];
  let bytes = 0;
  for (const f of files) {
    const line = JSON.stringify(f).length + 6;
    if (current.length && bytes + line > SHARD_MAX_BYTES - 200) {
      shards.push(current);
      current = [];
      bytes = 0;
    }
    current.push(f);
    bytes += line;
  }
  if (current.length) shards.push(current);
  return shards;
}

function writeManifest(m: Manifest) {
  const dir = join(RESEARCH, m.game);
  const oneFile = listLines(m.files).length <= SHARD_MAX_BYTES;
  const shards = oneFile ? [] : shardFiles(m.files);
  const names = shards.map((_, i) => `datasets/files-${String(i + 1).padStart(2, "0")}.json`);
  // Shards from an earlier, longer list go: the new list is complete without them.
  const shardDir = join(dir, "datasets");
  if (existsSync(shardDir)) {
    for (const f of readdirSync(shardDir)) {
      if (/^files-\d{2}\.json$/.test(f) && !names.includes(`datasets/${f}`)) rmSync(join(shardDir, f));
    }
  }
  if (shards.length) mkdirSync(shardDir, { recursive: true });
  shards.forEach((files, i) => {
    const text = [
      "{",
      `  "schemaVersion": 1,`,
      `  "game": ${JSON.stringify(m.game)},`,
      `  "files": ${listLines(files)}`,
      "}",
      "",
    ].join("\n");
    writeFileSync(join(dir, names[i]), text);
  });
  const lines = [
    "{",
    `  "schemaVersion": ${m.schemaVersion},`,
    `  "game": ${JSON.stringify(m.game)},`,
    `  "remote": ${JSON.stringify(m.remote)},`,
    `  "totals": ${JSON.stringify(m.totals)},`,
    `  "datasets": ${listLines(m.datasets)},`,
    ...(shards.length ? [`  "fileShards": ${listLines(names)},`] : []),
    `  "files": ${oneFile ? listLines(m.files) : "[]"}`,
    "}",
    "",
  ];
  writeFileSync(manifestPath(m.game), lines.join("\n"));
}

/** Every file under `dir`, as forward-slash paths relative to it, sorted. */
function walk(dir: string): string[] {
  const out: string[] = [];
  const rec = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) rec(p);
      else if (e.isFile()) {
        // rsync's in-flight temp files (".name.XXXXXX") are never data.
        if (/^\..+\.[A-Za-z0-9]{6}$/.test(e.name)) continue;
        out.push(relative(dir, p).split(sep).join("/"));
      }
    }
  };
  if (existsSync(dir)) rec(dir);
  return out.sort();
}

function sha256(file: string): Promise<string> {
  return new Promise((ok, fail) => {
    const h = createHash("sha256");
    createReadStream(file)
      .on("data", (b) => h.update(b))
      .on("error", fail)
      .on("end", () => ok(h.digest("hex")));
  });
}

type HashCache = Record<string, { bytes: number; mtimeMs: number; sha256: string }>;
function loadCache(): HashCache {
  try {
    return JSON.parse(readFileSync(HASH_CACHE, "utf8")) as HashCache;
  } catch {
    return {};
  }
}
function saveCache(c: HashCache) {
  mkdirSync(dirname(HASH_CACHE), { recursive: true });
  writeFileSync(HASH_CACHE, JSON.stringify(c));
}

/** Hash every local data file (cached by size + mtime). */
async function hashLocal(g: ResearchGame, cache: HashCache): Promise<DataFile[]> {
  const dir = dataDir(g);
  const files: DataFile[] = [];
  let done = 0;
  const all = walk(dir);
  for (const path of all) {
    const abs = join(dir, path);
    const st = statSync(abs);
    const key = `${g}/${path}`;
    const hit = cache[key];
    const digest =
      hit && hit.bytes === st.size && hit.mtimeMs === st.mtimeMs ? hit.sha256 : await sha256(abs);
    cache[key] = { bytes: st.size, mtimeMs: st.mtimeMs, sha256: digest };
    files.push({ path, bytes: st.size, sha256: digest });
    if (++done % 500 === 0) process.stderr.write(`  ${g}: hashed ${done}/${all.length}\n`);
  }
  return files;
}

function gamesArg(arg: string | undefined): ResearchGame[] {
  if (!arg || arg === "all") return [...RESEARCH_GAMES];
  if ((RESEARCH_GAMES as readonly string[]).includes(arg)) return [arg as ResearchGame];
  throw new Error(`unknown game "${arg}" (one of: ${RESEARCH_GAMES.join(", ")}, all)`);
}

const gb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${(n / 1e6).toFixed(1)} MB`);

async function index(games: ResearchGame[]) {
  const cache = loadCache();
  for (const g of games) {
    const prev = readManifest(g);
    const files = await hashLocal(g, cache);
    saveCache(cache);
    const prevByPath = new Map((prev?.files ?? []).map((f) => [f.path, f]));
    const changed = files.filter((f) => prevByPath.has(f.path) && prevByPath.get(f.path)?.sha256 !== f.sha256);
    if (changed.length) {
      // Finished data is immutable: a changed file is a new dataset, written under a new name.
      console.log(`  ${g}: ${changed.length} file(s) CHANGED content — e.g. ${changed[0].path}`);
    }
    const gone = (prev?.files ?? []).filter((f) => !files.some((x) => x.path === f.path));
    if (gone.length && files.length) {
      console.log(`  ${g}: ${gone.length} file(s) in the manifest are not here; kept (pull them or remove by hand)`);
      files.push(...gone);
      files.sort((a, b) => (a.path < b.path ? -1 : 1));
    }
    const m: Manifest = {
      schemaVersion: 1,
      game: g,
      remote: remoteOf(g),
      totals: { files: files.length, bytes: files.reduce((s, f) => s + f.bytes, 0) },
      datasets: prev?.datasets ?? [],
      files: files.length ? files : (prev?.files ?? []),
    };
    writeManifest(m);
    console.log(`${g}: ${m.totals.files} files, ${gb(m.totals.bytes)} -> research/${g}/datasets.json`);
  }
}

async function verify(games: ResearchGame[]): Promise<boolean> {
  const cache = loadCache();
  let ok = true;
  for (const g of games) {
    const m = readManifest(g);
    if (!m) {
      console.log(`${g}: no datasets.json`);
      continue;
    }
    const local = new Map((await hashLocal(g, cache)).map((f) => [f.path, f]));
    saveCache(cache);
    let missing = 0;
    let bad = 0;
    for (const f of m.files) {
      const l = local.get(f.path);
      if (!l) missing++;
      else if (l.sha256 !== f.sha256 || l.bytes !== f.bytes) {
        bad++;
        console.log(`  MISMATCH ${g}/${f.path}`);
      }
    }
    const extra = [...local.keys()].filter((p) => !m.files.some((f) => f.path === p)).length;
    if (bad) ok = false;
    console.log(
      `${g}: ${m.files.length - missing - bad} ok, ${bad} mismatched, ${missing} not here, ${extra} not indexed`,
    );
  }
  return ok;
}

function aws(args: string[], inherit = true): string {
  const c = config();
  const full = [...args, "--profile", c.profile, "--region", c.region];
  if (inherit) {
    const r = spawnSync("aws", full, { stdio: "inherit" });
    if (r.status !== 0) throw new Error(`aws ${args.join(" ")} failed (${r.status})`);
    return "";
  }
  return execFileSync("aws", full, { encoding: "utf8", maxBuffer: 1 << 28 });
}

/** Bucket listing for one game: data path -> size. */
function remoteSizes(g: ResearchGame): Map<string, number> {
  const out = aws(["s3api", "list-objects-v2", "--bucket", config().bucket, "--prefix", `${g}/data/`, "--output", "json"], false);
  const sizes = new Map<string, number>();
  const parsed = JSON.parse(out || "{}") as { Contents?: { Key: string; Size: number }[] };
  for (const o of parsed.Contents ?? []) sizes.set(o.Key.slice(`${g}/data/`.length), o.Size);
  return sizes;
}

function remoteCheck(games: ResearchGame[]): boolean {
  let ok = true;
  for (const g of games) {
    const m = readManifest(g);
    if (!m) continue;
    const sizes = remoteSizes(g);
    const missing = m.files.filter((f) => !sizes.has(f.path));
    const wrong = m.files.filter((f) => sizes.has(f.path) && sizes.get(f.path) !== f.bytes);
    if (missing.length || wrong.length) ok = false;
    console.log(`${g}: bucket has ${m.files.length - missing.length - wrong.length}/${m.files.length}` +
      (missing.length ? `, ${missing.length} missing (e.g. ${missing[0].path})` : "") +
      (wrong.length ? `, ${wrong.length} wrong size (e.g. ${wrong[0].path})` : ""));
  }
  return ok;
}

async function push(games: ResearchGame[]) {
  await index(games);
  for (const g of games) {
    if (!existsSync(dataDir(g))) continue;
    // No --delete: the bucket keeps everything ever pushed (versioning is on, too).
    aws(["s3", "sync", dataDir(g), remoteOf(g), "--only-show-errors", "--exclude", ".*.??????"]);
  }
  if (!remoteCheck(games)) throw new Error("bucket does not match the manifest");
}

async function pull(g: ResearchGame, path?: string) {
  const m = readManifest(g);
  if (!m) throw new Error(`no research/${g}/datasets.json`);
  const args = ["s3", "sync", remoteOf(g), dataDir(g), "--only-show-errors"];
  if (path) args.push("--exclude", "*", "--include", `${path}*`);
  aws(args);
  if (!(await verify([g]))) throw new Error("pulled data does not match the manifest");
}

function status() {
  for (const g of RESEARCH_GAMES) {
    const m = readManifest(g);
    const notes = existsSync(join(RESEARCH, g, "NOTES.md")) ? "notes" : "no notes";
    const local = walk(dataDir(g)).length;
    console.log(
      `${g.padEnd(24)} ${notes.padEnd(9)} ${m ? `${String(m.totals.files).padStart(5)} files ${gb(m.totals.bytes).padStart(9)}` : "no manifest".padStart(25)}  local ${local}`,
    );
  }
}

/** Fast and data-free: safe for `pnpm lint` on any clone. */
function policy(): boolean {
  const problems: string[] = [];
  const listed = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "research"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);
  for (const f of listed) {
    if (/^research\/[^/]+\/data\//.test(f)) {
      problems.push(`${f}: data/ must stay out of git`);
      continue;
    }
    const abs = join(ROOT, f);
    if (!existsSync(abs)) continue;
    const ext = extname(f).toLowerCase();
    if ((DATA_ONLY_EXTENSIONS as readonly string[]).includes(ext)) problems.push(`${f}: ${ext} belongs in data/`);
    const size = statSync(abs).size;
    if (size > TRACKED_MAX_BYTES) problems.push(`${f}: ${gb(size)} is over ${gb(TRACKED_MAX_BYTES)}; move it to data/`);
  }
  for (const g of RESEARCH_GAMES) {
    if (!existsSync(join(RESEARCH, g))) {
      problems.push(`research/${g}: missing folder`);
      continue;
    }
    for (const must of ["README.md", "datasets.json"]) {
      if (!existsSync(join(RESEARCH, g, must))) problems.push(`research/${g}/${must}: missing`);
    }
    let m: Manifest | null = null;
    try {
      m = readManifest(g);
    } catch (e) {
      problems.push(`research/${g}/datasets.json: ${(e as Error).message.split("\n")[0]}`);
    }
    if (!m) continue;
    if (m.game !== g) problems.push(`research/${g}/datasets.json: game is "${m.game}"`);
    const paths = new Set<string>();
    for (const f of m.files) {
      if (paths.has(f.path)) problems.push(`research/${g}/datasets.json: duplicate ${f.path}`);
      paths.add(f.path);
    }
    for (const d of m.datasets) {
      if (!m.files.some((f) => f.path === d.path || f.path.startsWith(`${d.path}/`))) {
        problems.push(`research/${g}/datasets.json: dataset "${d.path}" matches no file`);
      }
    }
  }
  for (const p of problems) console.log(`research policy: ${p}`);
  if (!problems.length) console.log("research policy: ok");
  return problems.length === 0;
}

const [cmd, arg, arg2] = process.argv.slice(2);
// The root package is CommonJS for tsx: no top-level await.
void (async () => {
try {
  switch (cmd) {
    case "index":
      await index(gamesArg(arg));
      break;
    case "verify":
      if (!(await verify(gamesArg(arg)))) process.exit(1);
      break;
    case "push":
      await push(gamesArg(arg));
      break;
    case "pull":
      await pull(gamesArg(arg)[0], arg2);
      break;
    case "remote":
      if (!remoteCheck(gamesArg(arg))) process.exit(1);
      break;
    case "status":
      status();
      break;
    case "policy":
      if (!policy()) process.exit(1);
      break;
    default:
      console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 14).join("\n"));
      process.exit(cmd ? 1 : 0);
  }
} catch (e) {
  console.error(`research: ${(e as Error).message}`);
  process.exit(1);
}
})();

/**
 * pnpm assets <command> [area|all] — the large files that live in the assets
 * bucket instead of git (docs/assets.md).
 *
 *   status [area|all]            per area: files in the lockfile, here locally, missing, not locked yet
 *   push   [area|all] [--force]  hash the area's local files, upload what the bucket lacks, check the
 *                                bucket, then write the lockfile (a locked file is in the bucket)
 *   pull   [area|all] [prefix]   fetch locked files missing here (public areas over the CDN, no
 *          [--force]            credentials; art-src with the AWS profile), verifying each sha256
 *   verify [area|all] [--remote] [--fresh]
 *                                local files match the lockfile byte for byte; --remote: the bucket
 *                                holds every locked key at its size
 *   policy                       fast check for `pnpm lint`: lockfiles parse, no area file is tracked
 *                                in git, no tracked file is over 1 MiB unless allowlisted
 *                                (large-files.json), and every local file of a strict area is locked
 *
 * Areas, bucket and keys: scripts/assets/areas.ts.
 */
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { ASSETS_CDN_BASE } from "../../packages/core/src/assets/cdn.ts";
import {
  AREAS,
  type AssetArea,
  areaByName,
  BUCKET,
  contentTypeOf,
  PROFILE,
  REGION,
  TRACKED_MAX_BYTES,
} from "./areas.ts";
import {
  hashLocal,
  keyOf,
  type Lock,
  type LockEntry,
  parseLock,
  pool,
  ROOT,
  readLock,
  saveHashCache,
  sha256File,
  writeLock,
} from "./lock.ts";

const STAGE = join(ROOT, "scratch", "assets-stage");
const SKIP_DIRS = new Set(["node_modules", "dist", ".git", ".turbo"]);

const fmtBytes = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e3).toFixed(0)} KB`;

// ── Local files ───────────────────────────────────────────────────────

/** The area's files present here: path relative to the area root → absolute path. */
const LFS_POINTER = Buffer.from("version https://git-lfs.github.com/spec/v1");

/**
 * A git-lfs pointer stands in for a file that was not fetched: the research
 * reports on a checkout without LFS (CI, GIT_LFS_SKIP_SMUDGE). It is "not here".
 */
function isLfsPointer(abs: string): boolean {
  if (statSync(abs).size > 1024) return false;
  return readFileSync(abs).subarray(0, LFS_POINTER.length).equals(LFS_POINTER);
}

function listLocal(area: AssetArea): Map<string, string> {
  const root = join(ROOT, area.root);
  const out = new Map<string, string>();
  if (!existsSync(root)) return out;
  const walk = (dir: string, rel: string) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) {
        if (SKIP_DIRS.has(d.name)) continue;
        // Another area's root is that area's business (art-src sits inside packages/web).
        if (AREAS.some((a) => a !== area && `${area.root}/${r}` === a.root)) continue;
        walk(join(dir, d.name), r);
      } else if (d.isFile() && area.includes(r) && !isLfsPointer(join(dir, d.name))) {
        out.set(r, join(dir, d.name));
      }
    }
  };
  walk(root, "");
  return out;
}

async function hashAll(local: Map<string, string>, fresh = false): Promise<Map<string, LockEntry>> {
  const rels = [...local.keys()].sort();
  const entries = await pool(rels, 8, (rel) => hashLocal(local.get(rel) as string, fresh));
  saveHashCache();
  return new Map(rels.map((r, i) => [r, entries[i]]));
}

// ── The bucket ────────────────────────────────────────────────────────

function awsArgs(args: string[]): string[] {
  return [...args, "--profile", PROFILE, "--region", REGION];
}

function awsRun(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn("aws", awsArgs(args), { stdio: ["ignore", "inherit", "inherit"] });
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`aws ${args.slice(0, 3).join(" ")} … exited ${code}`))));
  });
}

/** Every object under the area's prefix: key → size. */
function listRemote(area: AssetArea): Map<string, number> {
  const out = execFileSync(
    "aws",
    awsArgs([
      "s3api",
      "list-objects-v2",
      "--bucket",
      BUCKET,
      "--prefix",
      area.prefix,
      "--query",
      "Contents[].[Key,Size]",
      "--output",
      "text",
    ]),
    { encoding: "utf8", maxBuffer: 1 << 28 },
  );
  const sizes = new Map<string, number>();
  for (const line of out.split("\n")) {
    const tab = line.lastIndexOf("\t");
    if (tab < 0 || line === "None") continue;
    sizes.set(line.slice(0, tab), Number(line.slice(tab + 1)));
  }
  return sizes;
}

function cdnUrl(key: string): string {
  return `${ASSETS_CDN_BASE}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

// ── Commands ──────────────────────────────────────────────────────────

function pickAreas(arg: string | undefined): AssetArea[] {
  return !arg || arg === "all" ? [...AREAS] : [areaByName(arg)];
}

function status(areas: AssetArea[]): void {
  for (const area of areas) {
    const lock = readLock(area);
    const local = listLocal(area);
    const locked = Object.entries(lock.files);
    const lockedBytes = locked.reduce((s, [, e]) => s + e.bytes, 0);
    let missing = 0;
    let changed = 0;
    for (const [rel, e] of locked) {
      const abs = local.get(rel);
      if (!abs) missing++;
      else if (statSync(abs).size !== e.bytes) changed++;
    }
    const unlocked = [...local.keys()].filter((r) => !lock.files[r]).length;
    console.log(
      `${area.name.padEnd(13)} ${String(locked.length).padStart(6)} locked (${fmtBytes(lockedBytes)}) · ` +
        `${local.size} here · ${missing} not here · ${unlocked} not locked · ${changed} changed size`,
    );
    console.log(`${"".padEnd(14)}${area.description}`);
  }
}

async function push(area: AssetArea, force: boolean): Promise<void> {
  const lock = readLock(area);
  const local = listLocal(area);
  console.log(`[${area.name}] hashing ${local.size} local files…`);
  const hashed = await hashAll(local);
  const remote = listRemote(area);

  const toUpload: { rel: string; key: string; entry: LockEntry }[] = [];
  const replaced: string[] = [];
  for (const [rel, entry] of hashed) {
    const key = keyOf(area, rel, entry);
    const old = lock.files[rel];
    const changed = old !== undefined && old.sha256 !== entry.sha256;
    if (changed && area.keying === "path") replaced.push(rel);
    if (!remote.has(key) || remote.get(key) !== entry.bytes || (changed && area.keying === "path")) {
      toUpload.push({ rel, key, entry });
    }
  }
  if (replaced.length > 0 && !force) {
    throw new Error(
      `[${area.name}] ${replaced.length} archived file(s) changed bytes (archive files never change), e.g. ` +
        `${replaced.slice(0, 3).join(", ")} — pass --force to replace them (the bucket keeps old versions)`,
    );
  }

  if (toUpload.length > 0) {
    const bytes = toUpload.reduce((s, u) => s + u.entry.bytes, 0);
    console.log(`[${area.name}] uploading ${toUpload.length} files (${fmtBytes(bytes)})…`);
    // Stage hard links named by their bucket keys, one folder per content type,
    // then one recursive copy per folder: the CLI's parallel multipart uploads,
    // with the type and cache headers set explicitly.
    const stage = join(STAGE, area.name);
    rmSync(stage, { recursive: true, force: true });
    const groups = new Map<string, string>();
    for (const u of toUpload) {
      const type = contentTypeOf(u.rel);
      let dir = groups.get(type);
      if (!dir) {
        dir = join(stage, String(groups.size));
        groups.set(type, dir);
      }
      const dest = join(dir, u.key);
      if (existsSync(dest)) continue; // two paths, same bytes: one content key
      mkdirSync(dirname(dest), { recursive: true });
      linkSync(local.get(u.rel) as string, dest);
    }
    for (const [type, dir] of groups) {
      const args = ["s3", "cp", dir, `s3://${BUCKET}/`, "--recursive", "--only-show-errors", "--content-type", type];
      if (area.cacheControl) args.push("--cache-control", area.cacheControl);
      await awsRun(args);
    }
    rmSync(stage, { recursive: true, force: true });
  }

  // A file enters the lockfile only once the bucket holds it at its size.
  const after = toUpload.length > 0 ? listRemote(area) : remote;
  const absent = [...hashed].filter(([rel, e]) => after.get(keyOf(area, rel, e)) !== e.bytes);
  if (absent.length > 0) {
    throw new Error(`[${area.name}] ${absent.length} file(s) not in the bucket after upload, e.g. ${absent[0][0]}`);
  }
  const next: Lock = { ...lock, files: { ...lock.files } };
  let added = 0;
  let updated = 0;
  for (const [rel, e] of hashed) {
    const old = next.files[rel];
    if (!old) added++;
    else if (old.sha256 !== e.sha256) updated++;
    next.files[rel] = e;
  }
  writeLock(area, next);
  console.log(
    `[${area.name}] lockfile: ${added} added, ${updated} updated, ${Object.keys(next.files).length} total · ${area.lock}`,
  );
}

async function download(area: AssetArea, key: string, dest: string): Promise<void> {
  if (area.public) {
    const res = await fetch(cdnUrl(key));
    if (!res.ok) throw new Error(`GET ${key}: HTTP ${res.status}`);
    writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  } else {
    await awsRun(["s3", "cp", `s3://${BUCKET}/${key}`, dest, "--only-show-errors"]);
  }
}

async function pull(area: AssetArea, prefix: string, force: boolean): Promise<boolean> {
  const lock = readLock(area);
  const root = join(ROOT, area.root);
  const wanted: [string, LockEntry][] = [];
  for (const [rel, e] of Object.entries(lock.files)) {
    if (!rel.startsWith(prefix)) continue;
    const abs = join(root, rel);
    if (!existsSync(abs)) wanted.push([rel, e]);
    else if (force && (await hashLocal(abs)).sha256 !== e.sha256) wanted.push([rel, e]);
  }
  if (wanted.length === 0) {
    console.log(`[${area.name}] nothing to fetch`);
    return true;
  }
  const bytes = wanted.reduce((s, [, e]) => s + e.bytes, 0);
  console.log(`[${area.name}] fetching ${wanted.length} files (${fmtBytes(bytes)})…`);
  let failed = 0;
  let done = 0;
  await pool(wanted, area.public ? 8 : 4, async ([rel, e]) => {
    const abs = join(root, rel);
    const tmp = `${abs}.part`;
    try {
      mkdirSync(dirname(abs), { recursive: true });
      await download(area, keyOf(area, rel, e), tmp);
      const got = await sha256File(tmp);
      if (got !== e.sha256) throw new Error(`sha256 mismatch (got ${got.slice(0, 12)}…)`);
      renameSync(tmp, abs);
    } catch (err) {
      failed++;
      if (existsSync(tmp)) unlinkSync(tmp);
      console.error(`  FAILED ${rel}: ${(err as Error).message}`);
    }
    done++;
    if (done % 500 === 0) console.log(`  ${done}/${wanted.length}`);
  });
  console.log(`[${area.name}] ${wanted.length - failed} fetched, ${failed} failed`);
  return failed === 0;
}

async function verify(area: AssetArea, remote: boolean, fresh: boolean): Promise<boolean> {
  const lock = readLock(area);
  const local = listLocal(area);
  let ok = true;
  let checked = 0;
  let bad = 0;
  const present = Object.entries(lock.files).filter(([rel]) => local.has(rel));
  const hashes = await pool(present, 8, ([rel]) => hashLocal(local.get(rel) as string, fresh));
  saveHashCache();
  present.forEach(([rel, e], i) => {
    checked++;
    if (hashes[i].sha256 !== e.sha256) {
      bad++;
      console.log(`  MISMATCH ${area.name}/${rel}`);
    }
  });
  const unlocked = [...local.keys()].filter((r) => !lock.files[r]);
  for (const r of unlocked.slice(0, 10)) console.log(`  NOT LOCKED ${area.name}/${r}`);
  if (bad > 0) ok = false;
  console.log(
    `[${area.name}] local: ${checked - bad} ok, ${bad} mismatched, ` +
      `${Object.keys(lock.files).length - checked} not here, ${unlocked.length} not locked`,
  );
  if (remote) {
    const sizes = listRemote(area);
    let missing = 0;
    for (const [rel, e] of Object.entries(lock.files)) {
      if (sizes.get(keyOf(area, rel, e)) !== e.bytes) {
        missing++;
        if (missing <= 10) console.log(`  NOT IN BUCKET ${area.name}/${rel}`);
      }
    }
    if (missing > 0) ok = false;
    console.log(`[${area.name}] bucket: ${Object.keys(lock.files).length - missing} ok, ${missing} missing or wrong size`);
  }
  return ok;
}

// ── policy (pnpm lint) ────────────────────────────────────────────────

const ALLOWLIST = join(ROOT, "scripts", "assets", "large-files.json");

/** Index entries with their blob sizes (what a commit would hold). */
function trackedSizes(): Map<string, number> {
  const ls = execFileSync("git", ["ls-files", "-s", "-z"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  const shaToPaths = new Map<string, string[]>();
  for (const rec of ls.split("\0")) {
    if (!rec) continue;
    const m = /^(\d+) ([0-9a-f]+) \d\t(.*)$/s.exec(rec);
    if (!m || m[1] === "160000") continue; // submodules have no blob
    const list = shaToPaths.get(m[2]) ?? [];
    list.push(m[3]);
    shaToPaths.set(m[2], list);
  }
  const shas = [...shaToPaths.keys()];
  const out = execFileSync("git", ["cat-file", "--batch-check=%(objectname) %(objectsize)"], {
    cwd: ROOT,
    input: `${shas.join("\n")}\n`,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  const sizes = new Map<string, number>();
  for (const line of out.split("\n")) {
    const [sha, size] = line.split(" ");
    for (const p of shaToPaths.get(sha) ?? []) sizes.set(p, Number(size));
  }
  return sizes;
}

function policy(): boolean {
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const area of AREAS) {
    try {
      if (existsSync(join(ROOT, area.lock))) parseLock(readFileSync(join(ROOT, area.lock), "utf8"), area.name);
    } catch (e) {
      errors.push(`${area.lock}: ${(e as Error).message}`);
    }
  }

  const tracked = trackedSizes();
  const allow = new Set<string>(JSON.parse(readFileSync(ALLOWLIST, "utf8")).files as string[]);
  for (const [path, size] of tracked) {
    for (const area of AREAS) {
      if (!path.startsWith(`${area.root}/`)) continue;
      const rel = path.slice(area.root.length + 1);
      if (area.includes(rel) && !area.alsoTracked?.(rel)) {
        errors.push(`${path} is tracked in git — it belongs in the assets bucket (pnpm assets push ${area.name}; git rm --cached)`);
      }
    }
    if (size > TRACKED_MAX_BYTES && !allow.has(path)) {
      errors.push(
        `${path} is ${fmtBytes(size)} — files over 1 MiB go to the assets bucket (docs/assets.md), ` +
          "or into scripts/assets/large-files.json when they truly are source",
      );
    }
  }
  for (const p of allow) if (!tracked.has(p)) warnings.push(`large-files.json lists ${p}, which is not tracked`);

  for (const area of AREAS) {
    const lock = readLock(area);
    for (const [rel, abs] of listLocal(area)) {
      const e = lock.files[rel];
      const problem = !e ? "is not locked" : statSync(abs).size !== e.bytes ? "differs from its lockfile entry" : null;
      if (!problem) continue;
      const msg = `${area.root}/${rel} ${problem} — run \`pnpm assets push ${area.name}\``;
      if (area.strict) errors.push(msg);
      else warnings.push(msg);
    }
  }

  const cap = (list: string[]) => (list.length > 12 ? [...list.slice(0, 12), `… and ${list.length - 12} more`] : list);
  if (warnings.length > 0) {
    const unlockedWarnings = warnings.filter((w) => w.includes("is not locked") || w.includes("differs"));
    const other = warnings.filter((w) => !unlockedWarnings.includes(w));
    for (const w of other) console.warn(`[assets] warning: ${w}`);
    if (unlockedWarnings.length > 0) {
      console.warn(`[assets] warning: ${unlockedWarnings.length} private file(s) not backed up — pnpm assets push art-src`);
    }
  }
  for (const e of cap(errors)) console.error(`[assets] ${e}`);
  if (errors.length === 0) console.log("[assets] policy ok");
  return errors.length === 0;
}

// ── main ──────────────────────────────────────────────────────────────

async function main(): Promise<number> {
  const [cmd, ...rest] = process.argv.slice(2);
  const flags = new Set(rest.filter((a) => a.startsWith("--")));
  const args = rest.filter((a) => !a.startsWith("--"));
  switch (cmd) {
    case "status":
      status(pickAreas(args[0]));
      return 0;
    case "push":
      for (const a of pickAreas(args[0])) await push(a, flags.has("--force"));
      return 0;
    case "pull": {
      let ok = true;
      for (const a of pickAreas(args[0])) ok = (await pull(a, args[1] ?? "", flags.has("--force"))) && ok;
      return ok ? 0 : 1;
    }
    case "verify": {
      let ok = true;
      for (const a of pickAreas(args[0])) ok = (await verify(a, flags.has("--remote"), flags.has("--fresh"))) && ok;
      return ok ? 0 : 1;
    }
    case "policy":
      return policy() ? 0 : 1;
    default:
      console.log(readFileSync(new URL(import.meta.url), "utf8").split("*/")[0]);
      return cmd ? 1 : 0;
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error((err as Error).message);
    process.exit(1);
  },
);

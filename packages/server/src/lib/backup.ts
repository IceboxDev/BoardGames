// Logical backup: a plain-SQL dump that a fresh libsql / sqlite database can
// replay, plus the round-trip check that proves a given dump restores to the
// data it was taken from.
//
// Properties the CLI and the scheduled job rely on:
//
//   • CONSISTENT. Against a remote database each page is its own read
//     (retried on a network error), and the dump is bracketed by a
//     fingerprint — every table's row count and highest rowid. If anything
//     changed while it ran, `dumpToString` dumps again. (One long read
//     transaction used to give the snapshot, but Turso drops a stream that
//     lives that long — "HTTP 404" / "fetch failed" on two dumps in three —
//     and no nightly backup finished from 2026-10-21 to 2026-12-14.)
//   • DETERMINISTIC. Rows are emitted in `rowid` order, so two dumps of the
//     same data are byte-identical below the header — which is what makes
//     `verifyDump` a full-content comparison rather than a row count.
//   • RESTORABLE AS-IS. Schema first (tables, then indexes), then INSERTs,
//     wrapped in a transaction with foreign keys off, so table order cannot
//     break a restore. `PRAGMA foreign_key_check` after a restore must be
//     empty; `verifyDump` asserts that too.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type Client, createClient } from "@libsql/client";

const PAGE_SIZE = 1000;
/** Tries per remote read before the dump gives up. */
const READ_TRIES = 5;
/** Whole dumps tried while the database keeps changing under them. */
const DUMP_TRIES = 4;

type Reader = Pick<Client, "execute">;

/** A reader that retries each statement on a transient error, with backoff. */
function retrying(client: Client): Reader {
  return {
    execute: (async (stmt: Parameters<Client["execute"]>[0]) => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await client.execute(stmt);
        } catch (err) {
          if (attempt >= READ_TRIES) throw err;
          console.warn(`[backup] read failed (${attempt}/${READ_TRIES}), retrying: ${String(err)}`);
          await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
        }
      }
    }) as Client["execute"],
  };
}

/**
 * Append-only logs: a row added while the dump runs is simply in it or not —
 * no other row depends on it — so they don't count as a change. Members'
 * page views add to `activity_log` every few seconds of an evening, and no
 * dump would ever finish otherwise.
 */
const APPEND_ONLY_TABLES = new Set(["activity_log", "ai_calls", "ai_call_systems"]);

/** Every table's row count and highest rowid: what changes when anything is written. */
export async function fingerprint(client: Client): Promise<string> {
  const reader = client.protocol === "file" ? client : retrying(client);
  const { rows } = await reader.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  const parts: string[] = [];
  for (const row of rows) {
    const name = String(row.name);
    if (APPEND_ONLY_TABLES.has(name)) continue;
    const r = await reader.execute(`SELECT COUNT(*) AS n, MAX(rowid) AS m FROM "${name}"`);
    parts.push(`${name}:${r.rows[0]?.n}:${r.rows[0]?.m}`);
  }
  return parts.join("|");
}

/** Lines that describe the dump, not the data; ignored by comparisons. */
const HEADER_LINES = 3;

export interface DumpMeta {
  /** Where the data came from; secrets are stripped from URLs. */
  readonly source: string;
  /** ISO timestamp the dump was taken. */
  readonly takenAt: string;
}

export interface DumpStats {
  readonly tables: number;
  readonly rows: number;
}

/** SQL literal for one cell. libsql hands back strings, numbers, bigints,
 *  nulls and ArrayBuffers (blobs). */
export function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "bigint") return String(value);
  if (value instanceof ArrayBuffer) return `X'${Buffer.from(value).toString("hex")}'`;
  if (ArrayBuffer.isView(value)) {
    return `X'${Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString("hex")}'`;
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

/** `libsql://host?authToken=…` → `libsql://host`. */
export function redactSource(url: string): string {
  return url.replace(/\?.*$/, "");
}

/**
 * Stream the dump, line by line, into `sink`. Returns what was dumped.
 * Runs entirely inside one read transaction on `client`.
 */
export async function writeLogicalDump(
  client: Client,
  sink: (line: string) => void,
  meta: DumpMeta,
): Promise<DumpStats> {
  sink("-- boardgames logical backup");
  sink(`-- source: ${meta.source}`);
  sink(`-- taken:  ${meta.takenAt}`);
  sink("PRAGMA foreign_keys = OFF;");
  sink("BEGIN TRANSACTION;");

  const tx: Reader = client.protocol === "file" ? client : retrying(client);
  let tables = 0;
  let rows = 0;
  {
    const objects = await tx.execute(
      `SELECT type, name, sql FROM sqlite_master
        WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'
        ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, name`,
    );
    const tableNames: string[] = [];
    for (const row of objects.rows) {
      sink(`${String(row.sql)};`);
      if (String(row.type) === "table") tableNames.push(String(row.name));
    }
    tables = tableNames.length;

    for (const table of tableNames) {
      const count = await tx.execute(`SELECT COUNT(*) AS n FROM "${table}"`);
      const total = Number(count.rows[0]?.n ?? 0);
      if (total === 0) continue;
      sink(`-- ${table} (${total} rows)`);
      // Only STORED columns are dumped. A generated column (`hidden` 2 =
      // virtual, 3 = stored) is recomputed by the restore, and SQLite refuses
      // an INSERT that names one — `SELECT *` would include it.
      const info = await tx.execute({
        sql: "SELECT name FROM pragma_table_xinfo(?) WHERE hidden = 0 ORDER BY cid",
        args: [table],
      });
      const selected = info.rows.map((r) => `"${String(r.name)}"`).join(", ");
      // Keyset paging on rowid: stable inside the snapshot and O(n) overall.
      let lastRowid = -1;
      for (;;) {
        const page = await tx.execute({
          sql: `SELECT rowid AS __rowid, ${selected} FROM "${table}" WHERE rowid > ? ORDER BY rowid LIMIT ?`,
          args: [lastRowid, PAGE_SIZE],
        });
        if (page.rows.length === 0) break;
        for (const row of page.rows) {
          const record = row as Record<string, unknown>;
          lastRowid = Number(record.__rowid);
          const columns = Object.keys(record).filter((c) => c !== "__rowid");
          sink(
            `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(", ")}) VALUES (${columns
              .map((c) => sqlLiteral(record[c]))
              .join(", ")});`,
          );
          rows += 1;
        }
        if (page.rows.length < PAGE_SIZE) break;
      }
    }
  }

  sink("COMMIT;");
  sink("PRAGMA foreign_keys = ON;");
  return { tables, rows };
}

/**
 * The whole dump as one string. Against a remote database it is taken again
 * until no write landed while it ran (same fingerprint before and after), so
 * the result is one consistent state of the data.
 */
export async function dumpToString(client: Client, meta: DumpMeta): Promise<string> {
  const remote = client.protocol !== "file";
  for (let attempt = 1; ; attempt++) {
    const before = remote ? await fingerprint(client) : "";
    const lines: string[] = [];
    await writeLogicalDump(client, (line) => lines.push(line), meta);
    if (!remote || (await fingerprint(client)) === before) return `${lines.join("\n")}\n`;
    console.warn(
      `[backup] the data changed while dumping (${attempt}/${DUMP_TRIES}); dumping again`,
    );
    if (attempt >= DUMP_TRIES) {
      throw new Error(`the database kept changing during ${DUMP_TRIES} dumps; try again later`);
    }
  }
}

/**
 * Replay a dump into a brand-new database (a temp file, removed on close).
 * Node's own SQLite runs the script: libsql's `executeMultiple` took over 15
 * minutes on production's 85 MB dump, where this takes about two seconds.
 */
export async function restoreDump(sql: string): Promise<Client> {
  const dir = mkdtempSync(join(tmpdir(), "boardgames-restore-"));
  const path = join(dir, "restore.db");
  const db = new DatabaseSync(path);
  try {
    db.exec(sql);
  } catch (err) {
    db.close();
    rmSync(dir, { recursive: true, force: true });
    throw err;
  } finally {
    if (db.isOpen) db.close();
  }
  const client = createClient({ url: `file:${path}` });
  const close = client.close.bind(client);
  client.close = () => {
    close();
    rmSync(dir, { recursive: true, force: true });
  };
  await client.execute("PRAGMA foreign_keys = ON");
  return client;
}

export interface DumpVerification {
  readonly ok: boolean;
  readonly problems: readonly string[];
}

/**
 * Prove `sql` restores to exactly the data it holds: replay it into a fresh
 * database, check referential integrity there, then dump THAT database and
 * compare it with `sql` line for line below the header. Any value that did
 * not survive the trip (quoting, blobs, generated columns, a missing table)
 * shows up as a difference.
 *
 * The comparison is against the dump's own text, never against the source a
 * second time: the dump is already one consistent snapshot, and a second full
 * read of production died with an expired Turso stream (HTTP 404) — on
 * GitHub's runners it hung until the job's limit, so from 2026-10-21 no
 * nightly backup finished.
 */
export async function verifyDump(sql: string): Promise<DumpVerification> {
  const problems: string[] = [];
  const restored = await restoreDump(sql);
  try {
    const { rows: violations } = await restored.execute("PRAGMA foreign_key_check");
    if (violations.length > 0) {
      problems.push(`restored database has ${violations.length} foreign-key violation(s)`);
    }
    const again = await dumpToString(restored, { source: "verify", takenAt: "verify" });
    const a = again.split("\n").slice(HEADER_LINES);
    const b = sql.split("\n").slice(HEADER_LINES);
    if (a.length !== b.length) {
      problems.push(`restored dump has ${a.length} lines, the backup has ${b.length}`);
    }
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] !== b[i]) {
        problems.push(`first difference at line ${i + HEADER_LINES + 1}: ${b[i]?.slice(0, 120)}`);
        break;
      }
    }
  } finally {
    restored.close();
  }
  return { ok: problems.length === 0, problems };
}

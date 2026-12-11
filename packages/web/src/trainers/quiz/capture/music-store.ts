// A music round's recording stays ON THE PHONE (IndexedDB) — the server never stores audio.
//
// While the round plays, the PCM is appended here every 15 s (`chunks`), so nothing depends on the page
// surviving to the end: 2026-11-30's music round was lost whole when the screen was paused at the end,
// because the recording lived only in memory. When the round ends, the pieces become one WAV (`music`),
// which the cut and the reveal upload; the server checks it is the same recording by its sha256.

const DB = "quiz-capture";
const VERSION = 2;
const MUSIC = "music";
const CHUNKS = "chunks";

export interface StoredMusic {
  key: string;
  night: string;
  round: number;
  wav: Blob;
  seg: string | null;
  savedAt: number;
}
interface StoredChunk {
  id: string;
  key: string;
  seq: number;
  pcm: Blob;
  at: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MUSIC)) db.createObjectStore(MUSIC, { keyPath: "key" });
      if (!db.objectStoreNames.contains(CHUNKS)) db.createObjectStore(CHUNKS, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB unavailable"));
  });
}
function run<T>(
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = fn(tx.objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
        tx.oncomplete = () => db.close();
      }),
  );
}

export const musicKey = (night: string, round: number) => `${night}-r${round}`;
/** `2026-11-30-r7` → night and round. */
export function parseMusicKey(key: string): { night: string; round: number } | null {
  const m = key.match(/^(\d{4}-\d{2}-\d{2})-r(\d+)$/);
  return m?.[1] && m[2] ? { night: m[1], round: Number(m[2]) } : null;
}
const chunkId = (key: string, seq: number) => `${key}#${String(seq).padStart(6, "0")}`;
const chunkRange = (key: string) => IDBKeyRange.bound(`${key}#`, `${key}#￿`);

// ── The finished recording ──
export async function saveMusic(m: StoredMusic): Promise<void> {
  await run(MUSIC, "readwrite", (s) => s.put(m));
}
export async function loadMusic(key: string): Promise<StoredMusic | null> {
  const r = (await run(MUSIC, "readonly", (s) => s.get(key))) as StoredMusic | undefined;
  return r ?? null;
}
/** The newest finished music round (after a reload, the reveal picks it up). */
export async function latestMusic(): Promise<StoredMusic | null> {
  const all = (await run(MUSIC, "readonly", (s) => s.getAll())) as StoredMusic[];
  return all.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
}

// ── Pieces written while the round plays ──
export async function appendChunk(key: string, seq: number, pcm: Blob): Promise<void> {
  const c: StoredChunk = { id: chunkId(key, seq), key, seq, pcm, at: Date.now() };
  await run(CHUNKS, "readwrite", (s) => s.put(c));
}
/** The round's pieces in order, as raw 16-bit PCM. */
export async function loadChunks(key: string): Promise<Blob[]> {
  const all = (await run(CHUNKS, "readonly", (s) => s.getAll(chunkRange(key)))) as StoredChunk[];
  return all.sort((a, b) => a.seq - b.seq).map((c) => c.pcm);
}
export async function deleteChunks(key: string): Promise<void> {
  await run(CHUNKS, "readwrite", (s) => s.delete(chunkRange(key)));
}
/** A round whose pieces were saved but that never became a finished recording (the page was closed,
 *  reloaded or crashed mid-round). The newest, with how many bytes of audio it holds. */
export async function unfinishedMusic(): Promise<{
  key: string;
  bytes: number;
  lastAt: number;
} | null> {
  const all = (await run(CHUNKS, "readonly", (s) => s.getAll())) as StoredChunk[];
  const byKey = new Map<string, { bytes: number; lastAt: number }>();
  for (const c of all) {
    const e = byKey.get(c.key) ?? { bytes: 0, lastAt: 0 };
    e.bytes += c.pcm.size;
    e.lastAt = Math.max(e.lastAt, c.at);
    byKey.set(c.key, e);
  }
  const best = [...byKey.entries()].sort((a, b) => b[1].lastAt - a[1].lastAt)[0];
  return best ? { key: best[0], ...best[1] } : null;
}

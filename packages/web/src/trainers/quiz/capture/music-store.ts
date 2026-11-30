// A music round's recording stays ON THE PHONE (IndexedDB) — the server never stores audio. The cut and
// the reveal each send it up again; the server checks it is the same recording by its sha256.

const DB = "quiz-capture";
const STORE = "music";

export interface StoredMusic {
  key: string;
  night: string;
  round: number;
  wav: Blob;
  seg: string | null;
  savedAt: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB unavailable"));
  });
}
function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
        tx.oncomplete = () => db.close();
      }),
  );
}

export const musicKey = (night: string, round: number) => `${night}-r${round}`;

export async function saveMusic(m: StoredMusic): Promise<void> {
  await run("readwrite", (s) => s.put(m));
}
export async function loadMusic(key: string): Promise<StoredMusic | null> {
  const r = (await run("readonly", (s) => s.get(key))) as StoredMusic | undefined;
  return r ?? null;
}
/** The newest stored music round (after a reload, the reveal picks it up). */
export async function latestMusic(): Promise<StoredMusic | null> {
  const all = (await run("readonly", (s) => s.getAll())) as StoredMusic[];
  return all.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
}
export async function deleteMusic(key: string): Promise<void> {
  await run("readwrite", (s) => s.delete(key));
}

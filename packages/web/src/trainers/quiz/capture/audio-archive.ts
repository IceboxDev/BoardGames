// Every question round's audio, kept ON THE PHONE (IndexedDB) per mic, for debugging and tuning after
// the quiz (owner, 2026-12-14: the group agreed to audio capture; R1Q6 "Israel" came back "Japan" from
// the audio check and nothing was left to check it against). Pieces of 16 kHz mono PCM16 are appended
// every 15 s and when a mic closes, so a reload or crash loses at most the last 15 s.
//
// Its own database, so the music round's store (music-store.ts, whose "recover" scans every piece) never
// sees these.

const DB = "quiz-capture-audio";
const VERSION = 1;
const PIECES = "pieces";

export interface AudioPiece {
  /** `${night}-r${round}-${mic}#000042` */
  id: string;
  night: string;
  round: number;
  mic: string;
  seq: number;
  pcm: Blob;
  /** When the piece was written (its audio ends about here). */
  at: number;
  sampleRate: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PIECES)) db.createObjectStore(PIECES, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB unavailable"));
  });
}

export const audioKey = (night: string, round: number, mic: string) => `${night}-r${round}-${mic}`;

export async function appendAudio(p: Omit<AudioPiece, "id">): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PIECES, "readwrite");
    tx.objectStore(PIECES).put({
      ...p,
      id: `${audioKey(p.night, p.round, p.mic)}#${String(p.seq).padStart(6, "0")}`,
    });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
  });
}

/** How many pieces a mic already has for this round (a reload continues after them). */
export async function audioPieceCount(night: string, round: number, mic: string): Promise<number> {
  const db = await open();
  const key = audioKey(night, round, mic);
  return new Promise<number>((resolve, reject) => {
    const tx = db.transaction(PIECES, "readonly");
    const req = tx.objectStore(PIECES).count(IDBKeyRange.bound(`${key}#`, `${key}#￿`));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB count failed"));
    tx.oncomplete = () => db.close();
  });
}

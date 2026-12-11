// A music round's recording arrives in chunks (≤ 3 MB each) and is held IN MEMORY only, for the cut and the
// reveal that follow — never written to disk or the database (the audio is friends' voices at a pub).
// An upload lives 3 hours or until the server restarts; the phone keeps the original and uploads again
// when a step answers 410 UPLOAD_GONE.
import { createHash, randomBytes } from "node:crypto";

export const UPLOAD_TTL_MS = 3 * 3600_000;
/** Per admin, all uploads together: a 25-minute round is ≈ 48 MB. */
export const UPLOAD_USER_CAP_BYTES = 150 * 1024 * 1024;

interface Upload {
  id: string;
  userId: string;
  bytes: number;
  sha256: string;
  count: number;
  chunks: (Buffer | null)[];
  createdAt: number;
  assembled: Buffer | null;
}

export class UploadError extends Error {
  constructor(
    readonly status: 400 | 404 | 409 | 410 | 413,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export class UploadStore {
  private readonly uploads = new Map<string, Upload>();
  constructor(private readonly now: () => number = Date.now) {}

  private sweep(): void {
    for (const [id, u] of this.uploads)
      if (this.now() - u.createdAt > UPLOAD_TTL_MS) this.uploads.delete(id);
  }

  start(userId: string, req: { bytes: number; chunks: number; sha256: string }): string {
    this.sweep();
    const held = [...this.uploads.values()]
      .filter((u) => u.userId === userId)
      .reduce((s, u) => s + u.bytes, 0);
    if (held + req.bytes > UPLOAD_USER_CAP_BYTES) {
      // Make room by dropping this admin's oldest uploads first: the newest recording is the one that matters.
      const mine = [...this.uploads.values()]
        .filter((u) => u.userId === userId)
        .sort((a, b) => a.createdAt - b.createdAt);
      let free = UPLOAD_USER_CAP_BYTES - held;
      for (const u of mine) {
        if (free >= req.bytes) break;
        this.uploads.delete(u.id);
        free += u.bytes;
      }
      if (free < req.bytes)
        throw new UploadError(413, "UPLOAD_TOO_LARGE", "recording is larger than the upload cap");
    }
    const id = `up-${randomBytes(8).toString("hex")}`;
    this.uploads.set(id, {
      id,
      userId,
      bytes: req.bytes,
      sha256: req.sha256,
      count: req.chunks,
      chunks: Array(req.chunks).fill(null),
      createdAt: this.now(),
      assembled: null,
    });
    return id;
  }

  private mine(userId: string, id: string): Upload {
    this.sweep();
    const u = this.uploads.get(id);
    if (!u || u.userId !== userId)
      throw new UploadError(
        410,
        "UPLOAD_GONE",
        "upload not found (expired or the server restarted): send it again",
      );
    return u;
  }

  /** Idempotent: a chunk sent twice (a retry after a lost answer) just replaces itself. */
  chunk(
    userId: string,
    id: string,
    index: number,
    data: Buffer,
  ): { received: number; of: number; complete: boolean } {
    const u = this.mine(userId, id);
    if (u.assembled) return { received: u.count, of: u.count, complete: true };
    if (index < 0 || index >= u.chunks.length)
      throw new UploadError(400, "BAD_CHUNK", `chunk ${index} is outside 0–${u.chunks.length - 1}`);
    u.chunks[index] = data;
    u.assembled = null;
    const received = u.chunks.filter(Boolean).length;
    return { received, of: u.chunks.length, complete: received === u.chunks.length };
  }

  /** The whole recording, checked against the sha256 the phone declared. */
  buffer(userId: string, id: string): Buffer {
    const u = this.mine(userId, id);
    if (u.assembled) return u.assembled;
    const missing = u.chunks.flatMap((c, i) => (c ? [] : [i]));
    if (missing.length)
      throw new UploadError(409, "UPLOAD_INCOMPLETE", `missing chunk(s) ${missing.join(", ")}`);
    const buf = Buffer.concat(u.chunks as Buffer[]);
    if (buf.length !== u.bytes)
      throw new UploadError(400, "UPLOAD_SIZE", `got ${buf.length} bytes, expected ${u.bytes}`);
    if (createHash("sha256").update(buf).digest("hex") !== u.sha256)
      throw new UploadError(
        400,
        "UPLOAD_CHECKSUM",
        "the assembled recording does not match its sha256",
      );
    u.assembled = buf;
    u.chunks = []; // the assembled copy is the only one kept
    return buf;
  }
}

export const uploads = new UploadStore();

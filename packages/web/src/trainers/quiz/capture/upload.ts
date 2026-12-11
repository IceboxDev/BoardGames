// Uploading a music round's recording: chunks of ≤ 3 MB, each retried on its own, so a dropped
// connection costs one chunk, not the round (2026-11-30: a quarter of the phone's bigger requests at the
// pub failed with "Failed to fetch"). The server holds the result in memory only and answers 410
// UPLOAD_GONE once it has forgotten it (3 h, or a deploy); `withUpload` then sends it again, once.
import { MUSIC_CHUNK_BYTES } from "@boardgames/core/protocol";
import { ApiError } from "../../../lib/api-fetch";
import { blobToBase64 } from "./wav";

export interface UploadApi {
  uploadStart: (b: {
    bytes: number;
    chunks: number;
    sha256: string;
  }) => Promise<{ upload: string }>;
  uploadChunk: (b: {
    upload: string;
    index: number;
    data: string;
  }) => Promise<{ complete: boolean }>;
}

export const chunkCount = (bytes: number, chunk = MUSIC_CHUNK_BYTES) =>
  Math.max(1, Math.ceil(bytes / chunk));

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A failure worth retrying: the network, a timeout, a 429 or a 5xx — never a 4xx about the request. */
export const retryable = (e: unknown) =>
  !(e instanceof ApiError) || e.status === 429 || e.status >= 500;

export async function uploadRecording(
  wav: Blob,
  api: UploadApi,
  opts: {
    onProgress?: (sent: number, of: number) => void;
    sleep?: (ms: number) => Promise<void>;
    tries?: number;
  } = {},
): Promise<string> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const tries = opts.tries ?? 4;
  const chunks = chunkCount(wav.size);
  const { upload } = await api.uploadStart({
    bytes: wav.size,
    chunks,
    sha256: await sha256Hex(wav),
  });
  for (let i = 0; i < chunks; i++) {
    const data = await blobToBase64(wav.slice(i * MUSIC_CHUNK_BYTES, (i + 1) * MUSIC_CHUNK_BYTES));
    for (let attempt = 1; ; attempt++) {
      try {
        await api.uploadChunk({ upload, index: i, data });
        break;
      } catch (e) {
        if (attempt >= tries || !retryable(e)) throw e;
        await sleep(1000 * 2 ** (attempt - 1));
      }
    }
    opts.onProgress?.(i + 1, chunks);
  }
  return upload;
}

/** Runs `step` with an upload id; if the server has forgotten the upload (410), uploads again once. */
export async function withUpload<T>(
  current: string | null,
  upload: () => Promise<string>,
  step: (id: string) => Promise<T>,
): Promise<{ result: T; upload: string }> {
  let id = current ?? (await upload());
  try {
    return { result: await step(id), upload: id };
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 410) throw e;
    id = await upload();
    return { result: await step(id), upload: id };
  }
}

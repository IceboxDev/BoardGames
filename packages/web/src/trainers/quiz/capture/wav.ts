// 16-bit mono PCM ↔ WAV for Quiz Capture.

/** A RIFF/WAVE header for `samples` 16-bit mono samples at `rate`. */
function header(samples: number, rate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44);
  const v = new DataView(buf);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, "RIFF");
  v.setUint32(4, 36 + samples * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, samples * 2, true);
  return buf;
}

export function wavBlob(pcm: Int16Array, rate: number): Blob {
  return new Blob([header(pcm.length, rate), pcm.slice().buffer as ArrayBuffer], {
    type: "audio/wav",
  });
}

/** One WAV from raw 16-bit PCM pieces (the music round's saved chunks), without copying them. */
export function wavFromParts(parts: Blob[], rate: number): Blob {
  const bytes = parts.reduce((n, p) => n + p.size, 0);
  return new Blob([header(Math.floor(bytes / 2), rate), ...parts], { type: "audio/wav" });
}

/** Base64 of a blob, without building a giant string by hand (a music round is ~48 MB). */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result);
      resolve(s.slice(s.indexOf(",") + 1));
    };
    r.onerror = () => reject(r.error ?? new Error("could not read the recording"));
    r.readAsDataURL(blob);
  });
}

/** Halve the rate by averaging pairs (16 kHz → 8 kHz): the audio check's upload, half the mobile data. */
export function halve(pcm: Int16Array): Int16Array {
  const out = new Int16Array(Math.floor(pcm.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = ((pcm[2 * i] ?? 0) + (pcm[2 * i + 1] ?? 0)) / 2;
  return out;
}

/** The last `count` samples of a ring buffer that has had `written` samples in total. */
export function tailOfRing(ring: Int16Array, written: number, count: number): Int16Array {
  const avail = Math.min(written, ring.length, Math.max(0, Math.round(count)));
  const out = new Int16Array(avail);
  for (let i = 0; i < avail; i++) out[i] = ring[(written - avail + i) % ring.length] ?? 0;
  return out;
}

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { UPLOAD_TTL_MS, UPLOAD_USER_CAP_BYTES, UploadError, UploadStore } from "./uploads.ts";

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const data = Buffer.from("RIFF....WAVE fmt the whole recording, in three pieces");
const parts = [data.subarray(0, 10), data.subarray(10, 30), data.subarray(30)];

describe("UploadStore", () => {
  it("assembles chunks sent out of order and twice, and checks the sha256", () => {
    const s = new UploadStore();
    const id = s.start("me", { bytes: data.length, chunks: 3, sha256: sha(data) });
    expect(s.chunk("me", id, 2, parts[2] as Buffer)).toEqual({
      received: 1,
      of: 3,
      complete: false,
    });
    s.chunk("me", id, 0, parts[0] as Buffer);
    s.chunk("me", id, 0, parts[0] as Buffer);
    expect(() => s.buffer("me", id)).toThrow(/missing chunk\(s\) 1/);
    expect(s.chunk("me", id, 1, parts[1] as Buffer).complete).toBe(true);
    expect(s.buffer("me", id).equals(data)).toBe(true);
    expect(s.buffer("me", id).equals(data)).toBe(true);
    expect(s.chunk("me", id, 1, parts[1] as Buffer).complete).toBe(true);
  });

  it("refuses a recording that does not match its checksum", () => {
    const s = new UploadStore();
    const id = s.start("me", { bytes: data.length, chunks: 1, sha256: "0".repeat(64) });
    s.chunk("me", id, 0, data);
    expect(() => s.buffer("me", id)).toThrow(UploadError);
    try {
      s.buffer("me", id);
    } catch (e) {
      expect((e as UploadError).code).toBe("UPLOAD_CHECKSUM");
    }
  });

  it("is invisible to another admin, and gone after its time", () => {
    let now = 1_000;
    const s = new UploadStore(() => now);
    const id = s.start("me", { bytes: data.length, chunks: 1, sha256: sha(data) });
    expect(() => s.chunk("someone-else", id, 0, data)).toThrow(/upload not found/);
    now += UPLOAD_TTL_MS + 1;
    expect(() => s.chunk("me", id, 0, data)).toThrow(/upload not found/);
  });

  it("makes room by dropping the admin's oldest upload, never past the cap", () => {
    let now = 1_000;
    const s = new UploadStore(() => now);
    const big = Math.floor(UPLOAD_USER_CAP_BYTES * 0.6);
    const first = s.start("me", { bytes: big, chunks: 1, sha256: sha(data) });
    now += 1;
    s.start("me", { bytes: big, chunks: 1, sha256: sha(data) });
    expect(() => s.chunk("me", first, 0, data)).toThrow(/upload not found/);
    expect(() =>
      s.start("me", { bytes: UPLOAD_USER_CAP_BYTES + 1, chunks: 1, sha256: sha(data) }),
    ).toThrow(/cap/);
  });

  it("rejects a chunk index outside the declared count", () => {
    const s = new UploadStore();
    const id = s.start("me", { bytes: data.length, chunks: 2, sha256: sha(data) });
    expect(() => s.chunk("me", id, 2, data)).toThrow(/outside 0–1/);
  });
});

import { describe, expect, it } from "vitest";
import { halve, tailOfRing, wavBlob, wavFromParts } from "./wav";

describe("wav helpers", () => {
  it("writes a 44-byte header before the samples", async () => {
    const blob = wavBlob(Int16Array.from([1, -1, 2]), 16000);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes.length).toBe(44 + 6);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
    expect(new DataView(bytes.buffer).getUint32(24, true)).toBe(16000);
  });
  it("halves the rate by averaging pairs", () => {
    expect([...halve(Int16Array.from([2, 4, 10, 20, 7]))]).toEqual([3, 15]);
  });
  it("reads the tail of a wrapped ring in order", () => {
    const ring = Int16Array.from([5, 6, 3, 4]); // 6 written: 1 2 3 4 5 6 → ring holds 5 6 3 4
    expect([...tailOfRing(ring, 6, 3)]).toEqual([4, 5, 6]);
    expect([...tailOfRing(ring, 6, 10)]).toEqual([3, 4, 5, 6]);
  });
  it("joins saved PCM pieces into one WAV with the right length", async () => {
    const a = new Blob([Int16Array.from([1, 2]).buffer]);
    const b = new Blob([Int16Array.from([3]).buffer]);
    const bytes = new Uint8Array(await wavFromParts([a, b], 16000).arrayBuffer());
    expect(bytes.length).toBe(44 + 6);
    expect(new DataView(bytes.buffer).getUint32(40, true)).toBe(6);
    expect([...new Int16Array(bytes.buffer.slice(44))]).toEqual([1, 2, 3]);
  });
});

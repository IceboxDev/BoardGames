import { MUSIC_CHUNK_BYTES } from "@boardgames/core/protocol";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../../lib/api-fetch";
import { chunkCount, uploadRecording, withUpload } from "./upload";

const noSleep = async () => {};

describe("music upload", () => {
  it("cuts a recording into ≤ 3 MB chunks", () => {
    expect(chunkCount(1)).toBe(1);
    expect(chunkCount(MUSIC_CHUNK_BYTES)).toBe(1);
    expect(chunkCount(MUSIC_CHUNK_BYTES + 1)).toBe(2);
    expect(chunkCount(48 * 1024 * 1024)).toBe(16);
  });

  it("sends every chunk once, retrying a dropped one, with the recording's sha256", async () => {
    const wav = new Blob([new Uint8Array(MUSIC_CHUNK_BYTES + 10)]);
    const sent: number[] = [];
    let failOnce = true;
    let declared = "";
    const id = await uploadRecording(
      wav,
      {
        uploadStart: async (b) => {
          declared = b.sha256;
          expect(b).toMatchObject({ bytes: wav.size, chunks: 2 });
          return { upload: "up-1" };
        },
        uploadChunk: async (b) => {
          if (b.index === 1 && failOnce) {
            failOnce = false;
            throw new TypeError("Failed to fetch");
          }
          sent.push(b.index);
          return { complete: b.index === 1 };
        },
      },
      { sleep: noSleep },
    );
    expect(id).toBe("up-1");
    expect(sent).toEqual([0, 1]);
    expect(declared).toMatch(/^[0-9a-f]{64}$/);
  });

  it("gives up on a 4xx about the request at once", async () => {
    let calls = 0;
    await expect(
      uploadRecording(
        new Blob([new Uint8Array(10)]),
        {
          uploadStart: async () => ({ upload: "up-1" }),
          uploadChunk: async () => {
            calls++;
            throw new ApiError(400, "bad chunk");
          },
        },
        { sleep: noSleep },
      ),
    ).rejects.toBeInstanceOf(ApiError);
    expect(calls).toBe(1);
  });

  it("uploads again once when the server has forgotten the upload", async () => {
    let uploads = 0;
    const steps: string[] = [];
    const { result, upload } = await withUpload(
      "up-old",
      async () => `up-${++uploads}`,
      async (id) => {
        steps.push(id);
        if (id === "up-old") throw new ApiError(410, "gone", "UPLOAD_GONE");
        return "cut";
      },
    );
    expect(result).toBe("cut");
    expect(upload).toBe("up-1");
    expect(steps).toEqual(["up-old", "up-1"]);
  });
});

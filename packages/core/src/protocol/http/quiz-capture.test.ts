import { describe, expect, it } from "vitest";
import {
  CaptureRoundSchema,
  MUSIC_CHUNK_BYTES,
  MusicConfirmRequestSchema,
  MusicJobSchema,
  MusicListenResponseSchema,
  MusicRevealRequestSchema,
  MusicUploadChunkRequestSchema,
  MusicUploadStartRequestSchema,
  QuizAudioPassRequestSchema,
  QuizDetectRequestSchema,
  QuizPolishResponseSchema,
  QuizQuestionsResponseSchema,
  SaveCaptureRoundRequestSchema,
} from "./quiz-capture.ts";

const path = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  r.error?.issues[0]?.path.join(".");

describe("quiz capture protocol", () => {
  it("parses a detect request and fills defaults", () => {
    const r = QuizDetectRequestSchema.parse({ round: 2, n: 6, a: "[3s] Question one.", known: [] });
    expect(r.mode).toBe("quiz");
    expect(r.b).toBe("");
  });
  it("rejects a round number of 0 and a slot count over 30", () => {
    expect(path(QuizDetectRequestSchema.safeParse({ round: 0, n: 6, a: "", known: [] }))).toBe(
      "round",
    );
    expect(path(QuizDetectRequestSchema.safeParse({ round: 1, n: 31, a: "", known: [] }))).toBe(
      "n",
    );
  });
  it("needs one or two audio tracks keyed a/b", () => {
    const wav = "U".repeat(100);
    expect(
      QuizAudioPassRequestSchema.safeParse({
        round: 1,
        n: 6,
        known: [],
        tracks: [{ key: "a", wav }],
      }).success,
    ).toBe(true);
    expect(
      path(
        QuizAudioPassRequestSchema.safeParse({
          round: 1,
          n: 6,
          known: [],
          tracks: [{ key: "c", wav }],
        }),
      ),
    ).toBe("tracks.0.key");
    expect(
      path(QuizAudioPassRequestSchema.safeParse({ round: 1, n: 6, known: [], tracks: [] })),
    ).toBe("tracks");
  });
  it("saves a round with a night date and nullable slots", () => {
    const ok = SaveCaptureRoundRequestSchema.safeParse({
      night: "2026-11-23",
      round: 3,
      kind: "quiz",
      slots: [{ text: "Who is the current mayor of Munich?", src: "audio" }, null],
      startedAt: 1,
      endedAt: 2,
    });
    expect(ok.success).toBe(true);
    expect(
      path(
        SaveCaptureRoundRequestSchema.safeParse({
          night: "23.11.2026",
          round: 3,
          kind: "quiz",
          slots: [],
          startedAt: null,
          endedAt: null,
        }),
      ),
    ).toBe("night");
  });
  it("a confirmation needs text", () => {
    expect(
      path(
        MusicConfirmRequestSchema.safeParse({ night: "2026-11-23", round: 7, n: 3, text: "  " }),
      ),
    ).toBe("text");
  });
  it("a job has a known status", () => {
    const base = {
      id: "j",
      seg: "s",
      progress: { stage: "x", done: 0, total: 1 },
      startedAt: "t",
      run: null,
      error: null,
    };
    expect(MusicJobSchema.safeParse({ ...base, status: "running" }).success).toBe(true);
    expect(path(MusicJobSchema.safeParse({ ...base, status: "paused" }))).toBe("status");
  });
  it("a music upload declares its size, chunk count and sha256", () => {
    const sha = "a".repeat(64);
    expect(
      MusicUploadStartRequestSchema.safeParse({ bytes: 1000, chunks: 1, sha256: sha }).success,
    ).toBe(true);
    expect(
      path(MusicUploadStartRequestSchema.safeParse({ bytes: 1000, chunks: 1, sha256: "xyz" })),
    ).toBe("sha256");
    expect(
      path(MusicUploadStartRequestSchema.safeParse({ bytes: 1000, chunks: 65, sha256: sha })),
    ).toBe("chunks");
  });
  it("a chunk is at most one chunk of base64", () => {
    const ok = "A".repeat(Math.ceil((MUSIC_CHUNK_BYTES * 4) / 3));
    expect(
      MusicUploadChunkRequestSchema.safeParse({ upload: "u-12345678", index: 0, data: ok }).success,
    ).toBe(true);
    expect(
      path(
        MusicUploadChunkRequestSchema.safeParse({
          upload: "u-12345678",
          index: 0,
          data: `${ok}AAAAAAAAAAAA`,
        }),
      ),
    ).toBe("data");
  });
  it("the reveal names an upload, not the audio itself", () => {
    expect(MusicRevealRequestSchema.parse({ seg: "s", upload: "u-12345678" }).samples).toBe(2);
    expect(path(MusicRevealRequestSchema.safeParse({ seg: "s", wav: "AAAA" }))).toBe("upload");
  });
  it("category is optional everywhere and defaults to null", () => {
    expect(
      QuizQuestionsResponseSchema.parse({
        round: 1,
        questions: [],
        dropped: [],
        ms: 1,
        prompt: "p",
      }).category,
    ).toBeNull();
    expect(
      QuizQuestionsResponseSchema.parse({
        round: 1,
        questions: [],
        dropped: [],
        ms: 1,
        prompt: "p",
        category: "Geography",
      }).category,
    ).toBe("Geography");
    expect(
      QuizPolishResponseSchema.parse({ questions: [], changes: [], rejected: [] }).category,
    ).toBeNull();
    const round = {
      night: "2026-12-07",
      round: 1,
      kind: "quiz",
      slots: [],
      startedAt: null,
      endedAt: null,
      acceptedRun: null,
      updatedAt: "t",
    };
    expect(CaptureRoundSchema.parse(round)).toMatchObject({ category: null, categorySource: null });
    expect(path(CaptureRoundSchema.safeParse({ ...round, categorySource: "guess" }))).toBe(
      "categorySource",
    );
  });

  it("music listening carries the host's category and task; the reveal takes the live task", () => {
    const heard = {
      starts: [{ at: 3.2, number: 1 }],
      category: "Film Songs",
      task: "the film",
      ms: 900,
    };
    expect(MusicListenResponseSchema.parse(heard).task).toBe("the film");
    expect(MusicListenResponseSchema.parse({ starts: [], ms: 1 }).task).toBeUndefined();
    expect(path(MusicListenResponseSchema.safeParse({ ...heard, task: 7 }))).toBe("task");
    const reveal = { seg: "s1", upload: "up-12345678", task: "the film" };
    expect(MusicRevealRequestSchema.parse(reveal).task).toBe("the film");
    expect(path(MusicRevealRequestSchema.safeParse({ ...reveal, task: "x".repeat(201) }))).toBe(
      "task",
    );
  });
});

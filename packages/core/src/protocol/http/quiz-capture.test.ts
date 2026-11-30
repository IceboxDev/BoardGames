import { describe, expect, it } from "vitest";
import {
  MusicConfirmRequestSchema,
  MusicJobSchema,
  QuizAudioPassRequestSchema,
  QuizDetectRequestSchema,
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
});

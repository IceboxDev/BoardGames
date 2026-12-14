// Every Quiz Capture request: typed by the shared schemas, and each with a deadline — a hung call must
// never leave the screen waiting for the rest of a round.
import {
  type CaptureKind,
  CaptureRoundsResponseSchema,
  type CaptureSlot,
  CaptureSlotSchema,
  MusicAcceptResponseSchema,
  MusicJobSchema,
  MusicListenResponseSchema,
  MusicSegmentResponseSchema,
  MusicUploadChunkResponseSchema,
  MusicUploadStartResponseSchema,
  OkResponseSchema,
  PictureJobSchema,
  PictureRoundsResponseSchema,
  type QuizAudioPassRequest,
  QuizCaptureTokenSchema,
  type QuizDetectRequest,
  QuizPolishResponseSchema,
  QuizQuestionsResponseSchema,
} from "@boardgames/core/protocol";
import { z } from "zod";
import { apiFetch } from "../../../lib/api-fetch";

const P = "/api/admin/quiz-capture";
const within = (ms: number) => AbortSignal.timeout(ms);

export const captureApi = {
  token: () => apiFetch(`${P}/token`, { response: QuizCaptureTokenSchema, signal: within(10000) }),
  detect: (body: QuizDetectRequest) =>
    apiFetch(`${P}/detect`, {
      method: "POST",
      body,
      response: QuizQuestionsResponseSchema,
      signal: within(15000),
    }),
  audioPass: (body: QuizAudioPassRequest) =>
    apiFetch(`${P}/audio-pass`, {
      method: "POST",
      body,
      response: QuizQuestionsResponseSchema,
      signal: within(95000),
    }),
  polish: (questions: string[]) =>
    apiFetch(`${P}/polish`, {
      method: "POST",
      body: { questions },
      response: QuizPolishResponseSchema,
      signal: within(45000),
    }),
  saveRound: (body: {
    night: string;
    round: number;
    kind: CaptureKind;
    slots: (CaptureSlot | null)[];
    startedAt: number | null;
    endedAt: number | null;
    category?: string | null;
    categorySource?: "host" | "questions" | null;
  }) =>
    apiFetch(`${P}/rounds`, {
      method: "POST",
      body,
      response: OkResponseSchema,
      signal: within(20000),
    }),
  rounds: (night: string) =>
    apiFetch(`${P}/rounds?night=${encodeURIComponent(night)}`, {
      response: CaptureRoundsResponseSchema,
      signal: within(15000),
    }),
  note: (text: string) =>
    apiFetch(`${P}/note`, {
      method: "POST",
      body: { text: text.slice(0, 400) },
      response: z.unknown(),
      signal: within(10000),
    }),
  uploadStart: (body: { bytes: number; chunks: number; sha256: string }) =>
    apiFetch(`${P}/music/upload/start`, {
      method: "POST",
      body,
      response: MusicUploadStartResponseSchema,
      signal: within(20000),
    }),
  uploadChunk: (body: { upload: string; index: number; data: string }) =>
    apiFetch(`${P}/music/upload/chunk`, {
      method: "POST",
      body,
      response: MusicUploadChunkResponseSchema,
      signal: within(60000),
    }),
  segment: (body: { night: string; round: number; n: number; upload: string }) =>
    apiFetch(`${P}/music/segment`, {
      method: "POST",
      body,
      response: MusicSegmentResponseSchema,
      signal: within(400000),
    }),
  reveal: (body: { seg: string; upload: string; samples?: number; task?: string | null }) =>
    apiFetch(`${P}/music/reveal`, {
      method: "POST",
      body,
      response: MusicJobSchema,
      signal: within(30000),
    }),
  job: (id: string) =>
    apiFetch(`${P}/music/job?id=${encodeURIComponent(id)}`, {
      response: MusicJobSchema,
      signal: within(15000),
    }),
  accept: (body: { night: string; round: number; run: string }) =>
    apiFetch(`${P}/music/accept`, {
      method: "POST",
      body,
      response: MusicAcceptResponseSchema,
      signal: within(20000),
    }),
  confirm: (body: { night: string; round: number; n: number; text: string }) =>
    apiFetch(`${P}/music/confirm`, {
      method: "POST",
      body,
      response: CaptureSlotSchema,
      signal: within(20000),
    }),
  pictures: (body: { night: string; afterRound: number; image: string }) =>
    apiFetch(`${P}/pictures`, {
      method: "POST",
      body,
      response: PictureJobSchema,
      signal: within(120000),
    }),
  pictureJob: (id: string) =>
    apiFetch(`${P}/pictures/job?id=${encodeURIComponent(id)}`, {
      response: PictureJobSchema,
      signal: within(15000),
    }),
  pictureRounds: (night: string) =>
    apiFetch(`${P}/pictures?night=${encodeURIComponent(night)}`, {
      response: PictureRoundsResponseSchema,
      signal: within(15000),
    }),
  musicListen: (body: { round: number; wav: string; seconds: number }) =>
    apiFetch(`${P}/music/listen`, {
      method: "POST",
      body,
      response: MusicListenResponseSchema,
      signal: within(60000),
    }),
};

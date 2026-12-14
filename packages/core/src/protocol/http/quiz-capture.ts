// Quiz Capture (admin): the phone at a pub quiz streams the host's voice to Gemini Live, the server
// finds the questions, confirms them from the audio and keeps each round. Music rounds are cut into
// clips and revealed (songs named) after the quiz. Routes under /api/admin/quiz-capture.
import { z } from "zod";

export const CaptureKindSchema = z.enum(["quiz", "music"]);
const NightSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const RoundNo = z.number().int().min(1).max(99);
const SlotCount = z.number().int().min(1).max(30);
/** An upload id from /music/upload/start. A music round's recording (≈ 48 MB for 25 min) travels in
 *  chunks of ≤ 4 MB, never as one request: no proxy limit is in play, and a dropped connection costs one
 *  chunk, not the round (2026-11-30: a quarter of the phone's bigger requests failed on the pub's network). */
const UploadId = z.string().min(8).max(64);
export const MUSIC_CHUNK_BYTES = 3 * 1024 * 1024;

export const QuizCaptureTokenSchema = z.object({ token: z.string().min(1) });

export const CapturedQuestionSchema = z.object({
  n: z.number().int(),
  text: z.string(),
  complete: z.boolean(),
});
export const KnownQuestionSchema = z.object({ n: z.number().int(), text: z.string().max(400) });

export const QuizDetectRequestSchema = z.object({
  mode: CaptureKindSchema.default("quiz"),
  round: RoundNo,
  n: SlotCount,
  a: z.string().max(200_000),
  b: z.string().max(200_000).default(""),
  known: z.array(KnownQuestionSchema).max(30),
});
export const QuizAudioPassRequestSchema = z.object({
  round: RoundNo,
  n: SlotCount,
  known: z.array(KnownQuestionSchema).max(30),
  tracks: z
    .array(z.object({ key: z.enum(["a", "b"]), wav: z.string().min(64).max(30_000_000) }))
    .min(1)
    .max(2),
});
export const QuizQuestionsResponseSchema = z.object({
  round: RoundNo,
  questions: z.array(CapturedQuestionSchema),
  dropped: z.array(z.object({ n: z.unknown(), text: z.string(), why: z.string() })),
  ms: z.number(),
  prompt: z.string(),
  /** The round's category when the host was heard naming it ("Geography"), else null. */
  category: z.string().max(80).nullable().default(null),
});

export const QuizPolishRequestSchema = z.object({
  questions: z.array(z.string().max(400)).max(30),
});
export const QuizPolishResponseSchema = z.object({
  questions: z.array(z.string()),
  changes: z.array(z.object({ i: z.number(), before: z.string(), after: z.string() })),
  rejected: z.array(
    z.object({ i: z.number(), before: z.string(), after: z.unknown(), why: z.string().optional() }),
  ),
  /** A category guessed from the questions themselves (used only when the host named none). */
  category: z.string().max(80).nullable().default(null),
});

export const CaptureSlotSchema = z.object({
  text: z.string().max(400),
  src: z.enum(["live", "audio", "person"]),
  at: z.union([z.number(), z.string()]).optional(),
  misses: z.number().optional(),
  heard: z.string().max(400).optional(),
  confirmed: z.boolean().optional(),
  run: z.string().optional(),
  confidence: z.number().optional(),
  was: z.string().optional(),
});
export const CaptureRoundSchema = z.object({
  night: NightSchema,
  round: RoundNo,
  kind: CaptureKindSchema,
  slots: z.array(CaptureSlotSchema.nullable()).max(30),
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
  acceptedRun: z.string().nullable(),
  updatedAt: z.string(),
  category: z.string().max(80).nullable().default(null),
  categorySource: z.enum(["host", "questions"]).nullable().default(null),
});
export const SaveCaptureRoundRequestSchema = z.object({
  night: NightSchema,
  round: RoundNo,
  kind: CaptureKindSchema,
  slots: z.array(CaptureSlotSchema.nullable()).max(30),
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
  category: z.string().max(80).nullable().default(null),
  categorySource: z.enum(["host", "questions"]).nullable().default(null),
});
export const CaptureRoundsQuerySchema = z.object({ night: NightSchema.optional() });
export const CaptureRoundsResponseSchema = z.object({ rounds: z.array(CaptureRoundSchema) });
export const CaptureNoteRequestSchema = z.object({ text: z.string().max(400) });

// ── Music ──
export const MusicClipSchema = z.object({
  n: z.number().int(),
  start: z.number(),
  end: z.number(),
  takes: z.number().int(),
  bars: z.array(z.number()),
});
export const MusicSegmentRequestSchema = z.object({
  night: NightSchema,
  round: RoundNo,
  n: SlotCount,
  upload: UploadId,
});
export const MusicSegmentResponseSchema = z.object({
  seg: z.string(),
  clips: z.array(MusicClipSchema),
  notes: z.array(z.string()),
});
export const MusicRevealRequestSchema = z.object({
  seg: z.string().min(1),
  upload: UploadId,
  samples: z.number().int().min(1).max(4).default(2),
  /** What the host asked for each clip, as the phone heard it live (used when the reveal can't hear it). */
  task: z.string().max(200).nullable().optional(),
});
export const MusicUploadStartRequestSchema = z.object({
  bytes: z
    .number()
    .int()
    .min(44)
    .max(120 * 1024 * 1024),
  chunks: z.number().int().min(1).max(64),
  /** sha256 of the whole WAV, hex: the server checks the assembled file against it. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export const MusicUploadStartResponseSchema = z.object({ upload: UploadId });
export const MusicUploadChunkRequestSchema = z.object({
  upload: UploadId,
  index: z.number().int().min(0).max(63),
  /** Base64 of ≤ MUSIC_CHUNK_BYTES raw bytes. */
  data: z
    .string()
    .min(4)
    .max(Math.ceil((MUSIC_CHUNK_BYTES * 4) / 3) + 8),
});
export const MusicUploadChunkResponseSchema = z.object({
  received: z.number().int(),
  of: z.number().int(),
  complete: z.boolean(),
});
const SourceSchema = z.object({ title: z.string(), uri: z.string() });
export const MusicAnswerSchema = z.object({
  n: z.number().int(),
  title: z.string(),
  artist: z.string(),
  /** The answer to what the round actually asks when that isn't the song itself (e.g. the film it is from). */
  answer: z.string().nullable().optional(),
  /** Agreement between this run's sources (share of vote weight), not a calibrated probability. */
  confidence: z.number(),
  bars: z.array(z.number()).optional(),
  heard: z.string().optional(),
  searchedVotes: z.number().int().optional(),
  independentSources: z.number().int().optional(),
  unanimous: z.boolean().optional(),
  sources: z.array(SourceSchema).optional(),
  votes: z
    .array(
      z.object({
        title: z.string(),
        artist: z.string(),
        weight: z.number(),
        votes: z.array(z.string()),
      }),
    )
    .optional(),
  alternatives: z.array(z.string()).optional(),
  errors: z.array(z.string()).optional(),
});
export const MusicJobSchema = z.object({
  id: z.string(),
  seg: z.string(),
  status: z.enum(["running", "done", "failed", "cancelled"]),
  progress: z.object({ stage: z.string(), done: z.number(), total: z.number() }),
  startedAt: z.string(),
  run: z.string().nullable(),
  error: z.string().nullable(),
  answers: z.array(MusicAnswerSchema).optional(),
  notes: z.array(z.string()).optional(),
  searchOk: z.boolean().optional(),
  /** What the host asks the teams to name for each clip, as heard in the recording (null: not heard). */
  task: z.string().nullable().optional(),
});
export const MusicJobQuerySchema = z.object({ id: z.string().min(1) });
export const MusicAcceptRequestSchema = z.object({
  night: NightSchema,
  round: RoundNo,
  run: z.string().min(1),
});
export const MusicAcceptResponseSchema = z.object({
  slots: z.array(CaptureSlotSchema.nullable()),
  kept: z.array(z.number().int()),
});
export const MusicConfirmRequestSchema = z.object({
  night: NightSchema,
  round: RoundNo,
  n: z.number().int().min(1).max(30),
  text: z.string().trim().min(1).max(200),
});

export const CaptureUsageSchema = z.object({
  since: z.string().nullable(),
  byCall: z.record(
    z.string(),
    z.object({
      calls: z.number(),
      failed: z.number(),
      searched: z.number(),
      promptTokens: z.number(),
      outputTokens: z.number(),
      thoughtTokens: z.number(),
    }),
  ),
  searchOk: z.boolean(),
});

export type CaptureKind = z.infer<typeof CaptureKindSchema>;
export type CaptureSlot = z.infer<typeof CaptureSlotSchema>;
export type CaptureRound = z.infer<typeof CaptureRoundSchema>;
export type QuizDetectRequest = z.input<typeof QuizDetectRequestSchema>;
export type QuizAudioPassRequest = z.infer<typeof QuizAudioPassRequestSchema>;
export type QuizQuestionsResponse = z.infer<typeof QuizQuestionsResponseSchema>;
export type MusicAnswer = z.infer<typeof MusicAnswerSchema>;
export type MusicJob = z.infer<typeof MusicJobSchema>;
export type MusicClip = z.infer<typeof MusicClipSchema>;

// ── Picture rounds (photographed after answering) ──
export const PictureRoundRequestSchema = z.object({
  night: NightSchema,
  /** The question round this picture round followed. */
  afterRound: RoundNo,
  /** The photo of the answered sheet, JPEG as base64 (the phone shrinks it to ≤ 2400 px first). */
  image: z.string().min(100).max(12_000_000),
});
export const PictureMatchSchema = z.object({
  kind: z.enum(["exact", "partial", "similar", "search"]),
  imageUrl: z.string().nullable(),
  pageUrl: z.string().nullable(),
  pageTitle: z.string().nullable(),
});
export const PictureItemSchema = z.object({
  n: z.number().int(),
  /** Where the picture sits on the paper (0-based), so the phone can lay answers out like the sheet. */
  row: z.number().int().optional(),
  col: z.number().int().optional(),
  /** The picture as cut from the photo of the sheet (JPEG data URL). */
  crop: z.string(),
  /** What the picture shows, in a few words, and the answer the paper asks for. */
  shows: z.string(),
  identified: z.string().nullable(),
  /** The table's handwritten answer. */
  ourAnswer: z.string().nullable(),
  ourAnswerStatus: z.enum(["readable", "unreadable", "empty"]),
  matches: z.array(PictureMatchSchema),
  bestGuess: z.string().nullable(),
  errors: z.array(z.string()),
});
export const PictureRoundSchema = z.object({
  id: z.string(),
  night: NightSchema,
  afterRound: RoundNo,
  task: z.string().nullable(),
  items: z.array(PictureItemSchema),
  /** "vision" = reverse image search (Cloud Vision web detection); "search" = text search only. */
  matching: z.enum(["vision", "search"]),
  createdAt: z.string(),
});
export const PictureJobSchema = z.object({
  id: z.string(),
  status: z.enum(["running", "done", "failed"]),
  progress: z.object({ stage: z.string(), done: z.number(), total: z.number() }),
  error: z.string().nullable(),
  result: PictureRoundSchema.optional(),
});
export const PictureRoundsResponseSchema = z.object({ pictures: z.array(PictureRoundSchema) });
export type PictureRound = z.infer<typeof PictureRoundSchema>;
export type PictureItem = z.infer<typeof PictureItemSchema>;
export type PictureJob = z.infer<typeof PictureJobSchema>;

// ── Music: song starts from the audio itself (the live transcript is nearly empty over music) ──
export const MusicListenRequestSchema = z.object({
  round: RoundNo,
  /** The last stretch of the recording (8 kHz WAV, base64) and how long it is. */
  wav: z.string().min(64).max(12_000_000),
  seconds: z.number().min(1).max(300),
});
export const MusicListenResponseSchema = z.object({
  /** Where a new song clip starts, in seconds from the start of the sent audio; `number` = the host's
   *  announced number for it, or null. */
  starts: z.array(z.object({ at: z.number(), number: z.number().int().nullable() })),
  /** The host's words about the round in this stretch, if any: its title, and what to name for each clip. */
  category: z.string().nullable().optional(),
  task: z.string().nullable().optional(),
  ms: z.number(),
});

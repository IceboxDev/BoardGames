// Quiz Capture (admin): the phone at a pub quiz streams the host's voice to Gemini Live, the server
// finds the questions, confirms them from the audio and keeps each round. Music rounds are cut into
// clips and revealed (songs named) after the quiz. Routes under /api/admin/quiz-capture.
import { z } from "zod";

export const CaptureKindSchema = z.enum(["quiz", "music"]);
const NightSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const RoundNo = z.number().int().min(1).max(99);
const SlotCount = z.number().int().min(1).max(30);
/** Base64 WAV (16-bit mono PCM). The music round's recording is ≈ 64 MB as base64. */
const WavBase64 = z.string().min(64).max(90_000_000);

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
});
export const SaveCaptureRoundRequestSchema = z.object({
  night: NightSchema,
  round: RoundNo,
  kind: CaptureKindSchema,
  slots: z.array(CaptureSlotSchema.nullable()).max(30),
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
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
  wav: WavBase64,
});
export const MusicSegmentResponseSchema = z.object({
  seg: z.string(),
  clips: z.array(MusicClipSchema),
  notes: z.array(z.string()),
});
export const MusicRevealRequestSchema = z.object({
  seg: z.string().min(1),
  wav: WavBase64,
  samples: z.number().int().min(1).max(4).default(2),
});
const SourceSchema = z.object({ title: z.string(), uri: z.string() });
export const MusicAnswerSchema = z.object({
  n: z.number().int(),
  title: z.string(),
  artist: z.string(),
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

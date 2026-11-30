// Quiz Capture (admin only, under /api/admin — requireAdmin is applied to the whole prefix in server.ts).
// The phone at a pub quiz: Gemini Live tokens, question detection, audio confirmation, polish, rounds;
// music rounds: cut, reveal job, accept, confirm. Logic in lib/quiz-capture/.
//
//   GET  /quiz-capture/token                Live token (the API key never reaches the phone)
//   POST /quiz-capture/detect               D1/D2 from the live transcripts
//   POST /quiz-capture/audio-pass           A1 from the last stretch of audio
//   POST /quiz-capture/polish               P1 spelling, guarded against rewrites
//   GET  /quiz-capture/rounds?night=        saved rounds
//   POST /quiz-capture/rounds               save a round (confirmed slots are kept)
//   POST /quiz-capture/note                 a line from the phone's log into the server log
//   POST /quiz-capture/music/segment        cut a music round's recording into takes
//   POST /quiz-capture/music/reveal         start the reveal job (202)
//   GET  /quiz-capture/music/job?id=        poll it
//   POST /quiz-capture/music/job/cancel     stop it
//   POST /quiz-capture/music/accept         "Save answers"
//   POST /quiz-capture/music/confirm        a tapped correction (never overwritten)
//   GET  /quiz-capture/usage                calls and tokens since the server started
import {
  CaptureNoteRequestSchema,
  CaptureRoundsQuerySchema,
  CaptureRoundsResponseSchema,
  CaptureSlotSchema,
  CaptureUsageSchema,
  MusicAcceptRequestSchema,
  MusicAcceptResponseSchema,
  MusicConfirmRequestSchema,
  MusicJobQuerySchema,
  MusicJobSchema,
  MusicRevealRequestSchema,
  MusicSegmentRequestSchema,
  MusicSegmentResponseSchema,
  OkResponseSchema,
  QuizAudioPassRequestSchema,
  QuizCaptureTokenSchema,
  QuizDetectRequestSchema,
  QuizPolishRequestSchema,
  QuizPolishResponseSchema,
  QuizQuestionsResponseSchema,
  SaveCaptureRoundRequestSchema,
} from "@boardgames/core/protocol";
import type { Context } from "hono";
import { adminApp } from "../auth/index.ts";
import { getDb } from "../db.ts";
import { errorResponse, zJsonBody, zQuery } from "../lib/error-response.ts";
import { GeminiError, geminiClient, mintLiveToken } from "../lib/quiz-capture/gemini.ts";
import {
  cancelJob,
  getJob,
  jobView,
  segmentRecording,
  startReveal,
} from "../lib/quiz-capture/music.ts";
import { audioPass, detectQuestions, polishQuestions } from "../lib/quiz-capture/quiz.ts";
import { acceptRun, confirmSlot, listRounds, saveRound } from "../lib/quiz-capture/store.ts";

export const adminQuizCaptureRoutes = adminApp();
const night = () => `quiz-${new Date().toISOString().slice(0, 10)}`;

function failed(c: Context, e: unknown) {
  if (e instanceof GeminiError) {
    const status =
      e.kind === "config"
        ? 503
        : e.kind === "timeout"
          ? 504
          : e.kind === "client"
            ? 502
            : e.kind === "rate" || e.kind === "daily"
              ? 429
              : 502;
    console.log(`[quiz-capture] ${c.req.path} failed (${e.kind}): ${e.message}`);
    return errorResponse(
      c,
      status as 429 | 502 | 503 | 504,
      e.message.slice(0, 200),
      `GEMINI_${e.kind.toUpperCase().replace(/-/g, "_")}`,
    );
  }
  console.log(`[quiz-capture] ${c.req.path} failed: ${(e as Error).message}`);
  return errorResponse(
    c,
    400,
    String((e as Error).message ?? e).slice(0, 200),
    "QUIZ_CAPTURE_FAILED",
  );
}

adminQuizCaptureRoutes.get("/quiz-capture/token", async (c) => {
  try {
    return c.json(QuizCaptureTokenSchema.parse({ token: await mintLiveToken() }));
  } catch (e) {
    return failed(c, e);
  }
});

adminQuizCaptureRoutes.post(
  "/quiz-capture/detect",
  zJsonBody(QuizDetectRequestSchema),
  async (c) => {
    const b = c.req.valid("json");
    try {
      const out = await detectQuestions(b, { run: night() });
      return c.json(QuizQuestionsResponseSchema.parse({ ...out, round: b.round }));
    } catch (e) {
      return failed(c, e);
    }
  },
);

adminQuizCaptureRoutes.post(
  "/quiz-capture/audio-pass",
  zJsonBody(QuizAudioPassRequestSchema),
  async (c) => {
    const b = c.req.valid("json");
    try {
      const out = await audioPass(b, { run: night() });
      return c.json(QuizQuestionsResponseSchema.parse({ ...out, round: b.round }));
    } catch (e) {
      return failed(c, e);
    }
  },
);

adminQuizCaptureRoutes.post(
  "/quiz-capture/polish",
  zJsonBody(QuizPolishRequestSchema),
  async (c) => {
    try {
      const out = await polishQuestions(c.req.valid("json").questions, { run: night() });
      if (out.rejected.length)
        console.log(`[quiz-capture] polish kept ${out.rejected.length} question(s) as heard`);
      return c.json(QuizPolishResponseSchema.parse(out));
    } catch (e) {
      return failed(c, e);
    }
  },
);

adminQuizCaptureRoutes.get("/quiz-capture/rounds", zQuery(CaptureRoundsQuerySchema), async (c) => {
  const rounds = await listRounds(getDb(), c.get("user").id, c.req.valid("query").night);
  return c.json(CaptureRoundsResponseSchema.parse({ rounds }));
});

adminQuizCaptureRoutes.post(
  "/quiz-capture/rounds",
  zJsonBody(SaveCaptureRoundRequestSchema),
  async (c) => {
    const b = c.req.valid("json");
    await saveRound(getDb(), c.get("user").id, b);
    console.log(
      `[quiz-capture] ${b.kind} round ${b.round} (${b.night}) saved, ${b.slots.filter(Boolean).length} slots`,
    );
    return c.json(OkResponseSchema.parse({ ok: true }));
  },
);

adminQuizCaptureRoutes.post("/quiz-capture/note", zJsonBody(CaptureNoteRequestSchema), (c) => {
  console.log(`[quiz-capture] page: ${c.req.valid("json").text}`);
  return c.body(null, 204);
});

adminQuizCaptureRoutes.post(
  "/quiz-capture/music/segment",
  zJsonBody(MusicSegmentRequestSchema),
  async (c) => {
    const b = c.req.valid("json");
    try {
      const out = await segmentRecording(getDb(), c.get("user").id, {
        night: b.night,
        round: b.round,
        n: b.n,
        wav: Buffer.from(b.wav, "base64"),
      });
      return c.json(MusicSegmentResponseSchema.parse(out));
    } catch (e) {
      return failed(c, e);
    }
  },
);

adminQuizCaptureRoutes.post(
  "/quiz-capture/music/reveal",
  zJsonBody(MusicRevealRequestSchema),
  (c) => {
    const b = c.req.valid("json");
    const job = startReveal(getDb(), c.get("user").id, {
      seg: b.seg,
      wav: Buffer.from(b.wav, "base64"),
      samples: b.samples,
    });
    return c.json(MusicJobSchema.parse(jobView(job)), 202);
  },
);

adminQuizCaptureRoutes.get("/quiz-capture/music/job", zQuery(MusicJobQuerySchema), (c) => {
  const j = getJob(c.get("user").id, c.req.valid("query").id);
  if (!j) return errorResponse(c, 404, "No such job (a deploy clears running jobs)", "NOT_FOUND");
  return c.json(MusicJobSchema.parse(jobView(j)));
});

adminQuizCaptureRoutes.post(
  "/quiz-capture/music/job/cancel",
  zJsonBody(MusicJobQuerySchema),
  (c) => {
    const j = cancelJob(c.get("user").id, c.req.valid("json").id);
    if (!j) return errorResponse(c, 404, "No such job", "NOT_FOUND");
    return c.json(MusicJobSchema.parse(jobView(j)));
  },
);

adminQuizCaptureRoutes.post(
  "/quiz-capture/music/accept",
  zJsonBody(MusicAcceptRequestSchema),
  async (c) => {
    const b = c.req.valid("json");
    try {
      return c.json(
        MusicAcceptResponseSchema.parse(
          await acceptRun(getDb(), c.get("user").id, b.night, b.round, b.run),
        ),
      );
    } catch (e) {
      return failed(c, e);
    }
  },
);

adminQuizCaptureRoutes.post(
  "/quiz-capture/music/confirm",
  zJsonBody(MusicConfirmRequestSchema),
  async (c) => {
    const b = c.req.valid("json");
    return c.json(
      CaptureSlotSchema.parse(
        await confirmSlot(getDb(), c.get("user").id, b.night, b.round, b.n, b.text),
      ),
    );
  },
);

adminQuizCaptureRoutes.get("/quiz-capture/usage", (c) => {
  const client = geminiClient();
  const recs = client.ledgerRecords();
  const byCall: Record<
    string,
    {
      calls: number;
      failed: number;
      searched: number;
      promptTokens: number;
      outputTokens: number;
      thoughtTokens: number;
    }
  > = {};
  for (const r of recs) {
    const k = `${(r.run ?? "?").split("-")[0]} ${r.label} ${r.model}`;
    const s = byCall[k] ?? {
      calls: 0,
      failed: 0,
      searched: 0,
      promptTokens: 0,
      outputTokens: 0,
      thoughtTokens: 0,
    };
    byCall[k] = s;
    if (r.ok) {
      s.calls++;
      s.searched += r.searched ? 1 : 0;
      s.promptTokens += r.promptTokens ?? 0;
      s.outputTokens += r.outputTokens ?? 0;
      s.thoughtTokens += r.thoughtTokens ?? 0;
    } else s.failed++;
  }
  return c.json(
    CaptureUsageSchema.parse({ since: recs[0]?.at ?? null, byCall, searchOk: client.searchOk() }),
  );
});

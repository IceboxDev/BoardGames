// Board Games Wrapped — a member's own year in review.
//
//   GET  /api/wrapped              → the published editions the viewer has a story in
//   GET  /api/wrapped/:year        → the viewer's story (never anyone else's)
//   POST /api/wrapped/:year/progress → how far they got; finished / shared stamps
//
// Admin (mounted under /api/admin):
//   GET  /wrapped                  → editions + the newest edition's members
//   POST /wrapped/build            → compute (or recompute) a year's draft
//   POST /wrapped/:year/publish | /retract
//   GET  /wrapped/:year/preview/:userId → any member's story, draft included
//   POST /wrapped/:year/verdict/:userId → hand-write or regenerate a verdict
//   GET  /wrapped/:year/cards/:userId   → every card the story could tell, kept and cut
//   POST /wrapped/:year/cards/:userId   → put one card in or take it out (drafts only)

import {
  WrappedAdminCardsResponseSchema,
  WrappedAdminPreviewResponseSchema,
  WrappedAdminResponseSchema,
  WrappedBuildBodySchema,
  WrappedCardBodySchema,
  WrappedEditionSummarySchema,
  WrappedIndexResponseSchema,
  WrappedOkResponseSchema,
  WrappedProgressBodySchema,
  WrappedStoryResponseSchema,
  WrappedVerdictBodySchema,
} from "@boardgames/core/protocol";
import type { Context } from "hono";
import { z } from "zod";
import { adminApp, authedApp } from "../auth/index.ts";
import { getDb } from "../db.ts";
import { logActivity } from "../lib/activity-log.ts";
import { aiAvailable } from "../lib/ai/index.ts";
import { errorResponse, zJsonBody } from "../lib/error-response.ts";
import {
  adminMembers,
  buildDraft,
  listEditions,
  publishedFor,
  readCards,
  readStory,
  saveProgress,
  setCard,
  setStatus,
  setVerdict,
  WrappedError,
} from "../lib/wrapped/store.ts";

const YearSchema = z.coerce.number().int().min(2000).max(2100);

function yearOf(c: Context): number | null {
  const parsed = YearSchema.safeParse(c.req.param("year"));
  return parsed.success ? parsed.data : null;
}

function fail(c: Context, err: unknown) {
  if (err instanceof WrappedError) return errorResponse(c, err.status, err.message, "WRAPPED");
  throw err;
}

// ── Member ─────────────────────────────────────────────────────────────

export const wrappedRoutes = authedApp();

wrappedRoutes.get("/", async (c) => {
  const editions = await publishedFor(getDb(), c.get("user").id);
  return c.json(WrappedIndexResponseSchema.parse({ editions }));
});

wrappedRoutes.get("/:year", async (c) => {
  const year = yearOf(c);
  if (year === null) return errorResponse(c, 400, "bad year", "BAD_REQUEST");
  const stored = await readStory(getDb(), year, c.get("user").id);
  // A draft or retracted edition is invisible to members: same 404 as no story.
  if (!stored || stored.status !== "published") {
    return errorResponse(c, 404, "no Wrapped for that year", "NOT_FOUND");
  }
  c.header("Cache-Control", "private, no-store");
  return c.json(
    WrappedStoryResponseSchema.parse({
      story: stored.story,
      lastSlide: stored.lastSlide,
      finished: stored.finished,
    }),
  );
});

wrappedRoutes.post("/:year/progress", zJsonBody(WrappedProgressBodySchema), async (c) => {
  const year = yearOf(c);
  if (year === null) return errorResponse(c, 400, "bad year", "BAD_REQUEST");
  const userId = c.get("user").id;
  const body = c.req.valid("json");
  const saved = await saveProgress(getDb(), year, userId, body);
  if (!saved) return errorResponse(c, 404, "no Wrapped for that year", "NOT_FOUND");
  if (saved.newlyFinished) logActivity(userId, "wrapped-finished", { year, slides: saved.slides });
  if (saved.newlyShared) logActivity(userId, "wrapped-shared", { year });
  return c.json(WrappedOkResponseSchema.parse({ ok: true }));
});

// ── Admin ──────────────────────────────────────────────────────────────

export const adminWrappedRoutes = adminApp();

adminWrappedRoutes.get("/wrapped", async (c) => {
  const db = getDb();
  const editions = await listEditions(db);
  const members = editions[0] ? await adminMembers(db, editions[0].year) : [];
  return c.json(
    WrappedAdminResponseSchema.parse({ editions, members, aiAvailable: aiAvailable() }),
  );
});

adminWrappedRoutes.post("/wrapped/build", zJsonBody(WrappedBuildBodySchema), async (c) => {
  const body = c.req.valid("json");
  try {
    const { edition } = await buildDraft(getDb(), body);
    logActivity(c.get("user").id, "wrapped-admin", {
      year: body.year,
      action: "build",
      stories: edition.stories,
    });
    return c.json(WrappedEditionSummarySchema.parse(edition));
  } catch (err) {
    return fail(c, err);
  }
});

for (const action of ["publish", "retract"] as const) {
  adminWrappedRoutes.post(`/wrapped/:year/${action}`, async (c) => {
    const year = yearOf(c);
    if (year === null) return errorResponse(c, 400, "bad year", "BAD_REQUEST");
    try {
      const edition = await setStatus(
        getDb(),
        year,
        action === "publish" ? "published" : "retracted",
      );
      logActivity(c.get("user").id, "wrapped-admin", { year, action, stories: edition.stories });
      return c.json(WrappedEditionSummarySchema.parse(edition));
    } catch (err) {
      return fail(c, err);
    }
  });
}

adminWrappedRoutes.get("/wrapped/:year/preview/:userId", async (c) => {
  const year = yearOf(c);
  if (year === null) return errorResponse(c, 400, "bad year", "BAD_REQUEST");
  const stored = await readStory(getDb(), year, c.req.param("userId"));
  if (!stored) return errorResponse(c, 404, "no story", "NOT_FOUND");
  return c.json(WrappedAdminPreviewResponseSchema.parse({ story: stored.story }));
});

adminWrappedRoutes.post(
  "/wrapped/:year/verdict/:userId",
  zJsonBody(WrappedVerdictBodySchema),
  async (c) => {
    const year = yearOf(c);
    if (year === null) return errorResponse(c, 400, "bad year", "BAD_REQUEST");
    const targetUserId = c.req.param("userId");
    try {
      await setVerdict(getDb(), year, targetUserId, c.req.valid("json").text);
      logActivity(c.get("user").id, "wrapped-admin", { year, action: "verdict", targetUserId });
      return c.json(WrappedOkResponseSchema.parse({ ok: true }));
    } catch (err) {
      return fail(c, err);
    }
  },
);

adminWrappedRoutes.get("/wrapped/:year/cards/:userId", async (c) => {
  const year = yearOf(c);
  if (year === null) return errorResponse(c, 400, "bad year", "BAD_REQUEST");
  try {
    const cards = await readCards(getDb(), year, c.req.param("userId"));
    return c.json(WrappedAdminCardsResponseSchema.parse(cards));
  } catch (err) {
    return fail(c, err);
  }
});

adminWrappedRoutes.post(
  "/wrapped/:year/cards/:userId",
  zJsonBody(WrappedCardBodySchema),
  async (c) => {
    const year = yearOf(c);
    if (year === null) return errorResponse(c, 400, "bad year", "BAD_REQUEST");
    const targetUserId = c.req.param("userId");
    const body = c.req.valid("json");
    try {
      const cards = await setCard(getDb(), year, targetUserId, body);
      logActivity(c.get("user").id, "wrapped-admin", {
        year,
        action: body.on ? "card-add" : "card-remove",
        targetUserId,
      });
      return c.json(WrappedAdminCardsResponseSchema.parse(cards));
    } catch (err) {
      return fail(c, err);
    }
  },
);

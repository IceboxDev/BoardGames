// D&D Singleplayer routes, mounted at /api/dnd/solo (behind requireAuth + requireOnline, with their
// own rate limits — see server.ts). Runs are private to their member. Logic lives in
// lib/dnd-solo/runner.ts; these handlers validate, call it and shape the answer.

import {
  BattleRequestSchema,
  BattleResponseSchema,
  CreateRunRequestSchema,
  CreateRunResponseSchema,
  GetRunResponseSchema,
  ListAdventuresResponseSchema,
  ListRunsResponseSchema,
  PlayerActionRequestSchema,
  PlayerActionResponseSchema,
  PostRollResponseSchema,
  PostTurnRequestSchema,
  PostTurnResponseSchema,
  RewindRequestSchema,
  RewindResponseSchema,
  SoloStreamEventSchema,
} from "@boardgames/core/protocol";
import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import { authedApp } from "../auth/index.ts";
import { subscribe } from "../lib/dnd-solo/hub.ts";
import {
  adventures,
  battleCommand,
  beginTurn,
  feed,
  loadRun,
  playerAction,
  rewind,
  rollForTurn,
  runView,
  SoloError,
  startRun,
  summaries,
} from "../lib/dnd-solo/runner.ts";
import { getTurn, listCommands, setRunStatus } from "../lib/dnd-solo/store.ts";
import { errorResponse, zJsonBody } from "../lib/error-response.ts";

export const dndSoloRoutes = authedApp();

function fail(c: Context, err: unknown) {
  if (err instanceof SoloError) return errorResponse(c, err.status, err.message, err.code);
  throw err;
}

dndSoloRoutes.get("/adventures", async (c) => {
  return c.json(ListAdventuresResponseSchema.parse({ adventures: await adventures() }));
});

dndSoloRoutes.get("/runs", async (c) => {
  return c.json(ListRunsResponseSchema.parse({ runs: await summaries(c.get("user").id) }));
});

dndSoloRoutes.post("/runs", zJsonBody(CreateRunRequestSchema), async (c) => {
  try {
    const runId = await startRun(c.get("user").id, c.req.valid("json"));
    return c.json(CreateRunResponseSchema.parse({ runId }), 201);
  } catch (err) {
    return fail(c, err);
  }
});

dndSoloRoutes.get("/runs/:id", async (c) => {
  try {
    const user = c.get("user");
    const loaded = await loadRun(c.req.param("id"), user.id);
    return c.json(
      GetRunResponseSchema.parse({
        run: await runView(loaded, user.id),
        feed: await feed(loaded.row.id),
      }),
    );
  } catch (err) {
    return fail(c, err);
  }
});

dndSoloRoutes.delete("/runs/:id", async (c) => {
  await setRunStatus(c.req.param("id"), c.get("user").id, "abandoned");
  return c.json({ ok: true });
});

dndSoloRoutes.post("/runs/:id/turns", zJsonBody(PostTurnRequestSchema), async (c) => {
  try {
    const body = c.req.valid("json");
    const turn = await beginTurn(c.req.param("id"), c.get("user").id, {
      text: body.text,
      to: body.to,
    });
    const fresh = await feed(c.req.param("id"), 1);
    const view = fresh.turns.find((t) => t.id === turn.id) ?? fresh.turns[fresh.turns.length - 1];
    return c.json(PostTurnResponseSchema.parse({ turn: view }), 202);
  } catch (err) {
    return fail(c, err);
  }
});

dndSoloRoutes.post("/runs/:id/turns/:turnId/roll", async (c) => {
  try {
    const runId = c.req.param("id");
    const t = await rollForTurn(runId, c.get("user").id, c.req.param("turnId"));
    const fresh = await feed(runId, 3);
    const view = fresh.turns.find((x) => x.id === t.id);
    return c.json(PostRollResponseSchema.parse({ turn: view }), 202);
  } catch (err) {
    return fail(c, err);
  }
});

dndSoloRoutes.get("/runs/:id/turns/:turnId", async (c) => {
  try {
    const user = c.get("user");
    const runId = c.req.param("id");
    await loadRun(runId, user.id);
    const t = await getTurn(c.req.param("turnId"));
    if (!t || t.run_id !== runId) return errorResponse(c, 404, "No such turn.", "NOT_FOUND");
    const f = await feed(runId, 40);
    const view = f.turns.find((x) => x.id === t.id);
    if (!view) return errorResponse(c, 404, "No such turn.", "NOT_FOUND");
    return c.json(PostTurnResponseSchema.parse({ turn: view }));
  } catch (err) {
    return fail(c, err);
  }
});

dndSoloRoutes.post("/runs/:id/battle", zJsonBody(BattleRequestSchema), async (c) => {
  try {
    const body = c.req.valid("json");
    const r = await battleCommand(c.req.param("id"), c.get("user").id, body.seq, body.cmd);
    return c.json(
      BattleResponseSchema.parse({ run: r.view, events: r.events, refused: r.refused }),
    );
  } catch (err) {
    return fail(c, err);
  }
});

dndSoloRoutes.post("/runs/:id/actions", zJsonBody(PlayerActionRequestSchema), async (c) => {
  try {
    const body = c.req.valid("json");
    const r = await playerAction(c.req.param("id"), c.get("user").id, body.seq, body.action);
    return c.json(
      PlayerActionResponseSchema.parse({ run: r.view, events: r.events, refused: r.refused }),
    );
  } catch (err) {
    return fail(c, err);
  }
});

dndSoloRoutes.post("/runs/:id/rewind", zJsonBody(RewindRequestSchema), async (c) => {
  try {
    const view = await rewind(c.req.param("id"), c.get("user").id, c.req.valid("json").seq);
    return c.json(RewindResponseSchema.parse({ run: view }));
  } catch (err) {
    return fail(c, err);
  }
});

/** The run's command log length (cheap staleness probe for the client). */
dndSoloRoutes.get("/runs/:id/seq", async (c) => {
  try {
    const loaded = await loadRun(c.req.param("id"), c.get("user").id);
    const tail = await listCommands(loaded.row.id, loaded.state.seq, 1);
    return c.json({ seq: loaded.state.seq, behind: tail.length > 0 });
  } catch (err) {
    return fail(c, err);
  }
});

// Live updates: same-origin SSE (through the web host's rewrite, like the beamer stream).
dndSoloRoutes.get("/runs/:id/stream", async (c) => {
  try {
    await loadRun(c.req.param("id"), c.get("user").id);
  } catch (err) {
    return fail(c, err);
  }
  const runId = c.req.param("id");
  return streamSSE(c, async (stream) => {
    const unsubscribe = subscribe(runId, (e) => {
      void stream.writeSSE({ data: JSON.stringify(SoloStreamEventSchema.parse(e)) });
    });
    const ping = setInterval(() => void stream.writeSSE({ event: "ping", data: "{}" }), 25_000);
    stream.onAbort(() => {
      clearInterval(ping);
      unsubscribe();
    });
    await stream.writeSSE({ data: JSON.stringify({ type: "connected" }) });
    await new Promise(() => {});
  });
});

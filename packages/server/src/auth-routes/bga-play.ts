// Play on BGA (mounted at /api/bga/play, inside the bridge routes): sign in to
// Board Game Arena once, queue for a real-time Connect Four game, play it from
// our board. The table itself streams through the member's bridge session
// (`/api/bga/sessions/:id/stream`). See lib/bga/live.ts.

import {
  BgaAcceptRequestSchema,
  type BgaAccountStatus,
  BgaAccountStatusSchema,
  BgaLoginRequestSchema,
  BgaMoveRequestSchema,
  BgaPlayStateSchema,
  BgaPreferencesResponseSchema,
  BgaPreferencesSchema,
  BgaQueueRequestSchema,
  BgaRematchRequestSchema,
  BgaResignRequestSchema,
  BgaResumeRequestSchema,
} from "@boardgames/core/protocol";
import type { Context } from "hono";
import { authedApp } from "../auth/index.ts";
import { deleteBgaAccount, loadBgaAccount, saveBgaAccount } from "../lib/bga/accounts.ts";
import { BgaClient, BgaError } from "../lib/bga/client.ts";
import { bgaCookieKey } from "../lib/bga/crypto.ts";
import { bgaLiveSession, peekBgaLiveSession } from "../lib/bga/live.ts";
import { errorResponse, zJsonBody } from "../lib/error-response.ts";
import { rateLimit } from "../lib/rate-limit.ts";

export const bgaPlayRoutes = authedApp();

const IDLE = BgaPlayStateSchema.parse({
  state: "idle",
  estimatedSeconds: null,
  queuedAt: null,
  tableId: null,
  sessionId: null,
  match: null,
  rematch: null,
  error: null,
});

// Without a key nothing can be stored: the whole feature is off.
bgaPlayRoutes.use("*", async (c, next) => {
  if (c.req.path.endsWith("/account") && c.req.method === "GET") return next();
  if (!bgaCookieKey())
    return errorResponse(c, 503, "Play on BGA isn't set up on this server", "BGA_OFF");
  return next();
});

function failure(c: Context, err: unknown) {
  if (err instanceof BgaError) {
    return err.expired
      ? errorResponse(c, 401, err.message, "BGA_SIGNED_OUT")
      : errorResponse(c, 409, err.message, "BGA_REFUSED");
  }
  console.error("[bga-play]", err instanceof Error ? err.message : err);
  return errorResponse(c, 502, "BGA didn't answer as expected", "BGA_ERROR");
}

async function accountStatus(userId: string): Promise<BgaAccountStatus> {
  const available = bgaCookieKey() !== null;
  const account = available ? await loadBgaAccount(userId) : null;
  return BgaAccountStatusSchema.parse({
    available,
    linked: account !== null,
    bgaUserId: account?.bgaUserId ?? null,
    bgaUsername: account?.bgaUsername ?? null,
    expired: account?.expired ?? false,
  });
}

bgaPlayRoutes.get("/account", async (c) => c.json(await accountStatus(c.get("user").id)));

bgaPlayRoutes.post(
  "/login",
  rateLimit({ name: "bga-login", windowMs: 10 * 60_000, max: 5 }),
  zJsonBody(BgaLoginRequestSchema),
  async (c) => {
    const userId = c.get("user").id;
    const { username, password } = c.req.valid("json");
    try {
      const client = new BgaClient();
      const info = await client.login(username, password);
      await saveBgaAccount(userId, {
        bgaUserId: info.userId,
        bgaUsername: info.username,
        cookies: client.cookieHeader(),
      });
      peekBgaLiveSession(userId)?.forget();
      return c.json(await accountStatus(userId));
    } catch (err) {
      // A refused sign-in is the member's to fix, not a signed-out session.
      if (err instanceof BgaError) return errorResponse(c, 400, err.message, "BGA_LOGIN_FAILED");
      return failure(c, err);
    }
  },
);

bgaPlayRoutes.delete("/account", async (c) => {
  const userId = c.get("user").id;
  peekBgaLiveSession(userId)?.forget();
  await deleteBgaAccount(userId);
  return c.json(await accountStatus(userId));
});

bgaPlayRoutes.get("/status", (c) => c.json(peekBgaLiveSession(c.get("user").id)?.state ?? IDLE));

const playLimit = rateLimit({ name: "bga-play", windowMs: 60_000, max: 120 });

bgaPlayRoutes.get("/preferences", playLimit, async (c) => {
  try {
    const answer = await bgaLiveSession(c.get("user").id).preferences();
    return c.json(BgaPreferencesResponseSchema.parse(answer));
  } catch (err) {
    return failure(c, err);
  }
});

bgaPlayRoutes.put("/preferences", playLimit, zJsonBody(BgaPreferencesSchema), async (c) => {
  try {
    const answer = await bgaLiveSession(c.get("user").id).savePreferences(c.req.valid("json"));
    return c.json(BgaPreferencesResponseSchema.parse(answer));
  } catch (err) {
    return failure(c, err);
  }
});

bgaPlayRoutes.post("/accept", playLimit, zJsonBody(BgaAcceptRequestSchema), async (c) => {
  const session = peekBgaLiveSession(c.get("user").id);
  if (!session) return errorResponse(c, 409, "No BGA game is waiting for an answer", "BGA_REFUSED");
  const { tableId, accept } = c.req.valid("json");
  try {
    return c.json(BgaPlayStateSchema.parse(await session.answerMatch(tableId, accept)));
  } catch (err) {
    return failure(c, err);
  }
});

bgaPlayRoutes.post("/resign", playLimit, zJsonBody(BgaResignRequestSchema), async (c) => {
  const session = peekBgaLiveSession(c.get("user").id);
  if (!session) return errorResponse(c, 409, "Not at a BGA table", "BGA_REFUSED");
  try {
    return c.json(BgaPlayStateSchema.parse(await session.resign(c.req.valid("json").tableId)));
  } catch (err) {
    return failure(c, err);
  }
});

bgaPlayRoutes.post("/rematch", playLimit, zJsonBody(BgaRematchRequestSchema), async (c) => {
  const session = peekBgaLiveSession(c.get("user").id);
  if (!session) return errorResponse(c, 409, "No finished BGA game here", "BGA_REFUSED");
  const body = c.req.valid("json");
  try {
    const state =
      body.action === "propose"
        ? await session.proposeRematch(body.tableId)
        : body.action === "cancel"
          ? await session.cancelRematch(body.tableId)
          : await session.answerRematch(body.tableId, body.action === "accept");
    return c.json(BgaPlayStateSchema.parse(state));
  } catch (err) {
    return failure(c, err);
  }
});

bgaPlayRoutes.post("/queue", playLimit, zJsonBody(BgaQueueRequestSchema), async (c) => {
  try {
    return c.json(
      BgaPlayStateSchema.parse(await bgaLiveSession(c.get("user").id).queue(c.req.valid("json"))),
    );
  } catch (err) {
    return failure(c, err);
  }
});

bgaPlayRoutes.delete("/queue", playLimit, async (c) => {
  const session = peekBgaLiveSession(c.get("user").id);
  try {
    return c.json(BgaPlayStateSchema.parse(session ? await session.cancel() : IDLE));
  } catch (err) {
    return failure(c, err);
  }
});

bgaPlayRoutes.post("/resume", playLimit, zJsonBody(BgaResumeRequestSchema), async (c) => {
  try {
    const state = await bgaLiveSession(c.get("user").id).resume(c.req.valid("json").tableId);
    return c.json(BgaPlayStateSchema.parse(state));
  } catch (err) {
    return failure(c, err);
  }
});

bgaPlayRoutes.post("/move", playLimit, zJsonBody(BgaMoveRequestSchema), async (c) => {
  const session = peekBgaLiveSession(c.get("user").id);
  if (!session) return errorResponse(c, 409, "Not at a BGA table", "BGA_REFUSED");
  const move = c.req.valid("json");
  try {
    if ("column" in move) await session.move(move.tableId, move.column);
    else if (move.switch) await session.swap(move.tableId);
    // Keeping your colour is just dropping a disc: nothing to send.
    return c.json(BgaPlayStateSchema.parse(session.state));
  } catch (err) {
    return failure(c, err);
  }
});

import { AuthConfigSchema, WsTicketResponseSchema } from "@boardgames/core/protocol";
import { createNodeWebSocket } from "@hono/node-ws";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { requireAgent } from "./auth/agent-auth.ts";
import { hibernationGate, sessionGateUser, wsHibernationGate } from "./auth/hibernation-users.ts";
import {
  auth,
  requireAdmin,
  requireAuth,
  requireOffline,
  requireOnline,
  requireWsAuth,
} from "./auth/index.ts";
import { activityRoutes } from "./auth-routes/activity.ts";
import { adminActivityRoutes } from "./auth-routes/admin-activity.ts";
import { adminAiCallRoutes } from "./auth-routes/admin-ai-calls.ts";
import { adminAnnouncementRoutes } from "./auth-routes/admin-announcements.ts";
import { adminArrivalRoutes } from "./auth-routes/admin-arrivals.ts";
import {
  adminAvailabilityAllRoutes,
  adminAvailabilityRoutes,
} from "./auth-routes/admin-availability.ts";
import { adminInventoryRoutes } from "./auth-routes/admin-inventory.ts";
import { adminMatchHistoryRoutes } from "./auth-routes/admin-match-history.ts";
import { adminMergeGuestRoutes } from "./auth-routes/admin-merge-guest.ts";
import { adminOnlineRoutes } from "./auth-routes/admin-online.ts";
import { adminMemberNoteRoutes, adminOutstandingRoutes } from "./auth-routes/admin-outstanding.ts";
import { adminPasswordResetRoutes } from "./auth-routes/admin-password-reset.ts";
import { adminPendingInventoryRoutes } from "./auth-routes/admin-pending-inventory.ts";
import { adminPurchaseVoteRoutes } from "./auth-routes/admin-purchase-vote.ts";
import { adminQuizCaptureRoutes } from "./auth-routes/admin-quiz-capture.ts";
import { adminQuizDeskRoutes } from "./auth-routes/admin-quiz-desk.ts";
import { adminQuizReportRoutes } from "./auth-routes/admin-quiz-reports.ts";
import { adminSkillsRoutes } from "./auth-routes/admin-skills.ts";
import { agentRoutes } from "./auth-routes/agent.ts";
import { announcementRoutes } from "./auth-routes/announcements.ts";
import { arrivalRoutes } from "./auth-routes/arrivals.ts";
import { availabilityCountsRoutes } from "./auth-routes/availability-counts.ts";
import { avatarRoutes } from "./auth-routes/avatar.ts";
import { avatarImageRoutes } from "./auth-routes/avatars.ts";
import { bgaIngestRoutes } from "./auth-routes/bga-ingest.ts";
import { bgaSessionRoutes } from "./auth-routes/bga-sessions.ts";
import { bggRoutes } from "./auth-routes/bgg.ts";
import { calendarExitRoutes } from "./auth-routes/calendar-exit.ts";
import { calendarFeedRoutes } from "./auth-routes/calendar-feed.ts";
import { calendarFeedPublicRoutes } from "./auth-routes/calendar-feed-public.ts";
import { adminCalendarLocksRoutes, calendarLocksRoutes } from "./auth-routes/calendar-locks.ts";
import { calendarRsvpsRoutes } from "./auth-routes/calendar-rsvps.ts";
import { chessDrillRoutes } from "./auth-routes/chess-drill.ts";
import { chessFarmRoutes } from "./auth-routes/chess-farm.ts";
import { chessTrainerRoutes } from "./auth-routes/chess-trainer.ts";
import { codenamesScanRoutes } from "./auth-routes/codenames-scan.ts";
import { collectionRoutes } from "./auth-routes/collection.ts";
import { collectionVocabRoutes } from "./auth-routes/collection-vocab.ts";
import { decryptoEncryptDrillRoutes } from "./auth-routes/decrypto-encrypt-drill.ts";
import { dndCampaignRoutes } from "./auth-routes/dnd-campaigns.ts";
import { dndSoloRoutes } from "./auth-routes/dnd-solo.ts";
import { duetCampaignRoutes } from "./auth-routes/duet-campaigns.ts";
import { geographyRoutes } from "./auth-routes/geography.ts";
import { greetingsRoutes } from "./auth-routes/greetings.ts";
import { matchHistoryRoutes } from "./auth-routes/match-history.ts";
import { onboardingRoutes } from "./auth-routes/onboarding.ts";
import { profileRoutes } from "./auth-routes/profile.ts";
import { profileInsightsRoutes } from "./auth-routes/profile-insights.ts";
import { purchaseVoteRoutes } from "./auth-routes/purchase-vote.ts";
import { purchaseRoutes } from "./auth-routes/purchases.ts";
import { quizRoutes } from "./auth-routes/quiz.ts";
import { adminSiteRoutes, siteStatusRoutes } from "./auth-routes/site.ts";
import { skillsRoutes } from "./auth-routes/skills.ts";
import { userAvailabilityRoutes } from "./auth-routes/user-availability.ts";
import { userInventoryRoutes } from "./auth-routes/user-inventory.ts";
import { adminWrappedRoutes, wrappedRoutes } from "./auth-routes/wrapped.ts";
import { probeDb } from "./db.ts";
import { goReviewRoutes } from "./games/go-review-routes.ts";
import { getRegisteredSlugs } from "./games/registry.ts";
import { aiStatus, probeAi } from "./lib/ai/index.ts";
import { chessTrainerBodyLimit } from "./lib/chess-trainer/body-limit.ts";
import { requireTrustedOrigin } from "./lib/csrf.ts";
import { errorResponse } from "./lib/error-response.ts";
import { allowedOrigins } from "./lib/origins.ts";
import { peekContentStore } from "./lib/quiz/content-store.ts";
import { clientIp, rateLimit } from "./lib/rate-limit.ts";
import { LATEST_VERSION } from "./migrations/registry.ts";
import { persistenceRoutes } from "./persistence/routes.ts";
import { handleWsClose, handleWsMessage, liveRoomGames, wsAuth } from "./sessions/manager.ts";
import { ClientMessageParseError, parseClientMessage } from "./sessions/parse-client-message.ts";
import {
  handleChat,
  handleConfigureRoom,
  handleCreateRoom,
  handleJoinRoom,
  handleKickPlayer,
  handleLeaveRoom,
  handleRematchRoom,
  handleShuffleSeats,
  handleStartRoom,
  handleSwapSeats,
  handleToggleReady,
} from "./sessions/room-manager.ts";
import type { ClientToServerMessage } from "./sessions/types.ts";
import { signWsTicket } from "./sessions/ws-ticket.ts";

const app = new Hono();

const { injectWebSocket, upgradeWebSocket } = createNodeWebSocket({ app });

app.use(
  "/api/*",
  cors({
    origin: allowedOrigins(),
    credentials: true,
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  }),
);

// CORS above does not stop a forged request from EXECUTING — it only hides the
// response. This does. Must sit ahead of every mutating route.
app.use("/api/*", requireTrustedOrigin);

// Site hibernation (lib/site-state.ts): awake, a no-op; asleep, only the
// online area (for members with online access), the admin console, sign-in,
// health and the calendar feed get through — everything else answers 503
// HIBERNATED and the web shows the goodbye screen. Policy in
// auth/hibernation-gate.ts.
app.use("/api/*", hibernationGate);
app.route("/api/site", siteStatusRoutes(sessionGateUser));

// Credential stuffing / password guessing. Keyed by IP because the whole point
// is that the attacker has no session yet.
app.use(
  "/api/auth/sign-in/*",
  rateLimit({
    name: "auth-signin",
    windowMs: 5 * 60_000,
    max: 20,
    key: (c) => `ip:${clientIp(c)}`,
    message: "Too many sign-in attempts. Try again in a few minutes.",
  }),
);
app.use(
  "/api/auth/sign-up/*",
  rateLimit({
    name: "auth-signup",
    windowMs: 60 * 60_000,
    max: 5,
    key: (c) => `ip:${clientIp(c)}`,
    message: "Too many accounts created from this address.",
  }),
);
app.use(
  "/api/auth/forget-password",
  rateLimit({
    name: "auth-forgot",
    windowMs: 60 * 60_000,
    max: 10,
    key: (c) => `ip:${clientIp(c)}`,
  }),
);

app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

app.get("/api/auth-config", (c) =>
  c.json(AuthConfigSchema.parse({ googleEnabled: Boolean(process.env.GOOGLE_CLIENT_ID) })),
);

// AI reachability from THIS host, on the active AI profile (lib/ai/models.ts). `?gen=1` runs a REAL generation and
// therefore costs money on every call, so it is admin-only — it was previously
// unauthenticated, i.e. anyone on the internet could bill the owner's account
// in a loop. The free reachability check stays open so uptime probes work.
const aiHealthHandler = async (c: Context) => {
  const wantsGeneration = c.req.query("gen") === "1";
  if (wantsGeneration) {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (session?.user?.role !== "admin") {
      return c.json({ error: "forbidden", code: "admin_required" }, 403);
    }
  }
  const result = await probeAi(wantsGeneration);
  // Which profile and models answer (no key material — that stays in aiStatus().keys).
  let models: { profile: string; roles: Record<string, string | null> } | null = null;
  try {
    const { profile, roles } = aiStatus();
    models = { profile, roles };
  } catch {
    // a bad AI_PROFILE already shows in result.error
  }
  return c.json({ ...result, models }, result.ok ? 200 : 502);
};
app.get("/api/health/ai", aiHealthHandler);
// Legacy alias — keep until uptime monitors are repointed at /api/health/ai.
app.get("/api/health/openai", aiHealthHandler);

// `commit` verifies WHICH build is live (Railway injects the SHA) — deploy
// races have burned us before ("the fix doesn't work" while it was rolling).
// `schemaVersion` says which migration chain this build expects, so a
// web/server skew can be read off the two health payloads.
//
// The database is probed on every call. This is Railway's healthcheck: a
// build whose database went away after boot must fail it, so the platform
// restarts (and, with an alert on the check, pages) instead of the process
// answering "healthy" while every real request fails.
app.get("/api/health", async (c) => {
  const db = await probeDb();
  const body = {
    ok: db.ok,
    commit: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev",
    schemaVersion: LATEST_VERSION,
    games: getRegisteredSlugs(),
    // The quiz bank version this build loaded at boot (null before boot
    // finishes), so a stale trainer client can be told apart from a stale
    // deploy.
    quizContent: peekContentStore()?.version ?? null,
    // Room games in progress — a deploy ends them (see scripts/check-live-games.mjs).
    liveGames: liveRoomGames(),
    db,
  };
  return c.json(body, db.ok ? 200 : 503);
});

// Public iCalendar feed. Path-token authentication (see auth/feed-token.ts),
// no session cookie required — calendar clients are external. Mounted on
// its own prefix so the `/api/calendar/*` requireAuth umbrella does NOT
// intercept it; the existing `/api/*` CORS rule applies but is harmless for
// the non-browser fetchers that hit this endpoint.
app.route("/api/ical", calendarFeedPublicRoutes);

// Public BGA-bridge ingest: the producer is a userscript on boardgamearena.com
// (GM_xmlhttpRequest — no cookie), authenticated by its per-session ingest
// token instead of the requireAuth umbrella. See auth-routes/bga-ingest.ts.
app.route("/api/bga-ingest", bgaIngestRoutes);

// --- Protected: admin only ---
// Agent surface (vestauth-signed, read-only; dark unless
// VESTAUTH_ALLOWED_AGENT_UIDS is set — see auth/agent-auth.ts). Rate-limited
// by IP because every verification fetches the agent's key directory.
app.use(
  "/api/agent/*",
  rateLimit({
    name: "agent",
    windowMs: 60_000,
    max: 30,
    key: (c) => `ip:${clientIp(c)}`,
  }),
);
app.use("/api/agent/*", requireAgent);
app.route("/api/agent", agentRoutes);

app.use("/api/admin/*", requireAdmin);
app.route("/api/admin/users", adminOnlineRoutes);
app.route("/api/admin/users", adminInventoryRoutes);
app.route("/api/admin/users", adminAvailabilityRoutes);
app.route("/api/admin/users", adminActivityRoutes);
app.route("/api/admin/users", adminMergeGuestRoutes);
app.route("/api/admin/users", adminPasswordResetRoutes);
app.route("/api/admin/users", adminMemberNoteRoutes);
app.route("/api/admin", adminAvailabilityAllRoutes);
app.route("/api/admin", adminOutstandingRoutes);
app.route("/api/admin", adminPendingInventoryRoutes);
app.route("/api/admin", adminAnnouncementRoutes);
app.route("/api/admin", adminQuizReportRoutes);
app.route("/api/admin", adminQuizDeskRoutes);
app.route("/api/admin", adminAiCallRoutes);
app.route("/api/admin", adminSiteRoutes);
app.route("/api/admin", adminWrappedRoutes);
// Quiz Capture: an audio check carries up to 2 × 3 min of 8 kHz WAV (≈ 8 MB of base64); a music round's
// recording arrives in ≤ 3 MB chunks — the prefix gets its own body bound.
app.use(
  "/api/admin/quiz-capture/*",
  bodyLimit({
    maxSize: 16 * 1024 * 1024,
    onError: (c) => errorResponse(c, 413, "Body too large", "PAYLOAD_TOO_LARGE"),
  }),
);
app.route("/api/admin", adminQuizCaptureRoutes);
app.route("/api/admin/calendar", adminCalendarLocksRoutes);
app.route("/api/admin/history", adminMatchHistoryRoutes);
app.route("/api/admin/skills", adminSkillsRoutes);
app.route("/api/admin/purchase-vote", adminPurchaseVoteRoutes);
// Arrivals: a publish carries up to three photos as JSON data URIs, so the
// prefix gets its own body bound (Hono has no default limit).
app.use(
  "/api/admin/arrivals/*",
  bodyLimit({
    maxSize: 20 * 1024 * 1024,
    onError: (c) => errorResponse(c, 413, "Body too large", "PAYLOAD_TOO_LARGE"),
  }),
);
app.route("/api/admin/arrivals", adminArrivalRoutes);

// --- Protected: any logged-in user ---
app.use("/api/user/*", requireAuth);
app.route("/api/user", userAvailabilityRoutes);
app.route("/api/user", userInventoryRoutes);

app.use("/api/activity/*", requireAuth);
app.route("/api/activity", activityRoutes);

app.use("/api/availability/*", requireAuth);
app.route("/api/availability", availabilityCountsRoutes);

app.use("/api/calendar/*", requireAuth);
app.route("/api/calendar", calendarLocksRoutes);
app.route("/api/calendar", calendarExitRoutes);
app.route("/api/calendar", calendarRsvpsRoutes);
app.route("/api/calendar", calendarFeedRoutes);

app.use("/api/history/*", requireAuth);
app.route("/api/history", matchHistoryRoutes);

// Profiles are an offline-players feature: online-only users are blocked.
// Avatar generation is an image-model call, hence the mutating-only limit.
app.use(
  "/api/profiles/*",
  requireAuth,
  requireOffline,
  rateLimit({ name: "profiles-write", windowMs: 60_000, max: 20, skipSafeMethods: true }),
);
app.route("/api/profiles", profileRoutes);
app.route("/api/profiles", profileInsightsRoutes);
app.route("/api/profiles", avatarRoutes);

// Skill ratings + hall of fame: an offline-players feature like profiles —
// every member sees every board. Own prefix (not /api/profiles) so the
// static segments never race the `/:userId` param routes.
app.use("/api/skills/*", requireAuth, requireOffline);
app.route("/api/skills", skillsRoutes);

// The app-wide greeting queue: plain requireAuth — the route itself serves
// null to online-only accounts (its kinds all point at offline features).
app.use("/api/greetings/*", requireAuth);
app.route("/api/greetings", greetingsRoutes);
app.use("/api/onboarding/*", requireAuth);
app.route("/api/onboarding", onboardingRoutes);

// Board Games Wrapped: an offline-group feature, the viewer's own story only.
app.use(
  "/api/wrapped/*",
  requireAuth,
  requireOffline,
  rateLimit({ name: "wrapped-write", windowMs: 60_000, max: 60, skipSafeMethods: true }),
);
app.route("/api/wrapped", wrappedRoutes);

// Arrival photos: plain requireAuth like the greeting that links to them.
app.use("/api/arrivals/*", requireAuth);
app.route("/api/arrivals", arrivalRoutes);

// Players' pictures at game tables (room seats carry their URLs): plain
// requireAuth — every member who can sit at a table may see who sits there.
app.use("/api/avatars/*", requireAuth);
app.route("/api/avatars", avatarImageRoutes);

// Purchase vote: an offline-group feature like skills. Write-capped — a
// player toggling votes is bursty but small.
app.use(
  "/api/purchase-vote/*",
  requireAuth,
  requireOffline,
  rateLimit({ name: "purchase-vote-write", windowMs: 60_000, max: 30, skipSafeMethods: true }),
);
app.route("/api/purchase-vote", purchaseVoteRoutes);

// Collection manager + ownership announcements: offline-player features like
// profiles (a collection page is a profile sub-page).
app.use("/api/collection/*", requireAuth, requireOffline);
app.route("/api/collection", collectionRoutes);
app.route("/api/collection", collectionVocabRoutes);

app.use("/api/announcements/*", requireAuth, requireOffline);
app.route("/api/announcements", announcementRoutes);

// Purchase tracker: a read-only collection sub-tab (data ships in code —
// see auth-routes/purchases.ts). Reads are unmetered like the collection's.
app.use("/api/purchases/*", requireAuth, requireOffline);
app.route("/api/purchases", purchaseRoutes);

app.use("/api/bgg/*", requireAuth);
app.route("/api/bgg", bggRoutes);

// D&D DM tool (campaign hall). Lives in the play area, so gated like it.
// Nearly every mutating route here triggers an OpenAI call, and several
// (`npcs/retrigger`, `combats/:id/turn`, `characters/:id/actions`) can be
// replayed against rows that already exist, so the per-campaign caps do not
// bound spend. Reads are unmetered.
app.use(
  "/api/dnd/*",
  requireAuth,
  requireOnline,
  rateLimit({
    name: "dnd-generate",
    windowMs: 60_000,
    max: 20,
    skipSafeMethods: true,
    // Singleplayer has its own buckets below: battle moves are many and free.
    skip: (c) => c.req.path.startsWith("/api/dnd/solo"),
    message: "You're generating too quickly — give it a minute.",
  }),
);
// D&D Singleplayer: each DM turn is an AI run (budgeted per run and per day in
// lib/dnd-solo/runner.ts); battle moves are pure engine work.
app.use(
  "/api/dnd/solo/*",
  rateLimit({
    name: "dnd-solo-turns",
    windowMs: 60_000,
    max: 12,
    skipSafeMethods: true,
    // Only what wakes the DM counts here: a new run, a turn, a roll.
    skip: (c) => {
      const p = c.req.path;
      return !(p === "/api/dnd/solo/runs" || p.endsWith("/turns") || p.endsWith("/roll"));
    },
    message: "The Dungeon Master needs a moment — slow down a little.",
  }),
  rateLimit({ name: "dnd-solo-moves", windowMs: 60_000, max: 300, skipSafeMethods: true }),
);
app.route("/api/dnd/solo", dndSoloRoutes);
app.route("/api/dnd", dndCampaignRoutes);

// Quiz trainer + wiki + search. A play-area feature, gated like the
// games. A study session posts one small review every few seconds and the
// offline queue flushes in bulk, so writes are metered generously; reads
// (queue, overview, search) are unmetered.
app.use(
  "/api/trainers/quiz/*",
  requireAuth,
  requireOnline,
  bodyLimit({
    maxSize: 256 * 1024,
    onError: (c) => errorResponse(c, 413, "Body too large", "PAYLOAD_TOO_LARGE"),
  }),
  rateLimit({ name: "quiz-write", windowMs: 60_000, max: 120, skipSafeMethods: true }),
);
app.route("/api/trainers/quiz", quizRoutes);

// World Geography trainer (the first of the generic trainer decks): gated
// and metered exactly like Quiztopia's trainer.
app.use(
  "/api/trainers/geography/*",
  requireAuth,
  requireOnline,
  bodyLimit({
    maxSize: 256 * 1024,
    onError: (c) => errorResponse(c, 413, "Body too large", "PAYLOAD_TOO_LARGE"),
  }),
  rateLimit({ name: "geography-write", windowMs: 60_000, max: 120, skipSafeMethods: true }),
);
app.route("/api/trainers/geography", geographyRoutes);

const EXPLORER_PATH = "/api/trainers/chess/explorer";
// Chess opening trainer: imported lichess games arrive in batches, opening trees
// are saved whole (`chessTrainerBodyLimit` has the caps).
app.use(
  "/api/trainers/chess/*",
  requireAuth,
  requireOnline,
  chessTrainerBodyLimit,
  rateLimit({
    name: "chess-trainer-write",
    windowMs: 60_000,
    max: 120,
    skipSafeMethods: true,
    skip: (c) => c.req.path.startsWith(EXPLORER_PATH),
  }),
);
// The shared explorer cache: a build looks positions up one after another (a
// few a second), and those lookups must never crowd out saving the tree.
app.use(
  `${EXPLORER_PATH}*`,
  rateLimit({ name: "chess-explorer", windowMs: 60_000, max: 2_000, skipSafeMethods: true }),
);
app.route("/api/trainers/chess/drill", chessDrillRoutes);
app.route("/api/trainers/chess", chessTrainerRoutes);

// Codenames Companion: a photo of the grid → the words on a phone. Every
// scan is a paid vision call, hence its own tight meter (and before the
// generic /api/games block, whose limits are for result writes).
app.use(
  "/api/games/codenames/scan",
  requireAuth,
  bodyLimit({
    maxSize: 4_500_000,
    onError: (c) => errorResponse(c, 413, "Photo too large", "PAYLOAD_TOO_LARGE"),
  }),
  rateLimit({ name: "codenames-scan", windowMs: 60_000, max: 10 }),
);
app.route("/api/games/codenames/scan", codenamesScanRoutes);

// Decrypto encrypt drills: each answer is two paid model reads, hence a tight
// meter per member — a short burst and a daily ceiling (before the generic
// /api/games block, whose limits are for result writes).
app.use(
  "/api/games/decrypto/encrypt-drill",
  requireAuth,
  rateLimit({ name: "decrypto-encrypt-drill", windowMs: 60_000, max: 6, skipSafeMethods: true }),
  rateLimit({
    name: "decrypto-encrypt-drill-day",
    windowMs: 24 * 60 * 60_000,
    max: 60,
    skipSafeMethods: true,
    message: "That's today's encrypt drills — come back tomorrow.",
  }),
);
app.route("/api/games/decrypto/encrypt-drill", decryptoEncryptDrillRoutes);

// Codenames: Duet campaigns (the mission map). Members of either mode: a
// campaign is played online, against the AI or at the table and recorded.
app.use(
  "/api/games/codenames-duet/campaigns/*",
  requireAuth,
  rateLimit({ name: "duet-campaign-write", windowMs: 60_000, max: 60, skipSafeMethods: true }),
);
app.route("/api/games/codenames-duet/campaigns", duetCampaignRoutes);

// The chess analysis farm (a worker on ws21, bearer token, no cookie): claims
// evaluation jobs and returns results. See auth-routes/chess-farm.ts.
app.use(
  "/api/chess-farm/*",
  bodyLimit({
    maxSize: 1024 * 1024,
    onError: (c) => errorResponse(c, 413, "Body too large", "PAYLOAD_TOO_LARGE"),
  }),
);
app.route("/api/chess-farm", chessFarmRoutes);

// BGA bridge sessions (create / join-by-code / SSE spectate). Play-area
// feature, gated like the games it mirrors.
app.use("/api/bga/*", requireAuth, requireOnline);
app.route("/api/bga", bgaSessionRoutes);

// Solo-game result/replay persistence. `game_results` carries no `user_id`, so
// nothing in the row records who wrote it — which made this the one write path
// where any authenticated member could push unbounded, unattributable rows into
// production. The wire schema now caps a bulk request's record count; these two
// bound the request itself. Reads stay unmetered.
app.use(
  "/api/games/*",
  requireAuth,
  bodyLimit({
    maxSize: 4 * 1024 * 1024,
    onError: (c) => errorResponse(c, 413, "Body too large", "PAYLOAD_TOO_LARGE"),
  }),
  rateLimit({ name: "game-results-write", windowMs: 60_000, max: 60, skipSafeMethods: true }),
);
app.route("/api/games", persistenceRoutes);

// Go reviews: imports are metered — each one queues minutes of KataGo time.
app.use(
  "/api/go/*",
  requireAuth,
  bodyLimit({
    maxSize: 128 * 1024,
    onError: (c) => errorResponse(c, 413, "Body too large", "PAYLOAD_TOO_LARGE"),
  }),
  rateLimit({ name: "go-review-write", windowMs: 60 * 60_000, max: 20, skipSafeMethods: true }),
);
app.route("/api/go", goReviewRoutes);

// Issues a short-lived ticket for the cross-origin WebSocket handshake. The
// cookie authenticates this HTTP call (same-origin via the web proxy); the
// returned ticket then authenticates the direct `/ws` connection. See
// sessions/ws-ticket.ts for why the cookie can't be used on `/ws` directly.
app.get("/api/ws-ticket", requireAuth, (c) =>
  c.json(WsTicketResponseSchema.parse({ ticket: signWsTicket(c.get("user").id) })),
);

function handleRoomMessage(ws: import("hono/ws").WSContext, msg: ClientToServerMessage): boolean {
  switch (msg.type) {
    case "create-room":
      handleCreateRoom(ws, msg);
      return true;
    case "join-room":
      handleJoinRoom(ws, msg);
      return true;
    case "leave-room":
      handleLeaveRoom(ws, msg);
      return true;
    case "configure-room":
      handleConfigureRoom(ws, msg);
      return true;
    case "start-room":
      void handleStartRoom(ws, msg);
      return true;
    case "kick-player":
      handleKickPlayer(ws, msg);
      return true;
    case "toggle-ready":
      handleToggleReady(ws, msg);
      return true;
    case "swap-seats":
      handleSwapSeats(ws, msg);
      return true;
    case "shuffle-seats":
      handleShuffleSeats(ws, msg);
      return true;
    case "rematch-room":
      void handleRematchRoom(ws, msg);
      return true;
    case "chat":
      handleChat(ws, msg);
      return true;
    default:
      return false;
  }
}

app.use("/ws", requireWsAuth, wsHibernationGate);
app.get(
  "/ws",
  upgradeWebSocket((c) => {
    const userId = c.get("wsUserId");
    return {
      onOpen(_event, ws) {
        wsAuth.set(ws, userId);
      },
      onMessage(event, ws) {
        const data = typeof event.data === "string" ? event.data : "";

        // Validate the envelope once. On shape mismatch, send a typed error
        // back rather than letting downstream handlers see the raw payload.
        let msg: ClientToServerMessage;
        try {
          msg = parseClientMessage(data);
        } catch (err) {
          const message =
            err instanceof ClientMessageParseError
              ? `Malformed message: ${JSON.stringify(err.issues)}`
              : "Malformed message";
          ws.send(JSON.stringify({ type: "error", message }));
          return;
        }

        // Liveness probe — answer immediately and don't route it further.
        if (msg.type === "ping") {
          ws.send(JSON.stringify({ type: "pong" }));
          return;
        }

        // Envelope parsing is validated above and per-game payloads are
        // validated in the session manager, but a handler bug must not escape
        // into the socket callback — an uncaught throw here is exactly the
        // shape that used to take the process down.
        try {
          if (handleRoomMessage(ws, msg)) return;
          handleWsMessage(ws, msg);
        } catch (err) {
          console.error("[ws] handler threw:", err);
          ws.send(
            JSON.stringify({ type: "error", message: "Internal error handling that action" }),
          );
        }
      },
      onClose(_event, ws) {
        wsAuth.delete(ws);
        handleWsClose(ws);
      },
    };
  }),
);

// A route that throws otherwise surfaces as Hono's bare 500 with no log line,
// which makes production failures invisible. Keep the response body generic:
// error text has a habit of carrying SQL and user data.
app.onError((err, c) => {
  console.error(`[http] ${c.req.method} ${new URL(c.req.url).pathname} failed:`, err);
  return c.json({ error: "Internal server error" }, 500);
});

app.notFound((c) => c.json({ error: "Not found" }, 404));

export { app, injectWebSocket };

// MUST be the very first import — populates process.env before anything else
// (including auth.ts) evaluates. See env.ts for the full reasoning.
import "./env.ts";

// Railway watch paths live in .railway/railway.ts (server + core + lockfiles) —
// core-only protocol changes must rebuild this server too. Note: an empty
// commit does NOT re-trigger Railway (no watched file changes) — touch a
// watched file to force a rebuild (this comment has served that duty:
// 2026-08-17, skills deploy).

import { setQuestionSource } from "@boardgames/core/games/quiztopia/question-source";
import { serve } from "@hono/node-server";
import { getDb, initDb } from "./db.ts";
import { startGoReviewRunner } from "./games/go-reviews.ts";
import { aiCallStore, createAiCallStore, installAiCallStore } from "./lib/ai/index.ts";
import { startPopularityFiller } from "./lib/chess-trainer/farm-popularity.ts";
import { markStaleProcessingCampaigns } from "./lib/dnd-campaigns-db.ts";
import { markStaleProcessingCharacters } from "./lib/dnd-characters-db.ts";
import { failStaleTurns } from "./lib/dnd-solo/store.ts";
import { installProcessGuards } from "./lib/process-guards.ts";
import { getContentStore } from "./lib/quiz/content-store.ts";
import { triggerSkillRecompute } from "./lib/skill-ratings.ts";
import { app, injectWebSocket } from "./server.ts";
import { shutdownAllSessions } from "./sessions/manager.ts";

const PORT = Number(process.env.PORT ?? 3001);
const SHUTDOWN_GRACE_MS = 10_000;

// Boot failures must be loud and non-zero. A top-level `await` that rejects
// produces an unhandled rejection whose exit code and message depend on Node's
// defaults — not something a healthcheck can reason about.
try {
  await initDb();
  // Every AI call is kept in the database (migration 0077), read back by the admin routes.
  installAiCallStore(createAiCallStore(() => getDb()));
  void aiCallStore()?.prune();
  await markStaleProcessingCampaigns();
  await markStaleProcessingCharacters();
  await failStaleTurns();
  setInterval(() => void failStaleTurns().catch(() => undefined), 3 * 60_000).unref();
  // Skill ratings self-heal at boot when the ENGINE moved — a deploy that
  // changed the config version or a catalog weight vector refits here, so the
  // hex charts never render numbers this build's maths disowns. A history
  // change does not: that waits for the admin's Recompute button.
  triggerSkillRecompute();
  // The quiz bank ships in code and is read from disk once: the trainer
  // routes and the Quiztopia game machine both draw from this store. A
  // missing or malformed content dir is a broken build, so it fails the boot.
  const quiz = getContentStore();
  setQuestionSource(quiz);
  console.log(`[quiz] content v${quiz.version} (${quiz.articles.length} articles)`);
  // Go reviews drain in the background when KataGo is configured.
  startGoReviewRunner();
  // The analysis farm's claim order: lichess game counts, looked up where a token is set.
  startPopularityFiller();
} catch (err) {
  console.error("[boot] initialisation failed — refusing to start:", err);
  process.exit(1);
}

// Production (Railway) requires IPv6 wildcard `::` so the IPv6-first internal
// network can reach the container. In dev, Vite's proxy connects to
// 127.0.0.1, so bind to the IPv4 wildcard to accept that. (Linux *should*
// dual-stack `::` for IPv4 too, but some systems/Node configs end up
// IPv6-only — be explicit instead of relying on it.)
const HOSTNAME = process.env.NODE_ENV === "production" ? "::" : "0.0.0.0";
const server = serve({ fetch: app.fetch, port: PORT, hostname: HOSTNAME }, (info) => {
  console.log(
    `@boardgames/server listening on port ${info.port} (${info.address}, ${info.family})`,
  );
});

injectWebSocket(server);

// ---------------------------------------------------------------------------
// Shutdown
// ---------------------------------------------------------------------------

let shuttingDown = false;

/**
 * Drain and exit.
 *
 * Railway sends SIGTERM on every redeploy. Live games are actors in process
 * memory and are never snapshotted, so they cannot survive — but they can at
 * least END VISIBLY. Without this the socket just goes dark and the board
 * freezes with no explanation.
 */
function shutdown(reason: string, code: number): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[shutdown] ${reason}`);

  const drained = shutdownAllSessions("The server is restarting — this game has ended.");
  if (drained > 0) console.log(`[shutdown] ended ${drained} live session(s)`);

  // The last AI calls still queued for the database.
  void aiCallStore()?.flush();
  server.close(() => process.exit(code));
  // Never let a hung socket hold the deploy open past the grace period.
  setTimeout(() => process.exit(code), SHUTDOWN_GRACE_MS).unref();
}

installProcessGuards({
  onFatal: (reason) => shutdown(reason, 1),
});

process.on("SIGTERM", () => shutdown("received SIGTERM", 0));
process.on("SIGINT", () => shutdown("received SIGINT", 0));

// A bridged Board Game Arena Connect Four table, saved to its owner's Match
// History when it ends. The BGA relay itself stays dumb (lib/bga-sessions.ts):
// this hook folds the same events with core's adapter, one fold per bridge
// session, and saves the finished game once as a companion record keyed by
// the BGA table (`bga-c4-<table id>`), so a retry or a reload can only
// replace it. Isolated: a throw is logged and never reaches the relay.

import {
  applyConnect4Event,
  type BgaConnect4Fold,
  initConnect4Fold,
  toConnect4Record,
  ungradedMoves,
} from "@boardgames/core/games/connect-4/bga/adapter";
import type { BgaEvent, Connect4BgaRecord } from "@boardgames/core/protocol";
import {
  COMPANION_RECORD_MAX_DURATION_MS,
  Connect4BgaRecordSchema,
} from "@boardgames/core/protocol";
import { logActivity } from "../lib/activity-log.ts";
import { companionActivityMeta, saveCompanionRecord } from "../matches/companion-store.ts";

interface Tracked {
  fold: BgaConnect4Fold;
  startedAt: string | null;
  /** Tables already saved by this session (a new page load starts a new table). */
  saved: Set<string>;
}

const sessions = new Map<string, Tracked>();
const MAX_SESSIONS = 200;

/** The finished table as a record, or null when it isn't over (or can't be read). */
export function bgaRecordOf(
  fold: BgaConnect4Fold,
  startedAt: string | null,
  now: Date,
): Connect4BgaRecord | null {
  const view = fold.view;
  if (!view?.finished || view.moves.length === 0 || view.players.length !== 2) return null;
  // The start is the producer's clock: dropped when it can't be (after now, or days ago).
  const span = startedAt === null ? null : now.getTime() - Date.parse(startedAt);
  const start =
    span !== null && span >= 0 && span <= COMPANION_RECORD_MAX_DURATION_MS ? startedAt : null;
  const parsed = Connect4BgaRecordSchema.safeParse({
    game: "connect-4",
    source: "bga",
    tableId: view.tableId ?? "unknown",
    players: view.players.map((p) => ({ bgaId: p.id, name: p.name.slice(0, 60) || p.id })),
    cols: view.cols,
    rows: view.rows,
    result: toConnect4Record(view),
    ungraded: ungradedMoves(view),
    startedAt: start,
    endedAt: now.toISOString(),
  });
  return parsed.success ? parsed.data : null;
}

/** Folds a batch the relay accepted; saves the table the first time it is over. */
export async function recordConnect4BgaEvents(
  sessionId: string,
  userId: string,
  events: readonly BgaEvent[],
): Promise<void> {
  try {
    let tracked = sessions.get(sessionId);
    if (!tracked) {
      tracked = { fold: initConnect4Fold(), startedAt: null, saved: new Set() };
      sessions.set(sessionId, tracked);
      while (sessions.size > MAX_SESSIONS) {
        const oldest = sessions.keys().next().value;
        if (oldest === undefined) break;
        sessions.delete(oldest);
      }
    }
    for (const event of events) {
      if (event.kind === "gamedatas" && tracked.startedAt === null) {
        tracked.startedAt = new Date(event.ts).toISOString();
      }
      applyConnect4Event(tracked.fold, event);
    }
    const view = tracked.fold.view;
    if (!view?.finished || !view.tableId || tracked.saved.has(view.tableId)) return;
    const record = bgaRecordOf(tracked.fold, tracked.startedAt, new Date());
    if (!record) return;
    tracked.saved.add(view.tableId);
    const saved = await saveCompanionRecord(userId, `bga-c4-${view.tableId}`, record);
    if (saved?.created) logActivity(userId, "companion-recorded", companionActivityMeta(record));
  } catch (err) {
    console.warn("[connect-4] BGA record hook failed:", err);
  }
}

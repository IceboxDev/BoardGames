// Live updates per run: the SSE route subscribes, the turn runner and battle routes publish. In
// memory and per process — the client re-reads the run on (re)connect, so nothing is lost when a
// deploy drops the stream.

import type { SoloStreamEvent } from "@boardgames/core/protocol";

type Listener = (e: SoloStreamEvent) => void;

const listeners = new Map<string, Set<Listener>>();

/** Presence (Multiplayer): open streams per member, and when each member's last one closed. */
const open = new Map<string, Map<string, number>>();
const leftAt = new Map<string, Map<string, number>>();

export function subscribe(runId: string, fn: Listener, userId?: string): () => void {
  if (userId) {
    const m = open.get(runId) ?? new Map<string, number>();
    m.set(userId, (m.get(userId) ?? 0) + 1);
    open.set(runId, m);
    leftAt.get(runId)?.delete(userId);
  }
  let set = listeners.get(runId);
  if (!set) {
    set = new Set();
    listeners.set(runId, set);
  }
  set.add(fn);
  return () => {
    if (userId) {
      const m = open.get(runId);
      const n = (m?.get(userId) ?? 1) - 1;
      if (m && n > 0) m.set(userId, n);
      else {
        m?.delete(userId);
        const l = leftAt.get(runId) ?? new Map<string, number>();
        l.set(userId, Date.now());
        leftAt.set(runId, l);
      }
    }
    const s = listeners.get(runId);
    if (!s) return;
    s.delete(fn);
    if (s.size === 0) listeners.delete(runId);
  };
}

export function publish(runId: string, e: SoloStreamEvent): void {
  for (const fn of listeners.get(runId) ?? []) {
    try {
      fn(e);
    } catch {
      // a broken listener must not stop the others
    }
  }
}

export function listenerCount(runId: string): number {
  return listeners.get(runId)?.size ?? 0;
}

/**
 * Members who have been gone longer than `graceMs`: no open stream, and their last one closed that
 * long ago — or never opened since this process started (a deploy counts as everyone away only
 * after the grace, measured from the process start).
 */
const bootAt = Date.now();
export function awayMembers(
  runId: string,
  userIds: readonly string[],
  graceMs: number,
  now = Date.now(),
): Set<string> {
  const out = new Set<string>();
  for (const u of userIds) {
    if ((open.get(runId)?.get(u) ?? 0) > 0) continue;
    const since = leftAt.get(runId)?.get(u) ?? bootAt;
    if (now - since >= graceMs) out.add(u);
  }
  return out;
}

// Live updates per run: the SSE route subscribes, the turn runner and battle routes publish. In
// memory and per process — the client re-reads the run on (re)connect, so nothing is lost when a
// deploy drops the stream.

import type { SoloStreamEvent } from "@boardgames/core/protocol";

type Listener = (e: SoloStreamEvent) => void;

const listeners = new Map<string, Set<Listener>>();

export function subscribe(runId: string, fn: Listener): () => void {
  let set = listeners.get(runId);
  if (!set) {
    set = new Set();
    listeners.set(runId, set);
  }
  set.add(fn);
  return () => {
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

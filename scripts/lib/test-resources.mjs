// How many vitest workers this machine can afford right now — scheduling for
// speed, never part of a verdict (docs/testing.md): a starved run is slower,
// not red.
//
// Each worker costs memory (a whole module graph; web's carries a jsdom, the
// server's can start chess/Go engines). Measured 2026-11-05 as the peak of a
// suite's process tree at 2 workers, minus the main process: core ~250 MB,
// server ~550 MB, web ~450 MB a worker, plus ~500 MB for vitest itself. The
// numbers below round those up. A worker is never more than half the cores:
// the laptop is shared with editors, browsers and other sessions.

import { readFileSync } from "node:fs";
import { availableParallelism, freemem } from "node:os";

const WORKER_MB = { core: 350, server: 650, web: 550 };
const BASE_MB = 500;
/** Left for everything else on the machine. */
export const HEADROOM_MB = 1024;

/** MemAvailable (what can be allocated without swapping), in MB. */
export function availableMb() {
  try {
    const kb = /MemAvailable:\s+(\d+) kB/.exec(readFileSync("/proc/meminfo", "utf8"))?.[1];
    if (kb) return Math.round(Number(kb) / 1024);
  } catch {
    // not Linux
  }
  return Math.round(freemem() / 1024 / 1024);
}

/** Workers for one package's suite, given what is free now. */
export function workersFor(pkg) {
  const perWorker = WORKER_MB[pkg] ?? 500;
  const byMemory = Math.floor((availableMb() - BASE_MB - HEADROOM_MB) / perWorker);
  const byCores = Math.max(1, Math.floor(availableParallelism() / 2));
  return Math.max(1, Math.min(byMemory, byCores));
}

// ── Waiting for room ─────────────────────────────────────────────────────
//
// A job that starts without the memory it needs doesn't run slower — the
// laptop swaps until something is OOM-killed (2026-12-01: the hook's typecheck
// and a suite started into ~2 GB free and took the session down). So a heavy
// job waits until there is room for it, and only gives up waiting after
// `maxWaitMs`, running anyway with a warning. CI never waits.

/** Peak memory of one `tsc -b --noEmit`, measured 2026-12-01 (rounded up). */
export const TYPECHECK_MB = { core: 1400, server: 1700, web: 2000 };

/** The memory one suite needs to start with a single worker. */
export function suiteMb(pkg) {
  return BASE_MB + (WORKER_MB[pkg] ?? 500);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Resolve once `needMb` (plus the headroom left for everything else) is
 * available, or after `maxWaitMs`. Prints why it is waiting, every 30 s.
 */
export async function waitForMemory(needMb, label, { maxWaitMs = 10 * 60_000 } = {}) {
  if (process.env.CI) return;
  const want = needMb + HEADROOM_MB;
  const started = Date.now();
  let lastSay = 0;
  while (availableMb() < want) {
    const waited = Date.now() - started;
    if (waited >= maxWaitMs) {
      console.warn(
        `${label}: still only ${availableMb()} MB free after ${Math.round(waited / 60_000)} min — running anyway`,
      );
      return;
    }
    if (Date.now() - lastSay >= 30_000) {
      lastSay = Date.now();
      console.log(
        `${label}: waiting for ${want} MB free (${availableMb()} MB now) — close something to go sooner`,
      );
    }
    await sleep(3000);
  }
}

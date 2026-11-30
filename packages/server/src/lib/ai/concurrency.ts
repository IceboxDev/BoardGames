/**
 * A cap on how many calls run at once — a provider rejects bursts past its
 * own concurrency limit (seen on the Codenames and Decrypto benches). Each
 * game feature keeps its own limiter; calls past the cap wait their turn.
 *
 * A waiting call may say what it is worth and how long it can wait
 * (`SlotOptions`): the lowest `priority` goes first (FIFO among equals),
 * and a call whose `deadlineAt` passes — or whose `signal` aborts — while
 * it waits leaves the queue with a `SlotExpiredError` instead of starting a
 * model call nobody will read.
 */

export interface SlotOptions {
  /** Lower goes first (default 0). */
  readonly priority?: number;
  /** Epoch ms after which the call is pointless; it is dropped if still waiting then. */
  readonly deadlineAt?: number;
  /** Abort = give up the place in the queue. */
  readonly signal?: AbortSignal;
}

/** The call never got a slot: its deadline passed or it was aborted while waiting. */
export class SlotExpiredError extends Error {
  constructor(why: "deadline" | "aborted") {
    super(
      why === "deadline" ? "deadline passed while waiting for a slot" : "aborted while waiting",
    );
    this.name = "SlotExpiredError";
  }
}

interface Waiter {
  readonly priority: number;
  readonly seq: number;
  readonly go: () => void;
}

export type Slot = <T>(run: () => Promise<T>, opts?: SlotOptions) => Promise<T>;

export function limitConcurrency(max: number): Slot {
  const cap = Math.max(1, max);
  let running = 0;
  let seq = 0;
  const waiting: Waiter[] = [];

  const next = () => {
    let best = -1;
    for (let i = 0; i < waiting.length; i++) {
      const w = waiting[i];
      const b = best >= 0 ? waiting[best] : undefined;
      if (w && (!b || w.priority < b.priority || (w.priority === b.priority && w.seq < b.seq))) {
        best = i;
      }
    }
    const w = best >= 0 ? waiting.splice(best, 1)[0] : undefined;
    if (w) {
      // Hand the slot straight over, so no newcomer slips in between.
      running++;
      w.go();
    }
  };

  const acquire = (opts: SlotOptions): Promise<void> => {
    const expired = (): SlotExpiredError | null =>
      opts.signal?.aborted
        ? new SlotExpiredError("aborted")
        : opts.deadlineAt !== undefined && Date.now() >= opts.deadlineAt
          ? new SlotExpiredError("deadline")
          : null;
    const now = expired();
    if (now) return Promise.reject(now);
    if (running < cap && waiting.length === 0) {
      running++;
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const waiter: Waiter = {
        priority: opts.priority ?? 0,
        seq: seq++,
        go: () => {
          cleanup();
          resolve();
        },
      };
      const leave = (err: SlotExpiredError) => {
        const i = waiting.indexOf(waiter);
        if (i >= 0) waiting.splice(i, 1);
        cleanup();
        reject(err);
      };
      const onAbort = () => leave(new SlotExpiredError("aborted"));
      const cleanup = () => {
        if (timer !== undefined) clearTimeout(timer);
        opts.signal?.removeEventListener("abort", onAbort);
      };
      if (opts.deadlineAt !== undefined) {
        timer = setTimeout(
          () => leave(new SlotExpiredError("deadline")),
          Math.max(0, opts.deadlineAt - Date.now()),
        );
      }
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      waiting.push(waiter);
    });
  };

  return async <T>(run: () => Promise<T>, opts: SlotOptions = {}): Promise<T> => {
    await acquire(opts); // holds a slot from here (counted in `running`)
    try {
      return await run();
    } finally {
      running--;
      next();
    }
  };
}

/** A positive integer from an env var, or `fallback`. */
export function envConcurrency(name: string, fallback: number): number {
  return Math.max(1, Number(process.env[name]) || fallback);
}

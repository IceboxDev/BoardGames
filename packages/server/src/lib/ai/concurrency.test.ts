import { describe, expect, it } from "vitest";
import { limitConcurrency, SlotExpiredError } from "./concurrency";

/** A call that runs until `release()`. */
function held() {
  let release: () => void = () => {};
  const done = new Promise<void>((r) => {
    release = r;
  });
  return { run: () => done, release };
}

const settle = () => new Promise((r) => setImmediate(r));

describe("limitConcurrency", () => {
  it("never runs more than the cap, even as slots change hands", async () => {
    const slot = limitConcurrency(2);
    let running = 0;
    let peak = 0;
    const calls = Array.from({ length: 6 }, () => held());
    const all = calls.map((c) =>
      slot(async () => {
        running++;
        peak = Math.max(peak, running);
        await c.run();
        running--;
      }),
    );
    for (const c of calls) {
      await settle();
      c.release();
      // A newcomer arriving as a slot is handed over must wait its turn too.
      void slot(async () => {
        running++;
        peak = Math.max(peak, running);
        running--;
      });
    }
    await Promise.all(all);
    expect(peak).toBe(2);
  });

  it("serves the lowest priority first, first come first served among equals", async () => {
    const slot = limitConcurrency(1);
    const first = held();
    const order: string[] = [];
    const busy = slot(first.run);
    const queued = [
      slot(async () => order.push("talk-a"), { priority: 2 }),
      slot(async () => order.push("vote"), { priority: 1 }),
      slot(async () => order.push("night"), { priority: 0 }),
      slot(async () => order.push("talk-b"), { priority: 2 }),
    ];
    first.release();
    await Promise.all([busy, ...queued]);
    expect(order).toEqual(["night", "vote", "talk-a", "talk-b"]);
  });

  it("drops a waiting call whose deadline passes or whose signal aborts, without running it", async () => {
    const slot = limitConcurrency(1);
    const first = held();
    const busy = slot(first.run);
    let ran = 0;
    const late = slot(async () => ran++, { deadlineAt: Date.now() + 5 });
    const controller = new AbortController();
    const aborted = slot(async () => ran++, { signal: controller.signal });
    // Both are watched before either can reject.
    const dropped = Promise.all([
      expect(late).rejects.toBeInstanceOf(SlotExpiredError),
      expect(aborted).rejects.toBeInstanceOf(SlotExpiredError),
    ]);
    controller.abort();
    await dropped;
    first.release();
    await busy;
    expect(ran).toBe(0);
    // And the slot is free again.
    await expect(slot(async () => "ok")).resolves.toBe("ok");
  });

  it("refuses at once a call that is already too late", async () => {
    const slot = limitConcurrency(4);
    await expect(slot(async () => 1, { deadlineAt: Date.now() - 1 })).rejects.toBeInstanceOf(
      SlotExpiredError,
    );
  });
});

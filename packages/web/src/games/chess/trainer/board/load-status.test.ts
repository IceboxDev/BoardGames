import { describe, expect, it } from "vitest";
import { loadStatus, NO_TREE_LOAD, type TrainerLoad, type TreeLoad, timeLeft } from "./load-status";

const MB = 1e6;
const tree = (over: Partial<TreeLoad>): TreeLoad => ({ ...NO_TREE_LOAD, total: 7.3 * MB, ...over });
const load = (over: Partial<TrainerLoad> = {}, w: Partial<TreeLoad> = {}): TrainerLoad => ({
  link: false,
  list: false,
  trees: { w: tree({ stage: "ready", ...w }), b: tree({ stage: "queued" }) },
  retry: () => {},
  ...over,
});
const status = (l: TrainerLoad, o: { building?: boolean; scheduleLoading?: boolean } = {}) =>
  loadStatus({ load: l, color: "w", building: false, scheduleLoading: false, ...o });

describe("loadStatus", () => {
  it("names each step in order while the trainer opens", () => {
    expect(status(load({ link: true }))?.line).toBe("Checking your lichess connection…");
    expect(status(load({ list: true }))?.line).toBe("Finding your opening trees…");
    expect(status(load({}, { stage: "waiting" }))).toMatchObject({
      line: "Asking for your White tree…",
      detail: "7.3 MB",
    });
    expect(status(load({}, { stage: "reading" }))?.line).toBe("Reading your White tree…");
    expect(status(load(), { building: true })?.line).toBe("Getting your White tree ready…");
    expect(status(load(), { scheduleLoading: true })?.line).toBe("Loading your review schedule…");
    expect(status(load())).toBeNull();
  });

  it("counts a download in MB with the time left once there is a pace", () => {
    const s = status(
      load({}, { stage: "downloading", received: 2.1 * MB, startedAt: 1000, at: 2000 }),
    );
    // 2.1 MB in 1 s: 5.2 MB more takes about 3 s.
    expect(s).toMatchObject({
      line: "Downloading your White tree",
      detail: "2.1 of 7.3 MB · about 3 s",
      short: "White · 2.1/7.3 MB",
      failed: false,
    });
    expect(s?.fraction).toBeCloseTo(0.15 + 0.7 * (2.1 / 7.3));
  });

  it("only waits for the colour on screen: the other one's download holds nothing up", () => {
    const l = load({}, { stage: "ready" });
    expect(status({ ...l, trees: { ...l.trees, b: tree({ stage: "downloading" }) } })).toBeNull();
  });

  it("says when it is trying again by itself", () => {
    expect(status(load({}, { stage: "waiting", failures: 1 }))?.line).toBe(
      "The download stopped · asking again for your White tree…",
    );
  });

  it("says when a download failed", () => {
    expect(status(load({}, { stage: "failed", received: 3.9 * MB }))).toMatchObject({
      line: "Couldn't download your White tree",
      failed: true,
    });
  });

  it("names the colour on screen", () => {
    const l = load();
    const s = loadStatus({
      load: { ...l, trees: { ...l.trees, b: tree({ stage: "waiting", total: 6.3 * MB }) } },
      color: "b",
      building: false,
      scheduleLoading: false,
    });
    expect(s).toMatchObject({ line: "Asking for your Black tree…", detail: "6.3 MB" });
  });
});

describe("timeLeft", () => {
  it("waits for a pace worth quoting", () => {
    expect(timeLeft(tree({ received: 2 * MB, startedAt: 1000, at: 1300 }))).toBeNull();
    expect(timeLeft(tree({ received: 0.1 * MB, startedAt: 1000, at: 3000 }))).toBeNull();
    expect(timeLeft(tree({ received: 1 * MB, startedAt: 0, at: 30_000 }))).toBe("about 3 min");
    expect(timeLeft(tree({ received: 7.25 * MB, startedAt: 0, at: 5_000 }))).toBeNull();
  });
});

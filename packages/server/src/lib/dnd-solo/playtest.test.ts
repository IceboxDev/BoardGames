import { describe, expect, it } from "vitest";
import { judge, type StyleResult } from "./playtest";

const ok: StyleResult = {
  style: "curious",
  runId: "r",
  turns: 12,
  rolls: 2,
  battles: 1,
  battlesWon: 1,
  leaks: 0,
  errors: 0,
  stuck: false,
  locations: 3,
  status: "active",
  refusals: {},
  spendUsd: 1,
  secondsPerTurn: 10,
};

describe("the playtest gate", () => {
  it("passes a healthy run", () => {
    expect(judge([ok])).toEqual({ passed: true, reasons: [] });
  });
  it("fails a wiped party and a DM refused the same thing again and again", () => {
    const r = judge([
      { ...ok, status: "lost", turns: 0, battles: 2, battlesWon: 0 },
      { ...ok, style: "bold", refusals: { 'start-encounter: no stat block "…"': 3 } },
    ]);
    expect(r.passed).toBe(false);
    expect(r.reasons).toHaveLength(2);
  });
});

import { describe, expect, it } from "vitest";
import { localParts, longestGap, longestRun, median, weekdayOf } from "./time.ts";

describe("wrapped time helpers", () => {
  it("buckets instants into the calendar's local day and hour", () => {
    // 23:30 UTC on 31 Dec is already New Year in Berlin.
    expect(localParts(Date.parse("2025-12-31T23:30:00Z"), "Europe/Berlin")).toEqual({
      dateKey: "2026-01-01",
      hour: 0,
    });
  });

  it("finds the longest run of consecutive days", () => {
    expect(
      longestRun(["2026-01-01", "2026-01-02", "2026-01-04", "2026-01-05", "2026-01-06"]),
    ).toEqual({
      length: 3,
      from: "2026-01-04",
    });
    expect(longestRun([])).toEqual({ length: 0, from: null });
  });

  it("finds the longest gap, bounds included", () => {
    expect(longestGap(["2026-01-05", "2026-01-06"], "2026-01-01", "2026-01-31")).toEqual({
      days: 25,
      from: "2026-01-07",
      to: "2026-01-31",
    });
    expect(longestGap(["2026-01-01"], "2026-01-01", "2026-01-01")).toBeNull();
  });

  it("numbers weekdays from Monday", () => {
    expect(weekdayOf("2026-11-23")).toBe(0);
    expect(weekdayOf("2026-11-29_2")).toBe(6);
  });

  it("takes a median", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

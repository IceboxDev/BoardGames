import { describe, expect, it } from "vitest";
import { christmasEveCountdown, isChristmasNight } from "./christmas-night";

describe("the Christmas party 2026", () => {
  it("is the first night on 19 December 2026 only", () => {
    expect(isChristmasNight("2026-12-19")).toBe(true);
    expect(isChristmasNight("2026-12-19_2")).toBe(false);
    expect(isChristmasNight("2027-12-19")).toBe(false);
  });

  it("counts calendar days to Christmas Eve, whatever the hour", () => {
    expect(christmasEveCountdown(new Date(2026, 11, 19, 0, 5))).toBe("5 days to Christmas Eve");
    expect(christmasEveCountdown(new Date(2026, 11, 19, 23, 55))).toBe("5 days to Christmas Eve");
    expect(christmasEveCountdown(new Date(2026, 11, 23, 12))).toBe("1 day to Christmas Eve");
    expect(christmasEveCountdown(new Date(2026, 11, 24, 12))).toBeNull();
  });
});

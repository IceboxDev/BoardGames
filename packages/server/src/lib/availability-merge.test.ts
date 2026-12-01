import { describe, expect, it } from "vitest";
import { applyAvailabilityEdit } from "./availability-merge.ts";

describe("applyAvailabilityEdit", () => {
  // Stored: a can hidden by a no RSVP (12-06), a maybe shown as can by a yes
  // RSVP (12-18). Shown = what the member's calendar drew.
  const stored = { "2026-12-06": "can", "2026-12-18": "maybe", "2026-12-04": "can" } as const;
  const shown = { "2026-12-18": "can", "2026-12-20": "can", "2026-12-04": "can" } as const;

  it("an untouched map changes nothing", () => {
    const edit = applyAvailabilityEdit(stored, shown, shown);
    expect(edit.next).toEqual(stored);
    expect(edit).toMatchObject({ added: {}, changed: {}, removed: [] });
  });

  it("applies and reports only what differs from the shown map", () => {
    const body = { "2026-12-18": "can", "2026-12-20": "can", "2027-01-09": "maybe" } as const;
    const edit = applyAvailabilityEdit(stored, shown, body);
    expect(edit.added).toEqual({ "2027-01-09": "maybe" });
    expect(edit.removed).toEqual(["2026-12-04"]);
    expect(edit.changed).toEqual({});
    expect(edit.next).toEqual({
      "2026-12-06": "can",
      "2026-12-18": "maybe",
      "2027-01-09": "maybe",
    });
  });

  it("a flip of a shown day is a change", () => {
    const edit = applyAvailabilityEdit(stored, shown, { ...shown, "2026-12-04": "maybe" });
    expect(edit.changed).toEqual({ "2026-12-04": "maybe" });
    expect(edit.next["2026-12-04"]).toBe("maybe");
  });
});

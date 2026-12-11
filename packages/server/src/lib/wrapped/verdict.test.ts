import { describe, expect, it } from "vitest";
import { withoutName } from "./verdict.ts";

describe("withoutName", () => {
  it("drops a leading name and capitalises what follows", () => {
    expect(withoutName("Julian, you showed up in November.", "Julian Rumpfinger")).toBe(
      "You showed up in November.",
    );
  });

  it("drops the name addressed mid-line", () => {
    expect(withoutName("That's a rare way to be new, Adrian. Come back.", "Adrian Slamić")).toBe(
      "That's a rare way to be new. Come back.",
    );
    expect(withoutName("Keep it warm, Juan Carlos!", "Juan Carlos Perez")).toBe("Keep it warm!");
  });

  it("leaves the name when it is part of the sentence", () => {
    expect(withoutName("You and Julian kept winning.", "Julian Rumpfinger")).toBe(
      "You and Julian kept winning.",
    );
  });
});

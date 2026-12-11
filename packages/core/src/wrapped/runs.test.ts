import { describe, expect, it } from "vitest";
import { WrappedSlideSchema } from "../protocol/http/wrapped.ts";
import { longestRunWindow, type RunMark } from "./metrics.ts";

const marks = (s: string): RunMark[] =>
  [...s].map((c) => (c === "W" ? "on" : c === "D" ? "tie" : "off"));

describe("longestRunWindow", () => {
  it("finds the first longest run and keeps the marks around it", () => {
    const run = longestRunWindow(
      marks("LWLWWWLWLL"),
      [...Array(10)].map((_, i) => `2026-07-${10 + i}`),
    );
    expect(run).toEqual({
      marks: marks("LWLWWWLWLL"),
      from: 3,
      length: 3,
      first: "2026-07-13",
      last: "2026-07-15",
    });
  });

  it("a draw breaks a run", () => {
    expect(longestRunWindow(marks("WWDWW"), [])?.length).toBe(2);
  });

  it("is null without a single on", () => {
    expect(longestRunWindow(marks("LLD"), [])).toBeNull();
  });

  it("trims context to at most six marks a side", () => {
    const run = longestRunWindow(marks(`${"L".repeat(20)}WWW${"L".repeat(20)}`), []);
    expect(run?.marks.length).toBe(15);
    expect(run?.from).toBe(6);
  });

  it("caps a very long run at 40 marks", () => {
    const run = longestRunWindow(marks("W".repeat(60)), []);
    expect(run?.marks.length).toBe(40);
    expect(run?.length).toBe(60);
  });
});

describe("stat run field", () => {
  const stat = {
    kind: "stat",
    id: "nights-streak",
    chapter: "nights",
    eyebrow: "",
    headline: "",
    value: 3,
  };
  it("parses with and without a run", () => {
    expect(WrappedSlideSchema.parse(stat)).toBeTruthy();
    expect(
      WrappedSlideSchema.parse({
        ...stat,
        run: { marks: ["off", "on"], from: 1, length: 1, span: "12 Jul" },
      }),
    ).toBeTruthy();
  });
  it("rejects a bad mark", () => {
    expect(() =>
      WrappedSlideSchema.parse({ ...stat, run: { marks: ["x"], from: 0, length: 1 } }),
    ).toThrow();
  });
});

import { describe, expect, it } from "vitest";
import { focusPosition, type Subject } from "./wrapped-art.ts";

const PORTRAIT = 672 / 900;
const GIANT: Subject = { scene: [0.14, 0.62], core: [0.3, 0.62] };

/** The band of the image's height a box shows where `focusPosition` puts it. */
function shown(subject: Subject, box: number): [number, number] {
  const y = Number(focusPosition(subject, PORTRAIT, box).split(" ")[1].replace("%", "")) / 100;
  const visible = PORTRAIT / box;
  const top = y * (1 - visible);
  return [top, top + visible];
}

describe("focusPosition", () => {
  it("shows the whole scene when the frame has room (the personality card)", () => {
    const [top, bottom] = shown(GIANT, 1.35);
    expect(top).toBeLessThanOrEqual(0.14 + 0.002);
    expect(bottom).toBeGreaterThanOrEqual(0.62 - 0.002);
  });

  it("keeps the core whole and as much scene above it as fits (the wide banner)", () => {
    const [top, bottom] = shown(GIANT, 9 / 4);
    expect(top).toBeLessThanOrEqual(0.3 + 0.002);
    expect(bottom).toBeGreaterThanOrEqual(0.62 - 0.002);
  });

  it("never leaves the image", () => {
    const edge: Subject = { scene: [0, 0.1], core: [0, 0.1] };
    expect(shown(edge, 2)[0]).toBe(0);
    const foot: Subject = { scene: [0.9, 1], core: [0.9, 1] };
    expect(shown(foot, 2)[1]).toBeCloseTo(1);
  });

  it("crops at the sides when the frame is narrower than the image", () => {
    expect(focusPosition(GIANT, PORTRAIT, 0.5)).toBe("50% 50%");
  });
});

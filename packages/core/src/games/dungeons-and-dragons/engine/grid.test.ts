import { describe, expect, it } from "vitest";
import {
  areaCells,
  canSee,
  coverBetween,
  feetBetween,
  key,
  lineOfSight,
  makeMap,
  pathCost,
  pathToward,
  reachable,
} from "./grid";

const ROOM = makeMap([
  "..........",
  "....#.....",
  "....#..o..",
  "....#.....",
  "..~~......",
  "..........",
]);

const ctx = {
  map: ROOM,
  size: "medium" as const,
  blocked: new Set<string>(),
  passable: new Set<string>(),
};

describe("grid", () => {
  it("measures distance with 5-foot diagonals", () => {
    expect(feetBetween({ x: 0, y: 0 }, "medium", { x: 3, y: 3 }, "medium")).toBe(15);
    expect(feetBetween({ x: 0, y: 0 }, "large", { x: 3, y: 0 }, "medium")).toBe(10);
  });

  it("walls block sight", () => {
    expect(lineOfSight(ROOM, { x: 3, y: 2 }, { x: 6, y: 2 })).toBe(false);
    expect(lineOfSight(ROOM, { x: 3, y: 5 }, { x: 6, y: 5 })).toBe(true);
    expect(canSee(ROOM, { x: 3, y: 2 }, "medium", { x: 6, y: 2 }, "medium")).toBe(false);
  });

  it("obstacles and creatures give cover", () => {
    expect(coverBetween(ROOM, { x: 5, y: 2 }, "medium", { x: 9, y: 2 }, "medium")).toBe("half");
    expect(coverBetween(ROOM, { x: 0, y: 5 }, "medium", { x: 9, y: 5 }, "medium")).toBe("none");
    expect(
      coverBetween(
        ROOM,
        { x: 0, y: 5 },
        "medium",
        { x: 4, y: 5 },
        "medium",
        new Set([key({ x: 2, y: 5 })]),
      ),
    ).toBe("half");
    expect(coverBetween(ROOM, { x: 3, y: 2 }, "medium", { x: 6, y: 2 }, "medium")).toBe("total");
  });

  it("difficult terrain costs double", () => {
    expect(
      pathCost(ctx, [
        { x: 1, y: 4 },
        { x: 2, y: 4 },
        { x: 3, y: 4 },
        { x: 4, y: 4 },
      ]),
    ).toBe(25);
    expect(
      pathCost(ctx, [
        { x: 3, y: 1 },
        { x: 4, y: 1 },
      ]),
    ).toBeNull();
  });

  it("finds every reachable square within a budget", () => {
    const r = reachable(ctx, { x: 0, y: 0 }, 30);
    expect(r.get(key({ x: 6, y: 0 }))?.cost).toBe(30);
    expect(r.has(key({ x: 7, y: 0 }))).toBe(false);
    expect(r.has(key({ x: 4, y: 1 }))).toBe(false);
  });

  it("never ends a move on an ally", () => {
    const withAlly = { ...ctx, passable: new Set([key({ x: 1, y: 0 })]) };
    const r = reachable(withAlly, { x: 0, y: 0 }, 10);
    expect(r.has(key({ x: 1, y: 0 }))).toBe(false);
    expect(r.has(key({ x: 2, y: 0 }))).toBe(true);
  });

  it("walks around walls toward a target", () => {
    const p = pathToward(ctx, { x: 3, y: 2 }, { x: 6, y: 2 }, "medium", 5, 60);
    expect(p).not.toBeNull();
    const end = p?.[p.length - 1];
    expect(end && feetBetween(end, "medium", { x: 6, y: 2 }, "medium")).toBeLessThanOrEqual(5);
  });

  it("covers spheres and cones", () => {
    const sphere = areaCells(ROOM, { shape: "sphere", size: 5 }, { x: 7, y: 4 });
    expect(sphere).toHaveLength(9);
    const cone = areaCells(
      makeMap(["..........", "..........", "..........", ".........."]),
      { shape: "cone", size: 15 },
      { x: 0, y: 1 },
      { x: 5, y: 1 },
    );
    expect(cone.some((p) => p.x === 3 && p.y === 1)).toBe(true);
    expect(cone.some((p) => p.x === 0)).toBe(false);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const execute = vi.hoisted(() => vi.fn());
vi.mock("../db.ts", () => ({ getDb: () => ({ execute }) }));

const { tableName, withAccountNames } = await import("./seat-names.ts");

beforeEach(() => {
  execute.mockReset();
});

describe("a solo player's table name", () => {
  it("is the first word of the display name, kept short", () => {
    expect(tableName("Mantas Kandratavičius")).toBe("Mantas");
    expect(tableName("  Ada  ")).toBe("Ada");
    expect(tableName("")).toBeNull();
    expect(tableName("x".repeat(40))).toHaveLength(24);
  });

  it("fills each unnamed person's seat from their account; bots and named seats stay as they are", async () => {
    execute.mockResolvedValue({ rows: [{ id: "u1", name: "Mantas K" }] });
    const seats = await withAccountNames([
      { kind: "ai", strategy: "botc-regular", userId: null, name: null },
      { kind: "human", userId: "u1", name: null },
      { kind: "human", userId: "u2", name: "Basil" },
    ]);
    expect(seats.map((s) => s.name)).toEqual([null, "Mantas", "Basil"]);
    expect(execute).toHaveBeenCalledOnce();
    expect(execute.mock.calls[0]?.[0].args).toEqual(["u1"]);
  });

  it("asks nothing when nobody needs a name", async () => {
    const seats = [{ kind: "human" as const, userId: null, name: null }];
    expect(await withAccountNames(seats)).toBe(seats);
    expect(execute).not.toHaveBeenCalled();
  });
});

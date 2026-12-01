import { describe, expect, it } from "vitest";
import {
  BattleRequestSchema,
  CreateRunRequestSchema,
  PostTurnRequestSchema,
  SoloStreamEventSchema,
} from "./dnd-solo";

describe("dnd-solo protocol", () => {
  it("accepts a run with a premade hero and a sheet companion", () => {
    const r = CreateRunRequestSchema.parse({
      packId: "wound-of-the-forest",
      party: [
        { kind: "premade", premadeId: "brannoc", control: "player" },
        { kind: "sheet", characterId: "c1", control: "companion" },
      ],
      options: {},
    });
    expect(r.options.difficulty).toBe("standard");
  });

  it("rejects an empty or oversized party", () => {
    expect(() => CreateRunRequestSchema.parse({ packId: "x", party: [], options: {} })).toThrow();
    const five = Array.from({ length: 5 }, () => ({
      kind: "premade",
      premadeId: "a",
      control: "companion",
    }));
    expect(() => CreateRunRequestSchema.parse({ packId: "x", party: five, options: {} })).toThrow();
  });

  it("bounds a turn's text", () => {
    expect(PostTurnRequestSchema.parse({ text: "  I knock.  " }).text).toBe("I knock.");
    expect(() => PostTurnRequestSchema.parse({ text: "" })).toThrow();
    expect(() => PostTurnRequestSchema.parse({ text: "x".repeat(1201) })).toThrow();
  });

  it("validates battle commands", () => {
    expect(() =>
      BattleRequestSchema.parse({
        seq: 3,
        cmd: { type: "move", unit: "h", path: [{ x: 0, y: 0 }] },
      }),
    ).toThrow();
    expect(
      BattleRequestSchema.parse({ seq: 3, cmd: { type: "end-turn", unit: "h" } }).cmd.type,
    ).toBe("end-turn");
  });

  it("parses stream events", () => {
    expect(
      SoloStreamEventSchema.parse({ type: "narration", turnId: "t", text: "The door creaks." })
        .type,
    ).toBe("narration");
    expect(() => SoloStreamEventSchema.parse({ type: "nope" })).toThrow();
  });
});

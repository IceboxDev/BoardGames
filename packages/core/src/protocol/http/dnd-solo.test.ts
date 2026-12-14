import { describe, expect, it } from "vitest";
import {
  BattleRequestSchema,
  CreateRunRequestSchema,
  JoinLobbyRequestSchema,
  LobbyCompanionsRequestSchema,
  LobbyHeroSchema,
  PostTurnRequestSchema,
  PostTurnResponseSchema,
  SoloStreamEventSchema,
} from "./dnd-solo";

describe("dnd-solo protocol", () => {
  it("accepts a run with a premade hero and a premade companion", () => {
    const r = CreateRunRequestSchema.parse({
      packId: "wound-of-the-forest",
      party: [
        { kind: "premade", premadeId: "brannoc", control: "player" },
        { kind: "premade", premadeId: "sela", control: "companion" },
      ],
      options: {},
    });
    expect(r.options.difficulty).toBe("standard");
  });

  it("never takes a tabletop character sheet", () => {
    expect(() =>
      CreateRunRequestSchema.parse({
        packId: "x",
        party: [{ kind: "sheet", characterId: "c1", control: "player" }],
        options: {},
      }),
    ).toThrow();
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

  it("takes a lobby hero, a join code and a queued turn", () => {
    expect(JoinLobbyRequestSchema.parse({ code: " abc234 " }).code).toBe("ABC234");
    expect(() => JoinLobbyRequestSchema.parse({ code: "ABCD10" })).toThrow();
    expect(LobbyHeroSchema.parse({ kind: "premade", premadeId: "brannoc" })).toEqual({
      kind: "premade",
      premadeId: "brannoc",
    });
    expect(() => LobbyHeroSchema.parse({ kind: "sheet", characterId: "x" })).toThrow();
    expect(PostTurnResponseSchema.parse({ turn: null, queued: true }).queued).toBe(true);
    expect(() =>
      LobbyCompanionsRequestSchema.parse({ companions: ["a", "b", "c", "d", "e"] }),
    ).toThrow();
  });
});

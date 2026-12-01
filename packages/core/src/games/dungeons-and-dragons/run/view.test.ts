import { describe, expect, it } from "vitest";
import { RunViewSchema } from "../../../protocol/http/dnd-solo";
import { TEST_PACK } from "../pack/test-pack";
import { applyRunCommand } from "./commands";
import { createRun } from "./state";
import { buildRunView } from "./view";

describe("player view", () => {
  const start = {
    packId: TEST_PACK.meta.id,
    packVersion: 1,
    seed: 9,
    party: [
      {
        kind: "builder" as const,
        id: "hero",
        control: "player" as const,
        input: {
          ...(TEST_PACK.premades[0]?.builder ?? ({} as never)),
          persona: "",
          portrait: null,
        },
      },
    ],
    options: {
      difficulty: "standard" as const,
      language: "en" as const,
      narration: "standard" as const,
    },
  };

  it("never carries DM secrets, and parses", () => {
    let s = createRun(TEST_PACK, start);
    s = applyRunCommand(TEST_PACK, s, { type: "move-party", to: "den" }).state;
    s = applyRunCommand(TEST_PACK, s, {
      type: "start-encounter",
      encounter: "wolves",
      adhoc: [],
      surprise: "none",
    }).state;
    const view = buildRunView(TEST_PACK, s, { id: "r1", autosaves: [], dmResting: null });
    expect(() => RunViewSchema.parse(view)).not.toThrow();
    const text = JSON.stringify(view);
    for (const c of TEST_PACK.clues) expect(text).not.toContain(c.text);
    expect(text).not.toContain(TEST_PACK.digest);
    expect(text).not.toContain("rngState");
    expect(text).not.toContain(TEST_PACK.locations[1]?.description ?? "§");
    // Enemies show a band, never their stat block. (3 wolves scale to 1 for a lone hero.)
    expect(view.others.length).toBe(1);
    expect(text).not.toContain("Pack Tactics");
    expect(view.battle?.order.length).toBe(2);
  });
});

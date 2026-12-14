import { TEST_PACK } from "@boardgames/core/games/dungeons-and-dragons/pack/test-pack";
import { createRun } from "@boardgames/core/games/dungeons-and-dragons/run/state";
import type { ModelMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setAgentModelForTests } from "../ai/agent";
import { resetAiLedgerForTests } from "../ai/ledger";
import { rollResultMessage, runDm, type TurnSession } from "./dm";
import { companionFloor, dmInstructions, leaksMechanics, turnBrief } from "./prompts";

const USAGE = {
  inputTokens: { total: 1000, noCache: 1000, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 100, text: 100, reasoning: undefined },
};

type Step = { calls: { tool: string; input: unknown }[] } | { text: string };

function scripted(steps: Step[]) {
  let i = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => {
      const st = steps[Math.min(i, steps.length - 1)];
      i += 1;
      if (st && "calls" in st) {
        return {
          content: st.calls.map((c, k) => ({
            type: "tool-call" as const,
            toolCallId: `call_${i}_${k}`,
            toolName: c.tool,
            input: JSON.stringify(c.input),
          })),
          finishReason: { unified: "tool-calls" as const, raw: undefined },
          usage: USAGE,
          warnings: [],
        };
      }
      return {
        content: [{ type: "text" as const, text: st?.text ?? "" }],
        finishReason: { unified: "stop" as const, raw: undefined },
        usage: USAGE,
        warnings: [],
      };
    },
  });
}

function groupSession(): TurnSession {
  const [a, b] = TEST_PACK.premades;
  if (!a || !b) throw new Error("premades");
  const state = createRun(TEST_PACK, {
    packId: TEST_PACK.meta.id,
    packVersion: 1,
    seed: 78,
    party: [
      {
        kind: "builder",
        id: "pc1",
        control: "player",
        input: { ...a.builder, persona: "", portrait: null },
      },
      {
        kind: "builder",
        id: "pc2",
        control: "player",
        input: { ...b.builder, persona: "", portrait: null },
      },
    ],
    options: { difficulty: "standard", language: "en", narration: "standard" },
    controllers: { pc1: "user-a", pc2: "user-b" },
  });
  return { pack: TEST_PACK, state, entries: [], turnId: "t1", onEvents: () => {} };
}

function session(): TurnSession {
  const p = TEST_PACK.premades[0];
  if (!p) throw new Error("premade");
  const state = createRun(TEST_PACK, {
    packId: TEST_PACK.meta.id,
    packVersion: 1,
    seed: 77,
    party: [
      {
        kind: "builder",
        id: "pc1",
        control: "player",
        input: { ...p.builder, persona: "", portrait: null },
      },
    ],
    options: { difficulty: "standard", language: "en", narration: "standard" },
  });
  return { pack: TEST_PACK, state, entries: [], turnId: "t1", onEvents: () => {} };
}

beforeEach(() => {
  resetAiLedgerForTests();
  vi.stubEnv("AI_SUSPENDED", "");
  vi.stubEnv("AI_PROFILE", "anthropic");
});
afterEach(() => {
  setAgentModelForTests(null);
  vi.unstubAllEnvs();
});

describe("the DM agent", () => {
  it("at a table of several people, the named hero rolls and no hero is rolled for", async () => {
    const sess = groupSession();
    expect(dmInstructions(sess.pack, sess.state)).toContain("A TABLE OF SEVERAL PLAYERS");
    setAgentModelForTests(
      scripted([
        {
          calls: [
            {
              tool: "roll_check",
              input: { who: "pc2", ability: "str", skill: null, dc: 10, reason: "Lift" },
            },
          ],
        },
        {
          calls: [
            {
              tool: "ask_hero_to_roll",
              input: {
                who: "pc2",
                ability: "dex",
                skill: null,
                dc: 12,
                advantage: "normal",
                reason: "Catch it",
                clue: null,
              },
            },
          ],
        },
      ]),
    );
    const r = await runDm({ sess, messages: [{ role: "user", content: "brief" }], budgetUsd: 1 });
    // roll_check on a person's hero was refused: nothing was rolled for them.
    expect(sess.entries).toHaveLength(0);
    expect(r.outcome.kind).toBe("pause");
    if (r.outcome.kind !== "pause") return;
    expect(r.outcome.pending.who).toBe("pc2");
  });

  it("acts through tools, pauses for the hero's roll, then narrates", async () => {
    const sess = session();
    setAgentModelForTests(
      scripted([
        { calls: [{ tool: "meet_npc", input: { npc: "maren" } }] },
        {
          calls: [
            {
              tool: "ask_hero_to_roll",
              input: {
                ability: "wis",
                skill: "survival",
                dc: 12,
                advantage: "normal",
                reason: "Read the claw marks",
                clue: "wolf-count",
              },
            },
          ],
        },
      ]),
    );
    const first = await runDm({
      sess,
      messages: [{ role: "user", content: "brief" }],
      budgetUsd: 1,
    });
    expect(first.outcome.kind).toBe("pause");
    expect(sess.state.npcsMet).toContain("maren");
    expect(sess.entries.map((e) => e.command.type)).toEqual(["meet-npc"]);
    if (first.outcome.kind !== "pause") return;
    expect(first.outcome.pending).toMatchObject({ who: "pc1", dc: 12, clue: "wolf-count" });

    setAgentModelForTests(
      scripted([
        {
          calls: [
            {
              tool: "narrate",
              input: {
                narration: "The marks tell a story of three hunters.",
                speech: [{ who: "maren", name: "", text: "Three of them. Be careful." }],
                suggestions: ["Climb the hill", "Ask Maren more"],
              },
            },
          ],
        },
      ]),
    );
    const resumed: ModelMessage[] = [
      ...first.outcome.messages,
      rollResultMessage(first.outcome.pending.toolCallId, "SUCCESS"),
    ];
    const second = await runDm({ sess, messages: resumed, budgetUsd: 1 });
    expect(second.outcome.kind).toBe("done");
    if (second.outcome.kind !== "done") return;
    expect(second.outcome.narration.speech[0]).toMatchObject({ who: "maren", name: "Maren" });
    expect(second.outcome.narration.suggestions).toHaveLength(2);
  });

  it("hands refusals back to the model instead of breaking the run", async () => {
    const sess = session();
    setAgentModelForTests(
      scripted([
        {
          calls: [
            { tool: "reveal_clue", input: { clue: "bell" } },
            { tool: "move_party", input: { to: "moon" } },
          ],
        },
        {
          calls: [
            {
              tool: "narrate",
              input: {
                narration: "Maren hesitates.",
                speech: [],
                suggestions: ["Press her", "Leave"],
              },
            },
          ],
        },
      ]),
    );
    const r = await runDm({ sess, messages: [{ role: "user", content: "brief" }], budgetUsd: 1 });
    expect(r.outcome.kind).toBe("done");
    expect(sess.entries).toHaveLength(0);
    expect(sess.state.clues).toEqual([]);
  });

  it("won't let the DM roll for the hero", async () => {
    const sess = session();
    setAgentModelForTests(
      scripted([
        {
          calls: [
            {
              tool: "roll_check",
              input: { who: "pc1", ability: "str", skill: "athletics", dc: 10, reason: "x" },
            },
          ],
        },
        {
          calls: [
            {
              tool: "narrate",
              input: {
                narration: "You consider the climb.",
                speech: [],
                suggestions: ["Climb", "Wait"],
              },
            },
          ],
        },
      ]),
    );
    await runDm({ sess, messages: [{ role: "user", content: "brief" }], budgetUsd: 1 });
    expect(sess.entries).toHaveLength(0);
  });
});

describe("DM prompts", () => {
  it("keep secrets in the DM's brief only and name the floor", () => {
    const sess = session();
    const brief = turnBrief({
      pack: TEST_PACK,
      s: sess.state,
      chronicle: "",
      recent: [],
      playerText: "Hello",
      to: null,
      floor: null,
    });
    expect(brief).toContain("DM-ONLY");
    expect(brief).toContain("The bell lies at the bottom of the well.");
    expect(dmInstructions(TEST_PACK, sess.state)).toContain("narrate");
    expect(companionFloor(sess.state, "hi", [])).toBeNull();
  });

  it("spots mechanics in narration", () => {
    expect(leaksMechanics("The wolf takes 7 damage.")).toBe(true);
    expect(leaksMechanics("You need a DC 15 check.")).toBe(true);
    expect(leaksMechanics("The wolf yelps and limps back into the dark.")).toBe(false);
  });
});

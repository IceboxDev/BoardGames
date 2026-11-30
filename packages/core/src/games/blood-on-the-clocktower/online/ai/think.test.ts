import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BotcConfigSchema } from "../../manifest.ts";
import { createOnlineGame } from "../create.ts";
import { playerView } from "../view.ts";
import { playerBrief } from "./brief.ts";
import { think } from "./think.ts";
import type { AgentCall, BotcAiAgent, Decision } from "./types.ts";

const game = createOnlineGame({
  names: ["Storyteller", "Ada", "Basil", "Clara", "Dorian", "Edith", "Felix", "Greta"],
  config: BotcConfigSchema.parse({}),
  seed: 2,
});

const decision: Decision = {
  game: 2,
  key: "vote:1:2:4:3",
  seat: 3,
  deadlineMs: 20_000,
  request: {
    role: "player",
    tier: "botc-regular",
    seat: 3,
    brief: playerBrief(playerView(game, 3), { notes: "" }),
    ask: {
      kind: "vote",
      nominee: 4,
      nominator: 2,
      exile: false,
      ghost: false,
      alive: 7,
      needed: 4,
      toBeat: 4,
      onTheBlock: null,
    },
  },
  fallback: { kind: "vote", raise: false },
};

/** An agent that never answers, and keeps the call it was given. */
function hanging(): { agent: BotcAiAgent; calls: AgentCall[] } {
  const calls: AgentCall[] = [];
  return {
    calls,
    agent: {
      decide: (_request, call) => {
        calls.push(call);
        return new Promise<never>(() => {});
      },
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("think", () => {
  it("tells the agent its deadline and what the call is for", async () => {
    const seen: AgentCall[] = [];
    const now = Date.now();
    const thought = await think(
      {
        decide: async (_r, call) => {
          seen.push(call);
          return { raise: true, notes: null, costUsd: 0.002, callId: "c-9" };
        },
      },
      decision,
    );
    expect(seen[0]?.deadlineAt).toBe(now + 20_000);
    expect(seen[0]?.trace).toEqual({ game: 2, key: "vote:1:2:4:3", seat: 3 });
    expect(thought).toMatchObject({
      answer: { kind: "vote", raise: true },
      standIn: false,
      costUsd: 0.002,
      callId: "c-9",
    });
    expect(thought.reason).toBeUndefined();
  });

  it("at the deadline the stand-in answers and the agent's call is aborted", async () => {
    const { agent, calls } = hanging();
    const pending = think(agent, decision);
    await vi.advanceTimersByTimeAsync(19_999);
    expect(calls[0]?.signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const thought = await pending;
    expect(thought).toMatchObject({ standIn: true, reason: "timeout", answer: decision.fallback });
    expect(calls[0]?.signal.aborted).toBe(true);
  });

  it("whoever asked going away aborts the call too", async () => {
    const { agent, calls } = hanging();
    const controller = new AbortController();
    void think(agent, decision, { signal: controller.signal });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    expect(calls[0]?.signal.aborted).toBe(true);
  });

  it("says why the stand-in answered: out of time, an error, or an answer the rules refuse", async () => {
    const throwing = (err: Error): BotcAiAgent => ({
      decide: async () => {
        throw err;
      },
    });
    const queued = Object.assign(new Error("deadline passed while waiting"), {
      name: "SlotExpiredError",
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await think(throwing(queued), decision)).reason).toBe("timeout");
    expect((await think(throwing(new Error("500")), decision)).reason).toBe("error");
    const nonsense: BotcAiAgent = { decide: async () => ({ raise: "maybe" }) };
    expect((await think(nonsense, decision)).reason).toBe("refused");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import { botcSpec, withBotcAgent } from "./machine.ts";
import { BotcConfigSchema } from "./manifest.ts";
import type { AgentRequest, BotcAiAgent } from "./online/ai/types.ts";
import { BotcReplayLogSchema } from "./online/state.ts";

function allBots(
  agent: BotcAiAgent,
  players = 7,
  edition: "trouble-brewing" | "bad-moon-rising" = "trouble-brewing",
) {
  const seats = Array.from(
    { length: players + 1 },
    () => ({ kind: "ai", strategy: "botc-regular" }) as const,
  );
  const actor = createActor(withBotcAgent(agent)).start();
  actor.send(botcSpec.buildStart({ seats, config: BotcConfigSchema.parse({ edition }), seed: 5 }));
  return actor;
}

/** Answers every night prompt with the first living candidate; votes and talk get a pass. */
const quick: BotcAiAgent = {
  async decide(request: AgentRequest) {
    if (request.role === "storyteller") {
      return request.ask.kind === "st-heir" ? { option: 0 } : { payload: request.ask.truthPayload };
    }
    const ask = request.ask;
    if (ask.kind === "night") {
      const alive = new Set(request.brief.town.filter((t) => t.alive && !t.you).map((t) => t.seat));
      const p = ask.prompt;
      if (p.kind === "character") return { seats: [], character: p.candidates[0] };
      const pool = [...p.candidates].sort((a, b) => Number(alive.has(b)) - Number(alive.has(a)));
      return p.kind === "players"
        ? { seats: pool.slice(0, Math.max(1, p.min)) }
        : { seats: pool.slice(0, 1), character: p.characters[0] };
    }
    if (ask.kind === "vote") return { raise: true };
    if (ask.kind === "nominate")
      return { nominee: ask.onTheBlock ? null : (ask.candidates[0] ?? null) };
    return { messages: [{ to: null, text: "Hello, town." }] };
  },
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the machine with AI bots", () => {
  it("the bots think, answer and play a whole game to its end", async () => {
    const decide = vi.fn(quick.decide);
    const actor = allBots({ decide });
    for (let i = 0; i < 120 && !actor.getSnapshot().matches("over"); i++) {
      await vi.advanceTimersByTimeAsync(60_000);
    }
    const game = actor.getSnapshot().context.game;
    expect(game?.stage).toBe("over");
    expect(decide).toHaveBeenCalled();
    const memory = actor.getSnapshot().context.memory;
    expect(Object.keys(memory.thinking)).toEqual([]);
    expect(Object.values(memory.answers).some((a) => !a.standIn)).toBe(true);
    expect(game?.chat.some((m) => m.text === "Hello, town.")).toBe(true);
    // The replay keeps every decision and the notebooks, and parses.
    const log = BotcReplayLogSchema.parse(botcSpec.getReplayLog(actor.getSnapshot()));
    expect(log.ai?.decisions.length).toBe(Object.keys(memory.answers).length);
    expect(log.ai?.decisions.every((d) => typeof d.seat === "number")).toBe(true);
    actor.stop();
  });

  it("an agent that never answers can't stall the game: the stand-in plays past each deadline", async () => {
    const silent: BotcAiAgent = { decide: () => new Promise<never>(() => {}) };
    const actor = allBots(silent);
    for (let i = 0; i < 60; i++) await vi.advanceTimersByTimeAsync(60_000);
    const game = actor.getSnapshot().context.game;
    // An hour in, days have passed on the stand-in's answers.
    expect(game?.timeline.filter((t) => / dawns\.$/.test(t.text)).length).toBeGreaterThan(1);
    const answers = Object.values(actor.getSnapshot().context.memory.answers);
    expect(answers.length).toBeGreaterThan(0);
    expect(answers.every((a) => a.standIn)).toBe(true);
    actor.stop();
  });

  it("stopping the game aborts every model call still running, and a missed deadline aborts its own", async () => {
    const signals: AbortSignal[] = [];
    const hanging: BotcAiAgent = {
      decide: (_request, call) => {
        signals.push(call.signal);
        return new Promise<never>(() => {});
      },
    };
    const actor = allBots(hanging);
    // Into day 1: the town's first talk is asked of every bot at once.
    for (let i = 0; i < 10 && signals.length < 3; i++) await vi.advanceTimersByTimeAsync(5_000);
    expect(signals.length).toBeGreaterThan(2);
    // The earliest asks are past their deadlines by now; those calls were aborted then.
    await vi.advanceTimersByTimeAsync(31_000);
    const early = signals.slice(0, 3);
    expect(early.every((s) => s.aborted)).toBe(true);
    // The stand-in's answers move the game on; wait until a newer call is out.
    for (let i = 0; i < 40 && signals.every((s) => s.aborted); i++) {
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(signals.some((s) => !s.aborted)).toBe(true);
    actor.stop();
    expect(signals.every((s) => s.aborted)).toBe(true);
  });

  it("past the game's AI budget nobody is asked again; the game plays on as stand-ins", async () => {
    let asked = 0;
    const pricey: BotcAiAgent = {
      async decide(request, call) {
        asked += 1;
        const answer = await quick.decide(request, call);
        return { ...(answer as object), costUsd: 0.01 };
      },
    };
    const seats = Array.from(
      { length: 8 },
      () => ({ kind: "ai", strategy: "botc-regular" }) as const,
    );
    const actor = createActor(withBotcAgent(pricey, { budgetUsd: 0.05 })).start();
    actor.send(botcSpec.buildStart({ seats, config: BotcConfigSchema.parse({}), seed: 5 }));
    for (let i = 0; i < 120 && !actor.getSnapshot().matches("over"); i++) {
      await vi.advanceTimersByTimeAsync(60_000);
    }
    const snapshot = actor.getSnapshot();
    expect(snapshot.context.aiCapped).toBe(true);
    expect(snapshot.context.game?.stage).toBe("over");
    // The calls already out when the cap was reached may finish; none start after it.
    expect(asked).toBeLessThan(5 + 8);
    const log = BotcReplayLogSchema.parse(botcSpec.getReplayLog(snapshot));
    expect(log.aiCost?.capped).toBe(true);
    actor.stop();
  });

  it("without an agent bound, AI tiers are stand-ins and nobody is asked", async () => {
    const seats = Array.from(
      { length: 8 },
      () => ({ kind: "ai", strategy: "botc-regular" }) as const,
    );
    const actor = createActor(botcSpec.machine).start();
    actor.send(botcSpec.buildStart({ seats, config: BotcConfigSchema.parse({}), seed: 5 }));
    for (let i = 0; i < 10; i++) await vi.advanceTimersByTimeAsync(60_000);
    expect(actor.getSnapshot().context.aiOn).toBe(false);
    expect(actor.getSnapshot().context.game?.stage).toBe("play");
    expect(actor.getSnapshot().context.memory.answers).toEqual({});
    actor.stop();
  });
});

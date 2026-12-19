import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import { botcSpec, seatNamesOf, withBotcAgent } from "./machine.ts";
import { BotcConfigSchema } from "./manifest.ts";
import type { OnlineAction } from "./online/actions.ts";
import type { AgentRequest, BotcAiAgent } from "./online/ai/types.ts";
import { nextBotPlan } from "./online/bots.ts";
import { BotcReplayLogSchema } from "./online/state.ts";

function allBots(
  agent: BotcAiAgent,
  players = 7,
  edition: "trouble-brewing" | "bad-moon-rising" = "trouble-brewing",
  seed = 5,
) {
  const seats = Array.from(
    { length: players + 1 },
    () => ({ kind: "ai", strategy: "botc-regular" }) as const,
  );
  const actor = createActor(withBotcAgent(agent)).start();
  actor.send(botcSpec.buildStart({ seats, config: BotcConfigSchema.parse({ edition }), seed }));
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
    if (ask.kind === "whisper-reply") return { reply: null };
    return { say: "Hello, town.", whisper: null, shootAt: null };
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
    // The first decision goes out (one at a time: bots don't think in a burst).
    for (let i = 0; i < 20 && signals.length === 0; i++) await vi.advanceTimersByTimeAsync(5_000);
    expect(signals.length).toBeGreaterThan(0);
    // Past every deadline (30 s at most), that call was aborted then.
    await vi.advanceTimersByTimeAsync(31_000);
    const early = signals.slice(0, 1);
    expect(early.every((s) => s.aborted)).toBe(true);
    // The stand-in's answers move the game on; wait until a newer call is out.
    for (let i = 0; i < 40 && signals.every((s) => s.aborted); i++) {
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(signals.some((s) => !s.aborted)).toBe(true);
    actor.stop();
    expect(signals.every((s) => s.aborted)).toBe(true);
  });

  it("the game's end aborts every model call still out: a finished game bills nothing more", async () => {
    // Square talk never answers, so a line is being written whenever the game ends.
    const signals: AbortSignal[] = [];
    const agent: BotcAiAgent = {
      decide: (request, call) => {
        if (request.role !== "player" || request.ask.kind !== "floor") {
          return quick.decide(request, call);
        }
        signals.push(call.signal);
        return new Promise<never>(() => {});
      },
    };
    // Seed 6 ends by day with a line being written (the 2026-12-14 case: it billed after the end).
    const actor = allBots(agent, 7, "trouble-brewing", 6);
    for (let i = 0; i < 2_000 && !actor.getSnapshot().matches("over"); i++) {
      await vi.advanceTimersByTimeAsync(5_000);
    }
    expect(actor.getSnapshot().matches("over")).toBe(true);
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(actor.getSnapshot().context.memory.thinking).toEqual({});
    actor.stop();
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

describe("the floor, with a person in the circle", () => {
  it("one bot speaks at a time, only when the person asks; the person's own line cancels the one being written", async () => {
    const calls: { key: string; signal: AbortSignal }[] = [];
    // A model that takes 4 s to answer.
    const slow: BotcAiAgent = {
      decide(request, call) {
        calls.push({ key: call.trace.key, signal: call.signal });
        return new Promise((resolve) => {
          setTimeout(() => resolve(quick.decide(request, call)), 4_000);
        });
      },
    };
    const person = 1;
    const seats = Array.from({ length: 8 }, (_, i) =>
      i === person
        ? ({ kind: "human" } as const)
        : ({ kind: "ai", strategy: "botc-regular" } as const),
    );
    const actor = createActor(withBotcAgent(slow)).start();
    actor.send(botcSpec.buildStart({ seats, config: BotcConfigSchema.parse({}), seed: 5 }));
    const game = () => {
      const g = actor.getSnapshot().context.game;
      if (!g) throw new Error("no game");
      return g;
    };
    const send = (action: OnlineAction) =>
      actor.send({ type: "PLAYER_ACTION", player: person, action });
    const floor = () => {
      const view = botcSpec.getPlayerView(actor.getSnapshot(), person);
      return view.floor ?? null;
    };
    const floorCalls = () =>
      Object.keys(actor.getSnapshot().context.memory.thinking).filter((k) =>
        k.startsWith("floor:"),
      );
    // The person plays as the stand-in would, but never talks unasked.
    const play = () => {
      const plan = nextBotPlan(game(), [person]);
      if (plan && plan.at <= Date.now()) {
        for (const a of plan.actions) if (a.kind !== "chat") send(a as OnlineAction);
      }
    };

    // Into day 1, until a bot's line is written and waiting.
    for (let i = 0; i < 400 && floor()?.status !== "ready"; i++) {
      play();
      expect(floorCalls().length).toBeLessThanOrEqual(1);
      await vi.advanceTimersByTimeAsync(1_000);
    }
    const waiting = floor();
    expect(waiting?.status).toBe("ready");
    const botLines = () => game().chat.filter((m) => m.from !== person && m.from !== 0);
    // Nothing is said until the person asks — however long they wait.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(botLines()).toHaveLength(0);

    // "Hear Ada": the line is said, by the bot that had the floor.
    send({ kind: "hear-next" });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(botLines().map((m) => m.from)).toEqual([waiting?.speaker]);

    // The next speaker's line is already being written…
    await vi.advanceTimersByTimeAsync(500);
    expect(floor()?.status).toBe("writing");
    const writing = calls.at(-1);
    expect(writing?.key.startsWith("floor:")).toBe(true);
    // …until the person speaks: that line is dropped and its call aborted.
    send({ kind: "chat", text: "Hold on, everyone." });
    await vi.advanceTimersByTimeAsync(100);
    expect(writing?.signal.aborted).toBe(true);
    expect(floorCalls()).toHaveLength(1);
    expect(floorCalls()[0]).not.toBe(writing?.key);
    actor.stop();
  });
});

describe("names at the table", () => {
  it("a person keeps their own name; a bot never shares it; unnamed solo seats are 'You'", () => {
    const ai = { kind: "ai", strategy: "botc-regular" } as const;
    expect(seatNamesOf([ai, { kind: "human", name: "Ada" }, ai, ai, ai, ai])).toEqual([
      "Storyteller",
      "Ada",
      "Basil",
      "Clara",
      "Dorian",
      "Edith",
    ]);
    // A person named like a bot's usual seat name takes it; that bot gets a spare name.
    const names = seatNamesOf([ai, ai, { kind: "human", name: "ada" }, ai, ai, ai]);
    expect(names[2]).toBe("ada");
    expect(names.filter((n) => n.toLowerCase() === "ada")).toHaveLength(1);
    expect(new Set(names).size).toBe(names.length);
    expect(seatNamesOf([ai, { kind: "human" }, ai, ai, ai, ai])[1]).toBe("You");
  });
});

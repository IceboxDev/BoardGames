import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import { CHARACTERS } from "../characters";
import { getLegalActions } from "../game-engine";
import { resistanceSpec, withResistanceAgent } from "../machine";
import { ResistanceConfigSchema } from "../manifest";
import { ResistanceReplayLogSchema } from "../record";
import type { ResistanceAction } from "../types";
import { cleanLine, sanitize } from "./sanitize";
import type { AgentRequest, ResistanceAiAgent } from "./types";
import { ResistanceAiRecordSchema } from "./types";

type Seat = { kind: "ai"; strategy: string } | { kind: "human"; name?: string | null };

function table(agent: ResistanceAiAgent, seats: Seat[], config: object = {}, seed = 7) {
  const actor = createActor(withResistanceAgent(agent, { budgetUsd: 5 })).start();
  actor.send(
    resistanceSpec.buildStart({ seats, config: ResistanceConfigSchema.parse(config), seed }),
  );
  return actor;
}

const bots = (n: number, strategy = "res-operative"): Seat[] =>
  Array.from({ length: n }, () => ({ kind: "ai", strategy }));

/** Picks the first option, proposes the first names that fit, says one line per floor. */
const quick: ResistanceAiAgent = {
  async decide(request: AgentRequest) {
    const ask = request.ask;
    if (ask.kind === "propose") {
      const m = ask.missions[0];
      return {
        mission: (m?.mission ?? 0) + 1,
        team: ask.names.slice(0, m?.size ?? 2),
        pitch: `Trust me, ${request.brief.you.name} picks well.`,
        notes: "proposed",
        costUsd: 0.001,
      };
    }
    if (ask.kind === "choose")
      return { choice: ask.options[0]?.id, notes: "chose", costUsd: 0.001 };
    return {
      line: `I'm watching ${request.brief.table[0]?.name}.`,
      notes: "talked",
      costUsd: 0.001,
    };
  },
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function untilOver(actor: ReturnType<typeof table>, rounds = 400) {
  for (let i = 0; i < rounds && !actor.getSnapshot().matches("gameOver"); i++) {
    await vi.advanceTimersByTimeAsync(5_000);
  }
}

describe("the machine with LLM operatives", () => {
  it("a table of bots talks, decides and plays a whole game; the replay keeps every decision", async () => {
    const requests: AgentRequest[] = [];
    const actor = table(
      {
        decide: (r, c) => {
          requests.push(r);
          return quick.decide(r, c);
        },
      },
      bots(6),
      { plotCards: true, modules: { trapper: true } },
    );
    await untilOver(actor);
    const snap = actor.getSnapshot();
    expect(snap.matches("gameOver")).toBe(true);
    const talk = snap.context.gameState.record.talk ?? [];
    expect(talk.some((t) => t.text.startsWith("I'm watching"))).toBe(true);
    expect(talk.some((t) => t.text.startsWith("Trust me"))).toBe(true);
    expect(requests.some((r) => r.ask.kind === "floor")).toBe(true);
    const log = ResistanceReplayLogSchema.parse(resistanceSpec.getReplayLog(snap));
    const ai = ResistanceAiRecordSchema.parse(log.ai);
    expect(ai.decisions.length).toBe(Object.keys(snap.context.memory.answers).length);
    expect(Object.values(ai.minds).some((m) => m.notes.length > 0)).toBe(true);
    expect(log.aiCost?.calls).toBeGreaterThan(0);
    actor.stop();
  });

  it("a bot's request holds only what its own seat knows", async () => {
    const requests: AgentRequest[] = [];
    const actor = table(
      {
        decide: (r, c) => {
          requests.push(r);
          return quick.decide(r, c);
        },
      },
      bots(7),
      { modules: { assassin: { bodyGuard: true } } },
      11,
    );
    await untilOver(actor);
    const roles = actor.getSnapshot().context.gameState.record.characters;
    for (const r of requests) {
      const me = r.brief.you.seat;
      const text = JSON.stringify(r.brief);
      for (const [seat, c] of roles.entries()) {
        if (seat === me || c === "resistance" || c === "spy") continue;
        // Another seat's character label appears only if this seat could know it.
        const sighted = r.brief.table[seat]?.known.length ?? 0;
        if (sighted === 0) expect(text).not.toContain(`"${CHARACTERS[c].label}"`);
      }
      // A Resistance operative's brief never marks anyone a spy without a look.
      if (r.brief.you.character === "Resistance Operative") {
        for (const s of r.brief.table) {
          expect(s.known.some((k) => k.includes("spy (you saw"))).toBe(false);
        }
      }
    }
    actor.stop();
  });

  it("an agent that never answers can't stall the table: the stand-in plays past each deadline", async () => {
    const silent: ResistanceAiAgent = { decide: () => new Promise<never>(() => {}) };
    const actor = table(silent, bots(5));
    await untilOver(actor, 2_000);
    const snap = actor.getSnapshot();
    expect(snap.matches("gameOver")).toBe(true);
    const answers = Object.values(snap.context.memory.answers);
    expect(answers.length).toBeGreaterThan(0);
    expect(answers.every((a) => a.standIn && a.reason === "timeout")).toBe(true);
    actor.stop();
  });

  it("nonsense answers are refused and the stand-in plays", async () => {
    const actor = table({ decide: async () => ({ choice: "ZZ", team: ["Nobody"] }) }, bots(5));
    await untilOver(actor);
    const answers = Object.values(actor.getSnapshot().context.memory.answers);
    expect(answers.every((a) => a.standIn && a.reason === "refused")).toBe(true);
    actor.stop();
  });

  it("past the budget the bots play on as stand-ins", async () => {
    const pricey: ResistanceAiAgent = {
      decide: async (r, c) => ({ ...((await quick.decide(r, c)) as object), costUsd: 3 }),
    };
    const actor = table(pricey, bots(5));
    await untilOver(actor);
    const snap = actor.getSnapshot();
    expect(snap.context.aiCapped).toBe(true);
    // Two paid answers reach the $5 cap; nothing after it is asked.
    expect(
      Object.values(snap.context.memory.answers).filter((a) => !a.standIn).length,
    ).toBeLessThan(5);
    actor.stop();
  });

  it("with a person at the table, a line is said only when they ask to hear it", async () => {
    const actor = table(quick, [{ kind: "human", name: "Ada" }, ...bots(4)]);
    await vi.advanceTimersByTimeAsync(20_000);
    let snap = actor.getSnapshot();
    expect(
      (snap.context.gameState.record.talk ?? []).filter((t) => t.text.startsWith("I'm watching")),
    ).toEqual([]);
    const view = resistanceSpec.getPlayerView(snap, 0);
    expect(view?.floor?.available).toBe(true);
    expect(view?.record.names?.[0]).toBe("Ada");
    const hear = resistanceSpec.validateAction(snap, 0, {
      type: "PLAYER_ACTION",
      action: { type: "hear-next" },
    });
    expect(hear.ok).toBe(true);
    if (hear.ok) actor.send(hear.event);
    await vi.advanceTimersByTimeAsync(1_000);
    snap = actor.getSnapshot();
    const said = (snap.context.gameState.record.talk ?? []).filter((t) =>
      t.text.startsWith("I'm watching"),
    );
    expect(said).toHaveLength(1);
    expect(said[0]?.seat).toBe(view?.floor?.speaker);
    actor.stop();
  });

  it("a person's vote while bots think is kept, and the vote settles with everyone's", async () => {
    const actor = table(quick, [{ kind: "human", name: "Ada" }, ...bots(4)]);
    for (let i = 0; i < 40; i++) {
      const snap = actor.getSnapshot();
      const legal = resistanceSpec.getLegalActions(snap, 0);
      const pick: ResistanceAction | undefined =
        legal.find((a) => a.type === "vote") ?? legal.find((a) => a.type === "ready") ?? legal[0];
      if (pick) {
        const v = resistanceSpec.validateAction(snap, 0, { type: "PLAYER_ACTION", action: pick });
        if (v.ok) actor.send(v.event);
      }
      await vi.advanceTimersByTimeAsync(2_000);
      if (actor.getSnapshot().context.gameState.record.rounds[0]?.proposals[0]?.votes) break;
    }
    const votes = actor.getSnapshot().context.gameState.record.rounds[0]?.proposals[0]?.votes;
    expect(votes).toHaveLength(5);
    expect(getLegalActions(actor.getSnapshot().context.gameState, 0)).toBeDefined();
    actor.stop();
  });
});

describe("sanitize", () => {
  const request = (ask: AgentRequest["ask"]): AgentRequest => ({
    tier: "res-operative",
    mind: { notes: "" },
    ask,
    brief: {
      language: "en",
      playerCount: 5,
      you: { seat: 0, name: "Ada", character: "Spy", side: "spy", power: "" },
      rules: [],
      table: ["Ada", "Basil", "Cleo", "Dov", "Eve"].map((name, seat) => ({
        seat,
        name,
        known: [],
        plotCards: [],
      })),
      situation: "",
      history: [],
      talk: ["Ada: I trust Cleo."],
    },
  });

  it("maps names to seats and checks the team's size", () => {
    const ask = {
      kind: "propose" as const,
      missions: [{ mission: 0, size: 2 }],
      names: ["Ada", "Basil", "Cleo", "Dov", "Eve"],
    };
    expect(sanitize(request(ask), { team: ["Cleo", "Ada"], notes: "" })?.answer).toEqual({
      kind: "action",
      action: { type: "propose", mission: 0, team: [0, 2] },
    });
    expect(sanitize(request(ask), { team: ["Cleo"] })).toBeNull();
    expect(sanitize(request(ask), { team: ["Cleo", "Zed"] })).toBeNull();
  });

  it("never repeats the bot's own line, and turns player numbers into names", () => {
    expect(
      sanitize(request({ kind: "floor", topic: "" }), { line: "I trust Cleo." })?.answer,
    ).toEqual({
      kind: "line",
      text: null,
    });
    expect(cleanLine("Player 2 is lying, seat 5 too", ["Ada", "Basil", "Cleo", "Dov", "Eve"])).toBe(
      "Basil is lying, Eve too",
    );
    expect(cleanLine("x".repeat(400), [])?.length).toBeLessThanOrEqual(300);
  });
});

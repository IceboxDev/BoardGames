import { describe, expect, it } from "vitest";
import { BotcConfigSchema } from "../manifest.ts";
import type { BotBrain } from "./ai/brain.ts";
import { DEFAULT_TUNING } from "./ai/types.ts";
import { applyOnline, tickVote } from "./apply.ts";
import { nextBotPlan, runBotPlan } from "./bots.ts";
import { createOnlineGame } from "./create.ts";
import type { BotcOnline } from "./state.ts";

function table(
  players: number,
  edition: "trouble-brewing" | "bad-moon-rising",
  seed: number,
  timers = true,
) {
  return createOnlineGame({
    names: Array.from({ length: players + 1 }, (_, i) => (i === 0 ? "Storyteller" : `P${i}`)),
    config: BotcConfigSchema.parse({ edition, timers }),
    seed,
  });
}

/** Run the bots on a fake clock until nobody has anything to do (or `limit` beats). */
function run(
  game: BotcOnline,
  bots: number[],
  limit = 5000,
  until: (g: BotcOnline) => boolean = () => false,
) {
  let now = 1_000_000;
  let beats = 0;
  const skip = new Set<number>();
  let skipAt = -1;
  while (beats < limit && !until(game)) {
    game = tickVote(game, now);
    if (skipAt !== game.log.length) skip.clear();
    const plan = nextBotPlan(game, bots, skip);
    const tick = game.day.vote?.status === "running" ? game.day.vote.nextTickAt : null;
    if (!plan && tick === null) break;
    if (tick !== null && tick !== undefined && (!plan || tick < plan.at)) {
      now = tick;
      continue;
    }
    if (!plan) break;
    now = Math.max(now, plan.at);
    const ran = runBotPlan(game, plan, now);
    if (ran.refused) {
      skip.add(plan.seat);
      skipAt = ran.game.log.length;
    }
    game = ran.game;
    beats += 1;
  }
  return { game, beats, now };
}

/** The last entry `ok` accepts (no `findLast` in this lib target). */
function lastOf<T>(list: readonly T[], ok: (x: T) => boolean): T | undefined {
  for (let i = list.length - 1; i >= 0; i--) {
    const x = list[i];
    if (x !== undefined && ok(x)) return x;
  }
  return undefined;
}

type Logged = { seat: number; at: number; kind: string; action: Record<string, unknown> };
function logOf(game: BotcOnline): Logged[] {
  return game.log.map((l) => {
    const action = l.action as Record<string, unknown>;
    return { seat: l.seat, at: l.at, kind: String(action.kind), action };
  });
}

describe("stand-in bots", () => {
  for (const edition of ["trouble-brewing", "bad-moon-rising"] as const) {
    for (const seed of [1, 2, 3, 4]) {
      it(`a bot Storyteller and a bot town finish a ${edition} game (seed ${seed})`, () => {
        const players = 5 + seed * 2;
        const start = table(players, edition, seed);
        const bots = start.names.map((_, i) => i);
        const { game } = run(start, bots);
        expect(game.stage).toBe("over");
        expect(game.companion?.phase.kind).toBe("ended");
        // It ends by play, not by stalling: days pass, and not endlessly (Bad Moon
        // Rising's protections make long games, but never twice the town).
        const days = game.timeline.filter((t) => / dawns\.$/.test(t.text)).length;
        expect(days).toBeGreaterThan(0);
        expect(days).toBeLessThanOrEqual(players * 2);
      });
    }
  }

  // These deals once left a sober Sailor as the last good player: the bot
  // Storyteller always made his drinking partner drunk, so he could never
  // die and the game ran for hundreds of days.
  for (const [players, seed] of [
    [13, 316],
    [15, 621],
    [7, 1017],
  ] as const) {
    it(`a last good Sailor can't keep a Bad Moon Rising game going forever (${players} players, seed ${seed})`, () => {
      const start = table(players, "bad-moon-rising", seed);
      const { game } = run(
        start,
        start.names.map((_, i) => i),
      );
      expect(game.stage).toBe("over");
      const days = game.timeline.filter((t) => / dawns\.$/.test(t.text)).length;
      expect(days).toBeLessThanOrEqual(players * 2);
    });
  }

  it("a person ready to end the day doesn't silence the bots' nominations", () => {
    const everyone = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const bots = everyone.filter((s) => s !== 3);
    const nominating = (g: BotcOnline) =>
      g.day.timer?.kind === "nominations" && g.day.nominees.length === 0;
    let game = run(table(8, "trouble-brewing", 5), everyone, 5000, nominating).game;
    let nominations = 0;
    // Seat 3 is a person who says "ready" whenever they can, for three days.
    for (let beat = 0; beat < 3000 && game.stage !== "over"; beat++) {
      if ((game.companion?.phase.kind === "day" ? game.companion.phase.day : 0) > 3) break;
      const now = (game.log.at(-1)?.at ?? 0) + 1;
      if (game.day.timer && !(game.day.ready ?? []).includes(3)) {
        const ready = applyOnline(game, 3, { kind: "ready", ready: true }, now);
        if (ready.ok) game = ready.game;
      }
      const plan = nextBotPlan(game, bots);
      const tick = game.day.vote?.status === "running" ? game.day.vote.nextTickAt : null;
      if (tick != null && (!plan || tick < plan.at)) {
        game = tickVote(game, tick);
        continue;
      }
      if (!plan) break;
      if (plan.actions.some((a) => a.kind === "nominate")) nominations += 1;
      game = runBotPlan(game, plan, plan.at).game;
    }
    expect(nominations).toBeGreaterThan(0);
  });

  it("the bot Storyteller waits for a person's answer, and a bot town waits for its Storyteller", () => {
    const start = table(7, "trouble-brewing", 9);
    // Everyone but the Storyteller is a bot: nothing moves until the deal.
    const idle = run(start, [1, 2, 3, 4, 5, 6, 7]);
    expect(idle.beats).toBe(0);
    expect(idle.game.stage).toBe("setup");

    // A person in seat 3: the bots deal and reveal, then wait for them to look.
    const waiting = run(start, [0, 1, 2, 4, 5, 6, 7]);
    expect(waiting.game.stage).toBe("reveal");
    expect(waiting.game.shown[3]?.acknowledged).toBe(false);
    expect(waiting.game.shown[1]?.acknowledged).toBe(true);
  });

  it("is deterministic: the same seed plays the same game", () => {
    const a = run(table(8, "trouble-brewing", 5), [0, 1, 2, 3, 4, 5, 6, 7, 8]).game;
    const b = run(table(8, "trouble-brewing", 5), [0, 1, 2, 3, 4, 5, 6, 7, 8]).game;
    expect(b.timeline.map((t) => t.text)).toEqual(a.timeline.map((t) => t.text));
  });

  describe("pacing: the day is held on timers the town can see", () => {
    const { game } = run(table(8, "trouble-brewing", 5), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const log = logOf(game);

    it("talk comes before nominations: the discussion timer runs out first", () => {
      const opens = log.filter((l) => l.kind === "nominations" && l.action.open === true);
      expect(opens.length).toBeGreaterThan(0);
      for (const open of opens) {
        const discussion = lastOf(
          log,
          (l) => l.kind === "timer" && l.action.timer === "discussion" && l.at <= open.at,
        );
        expect(discussion).toBeDefined();
        expect(open.at - (discussion?.at ?? 0)).toBeGreaterThanOrEqual(60_000);
      }
    });

    it("a nomination is heard out before the clock starts, and hands rise only as it runs", () => {
      const starts = log.filter((l) => l.kind === "start-vote");
      expect(starts.length).toBeGreaterThan(0);
      for (const start of starts) {
        const nomination = lastOf(log, (l) => l.kind === "nominate" && l.at <= start.at);
        expect(start.at - (nomination?.at ?? 0)).toBeGreaterThanOrEqual(10_000);
        const raised = log.filter(
          (l) => l.kind === "hand" && l.at > (nomination?.at ?? 0) && l.at < start.at,
        );
        expect(raised).toEqual([]);
      }
    });

    it("every night falls on a quiet moment before anyone is woken", () => {
      for (const fall of game.timeline.filter((t) => / falls\./.test(t.text))) {
        const wake = log.find((l) => l.kind === "wake" && l.at >= fall.at);
        if (wake) expect(wake.at - fall.at).toBeGreaterThanOrEqual(3500);
      }
    });
  });

  it("a person who says they're ready moves the day on without waiting out the timer", () => {
    const everyone = [0, 1, 2, 3, 4, 5, 6, 7];
    const discussing = (g: BotcOnline) => g.day.timer?.kind === "discussion";
    const { game } = run(table(7, "trouble-brewing", 4), everyone, 5000, discussing);
    expect(discussing(game)).toBe(true);
    const timer = game.day.timer;
    if (!timer) throw new Error("no timer");

    // Seat 3 is a person from here on: the Storyteller waits out the timer…
    const bots = everyone.filter((s) => s !== 3);
    // (The bot players are skipped, to read the Storyteller's plan alone.)
    const players = new Set(bots.filter((s) => s !== 0));
    const waiting = nextBotPlan(game, bots, players);
    expect(waiting?.actions[0]).toMatchObject({ kind: "nominations", open: true });
    expect(waiting?.at).toBe(timer.endsAt);

    // …until they say they're ready.
    const ready = applyOnline(game, 3, { kind: "ready", ready: true }, timer.startedAt + 5000);
    if (!ready.ok) throw new Error(ready.reason);
    const early = nextBotPlan(ready.game, bots, players);
    expect(early?.actions[0]).toMatchObject({ kind: "nominations", open: true });
    expect(early?.at).toBeLessThan(timer.endsAt);
  });

  it("ready early, the Storyteller still waits for a bot deciding whom to nominate", () => {
    const everyone = [0, 1, 2, 3, 4, 5, 6, 7];
    const nominating = (g: BotcOnline) =>
      g.day.timer?.kind === "nominations" && g.day.nominationsOpen && g.day.nominees.length === 0;
    const { game } = run(table(7, "trouble-brewing", 4), everyone, 5000, nominating);
    expect(nominating(game)).toBe(true);
    const timer = game.day.timer;
    if (!timer) throw new Error("no timer");
    const bots = everyone.filter((s) => s !== 3);
    const players = new Set(bots.filter((s) => s !== 0));
    const thinker = bots.find((s) => s !== 0 && game.publicLife[s] !== false) ?? 1;
    const ready = applyOnline(game, 3, { kind: "ready", ready: true }, timer.startedAt + 2000);
    if (!ready.ok) throw new Error(ready.reason);
    const brain = (answered: boolean): BotBrain => ({
      tuning: DEFAULT_TUNING,
      tierOf: (s) => (s === thinker ? "botc-regular" : null),
      peek: (key) =>
        answered && key.startsWith("nominate:")
          ? {
              seat: thinker,
              answer: { kind: "nominate", nominee: null },
              at: timer.startedAt + 3000,
              standIn: false,
            }
          : undefined,
      ask: () => undefined,
      claims: () => ({}),
      floorCalled: () => null,
    });
    // Its answer is still on the way: the close waits (never past the decision's deadline)…
    const waiting = nextBotPlan(ready.game, bots, players, brain(false));
    expect(waiting?.actions[0]).toMatchObject({ kind: "nominations", open: false });
    expect(waiting?.at).toBe(timer.startedAt + 25_000);
    // …and once it has answered (here: nobody), the last call comes at once.
    const answered = nextBotPlan(ready.game, bots, players, brain(true));
    expect(answered?.actions[0]).toMatchObject({ kind: "nominations", open: false });
    expect(answered?.at).toBeLessThan(timer.startedAt + 10_000);
  });

  describe("Singleplayer (timers off): nothing moves on because time ran out", () => {
    const everyone = [0, 1, 2, 3, 4, 5, 6, 7];
    const bots = everyone.filter((s) => s !== 3);
    // The bot players are skipped, to read the Storyteller's plan alone.
    const players = new Set(bots.filter((s) => s !== 0));

    it("the day waits for the person, and its timers carry no countdown", () => {
      const discussing = (g: BotcOnline) => g.day.timer?.kind === "discussion";
      const { game } = run(table(7, "trouble-brewing", 4, false), everyone, 5000, discussing);
      const timer = game.day.timer;
      if (!timer) throw new Error("no timer");
      // A town of bots alone still keeps time…
      expect(timer.untimed).toBeUndefined();
      // …but with a person in seat 3 the Storyteller waits, long past the timer.
      expect(nextBotPlan(game, bots, players)).toBeNull();
      const ready = applyOnline(game, 3, { kind: "ready", ready: true }, timer.endsAt + 3_600_000);
      if (!ready.ok) throw new Error(ready.reason);
      const next = nextBotPlan(ready.game, bots, players);
      expect(next?.actions).toEqual([
        { kind: "nominations", open: true },
        expect.objectContaining({ kind: "timer", timer: "nominations", untimed: true }),
      ]);
    });

    it("the vote's clock hand stops at the person until they say their vote", () => {
      const defence = (g: BotcOnline) =>
        g.day.vote?.status === "open" &&
        g.day.timer?.kind === "defence" &&
        g.day.vote.order.includes(3) &&
        g.day.vote.nominee !== 3;
      const found = run(table(7, "trouble-brewing", 4, false), everyone, 5000, defence).game;
      expect(defence(found)).toBe(true);
      expect(nextBotPlan(found, bots, players)).toBeNull();
      const t0 = (found.log.at(-1)?.at ?? 0) + 1;
      const ready = applyOnline(found, 3, { kind: "ready", ready: true }, t0);
      if (!ready.ok) throw new Error(ready.reason);
      const start = nextBotPlan(ready.game, bots, players);
      expect(start?.actions).toEqual([{ kind: "start-vote", waitFor: [3] }]);
      if (!start) throw new Error("no plan");
      let game = runBotPlan(ready.game, start, start.at).game;
      const at = game.day.vote?.order.indexOf(3) ?? -1;
      // An hour later the hand still rests on seat 3.
      game = tickVote(game, start.at + 3_600_000);
      expect(game.day.vote).toMatchObject({ locked: at, nextTickAt: null, status: "running" });
      const said = applyOnline(
        game,
        3,
        { kind: "hand", up: false, final: true },
        start.at + 3_600_000,
      );
      if (!said.ok) throw new Error(said.reason);
      expect(said.game.day.vote?.nextTickAt).not.toBeNull();
      game = tickVote(said.game, start.at + 3_600_000 + 1000);
      expect(game.day.vote?.locked).toBeGreaterThan(at);
    });
  });
});

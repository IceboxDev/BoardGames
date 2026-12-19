import { describe, expect, it } from "vitest";
import { createRng } from "../../../lib/rng";
import { decideAction } from "../ai-strategies";
import { actorsOf, applyAction, createInitialState, getLegalActions } from "../game-engine";
import { buildPlayerView } from "../player-view";
import { EMPTY_MEMORY, floorDecision } from "./brain";
import { buildBrief } from "./brief";
import { speakerScore } from "./floor";
import { temperamentsOf } from "./temperament";
import { DEFAULT_TUNING, parseTuning } from "./types";

/** A model-free 7-player game played to the end, every state on the way. */
function states(seed: number) {
  const rng = createRng(seed);
  let gs = createInitialState({
    playerCount: 7,
    strategies: Array(7).fill("analyst"),
    variants: {},
    seed,
    names: ["Ada", "Basil", "Cleo", "Dov", "Eve", "Finn", "Gus"],
  });
  const out = [gs];
  for (let i = 0; i < 600 && gs.phase !== "game-over"; i++) {
    const seat = actorsOf(gs)[0] ?? 0;
    const legal = getLegalActions(gs, seat);
    const before = gs.record.rounds.filter((r) => r.result).length;
    gs = applyAction(gs, seat, decideAction("analyst", buildPlayerView(gs, seat), legal, rng));
    if (gs.record.rounds.filter((r) => r.result).length > before) out.push(gs);
  }
  return out;
}

describe("what the Solver tells a bot", () => {
  it("is proven facts by default: no odds, no ranked teams, and never false", () => {
    let facts = 0;
    for (const seed of [1, 2, 3, 4]) {
      for (const gs of states(seed)) {
        const names = gs.record.names ?? [];
        const spies = gs.record.roles.flatMap((r, s) => (r === "spy" ? [names[s]] : []));
        for (let seat = 0; seat < 7; seat++) {
          const brief = buildBrief(buildPlayerView(gs, seat));
          expect(brief.solver).toBeUndefined();
          expect(brief.table.every((s) => s.pSpy === undefined)).toBe(true);
          expect(JSON.stringify(brief.proven ?? {})).not.toContain("%");
          for (const text of brief.proven?.facts ?? []) {
            facts++;
            const single = text.match(/^(\w+) is (a spy|Resistance)\.$/);
            if (single) expect(spies.includes(single[1] ?? "")).toBe(single[2] === "a spy");
            const least = text.match(/^At least (\d) of (.+?) (?:is a spy|are spies)/);
            if (least) {
              const aboard = spies.filter((n) => least[2]?.includes(n ?? "?")).length;
              expect(aboard).toBeGreaterThanOrEqual(Number(least[1]));
            }
          }
        }
      }
    }
    expect(facts).toBeGreaterThan(0);
  });

  it("tells an informed spy what the TABLE can prove, not who its partners are", () => {
    for (const gs of states(2)) {
      const spy = gs.record.roles.indexOf("spy");
      const brief = buildBrief(buildPlayerView(gs, spy));
      expect(brief.proven?.by ?? "table").toBe("table");
    }
  });

  it("keeps the odds as a bench arm", () => {
    const gs = states(1)[0];
    if (!gs) throw new Error("no state");
    const brief = buildBrief(buildPlayerView(gs, 0), "en", parseTuning("solver:odds"));
    expect(brief.solver?.bestTeams.length).toBeGreaterThan(0);
    expect(brief.proven).toBeUndefined();
    expect(() => parseTuning("solver:on")).toThrow();
  });
});

describe("temperaments", () => {
  it("replay from the seed and always mix a table", () => {
    for (let seed = 1; seed <= 50; seed++) {
      for (const n of [5, 7, 10]) {
        const all = temperamentsOf(n, seed);
        expect(all).toEqual(temperamentsOf(n, seed));
        for (const axis of ["trust", "voice", "weighs", "loyalty"] as const) {
          expect(new Set(all.map((t) => t[axis])).size).toBe(3);
        }
      }
    }
  });

  it("say nothing about the role: spies get each temper as often as anyone", () => {
    let spies = 0;
    let suspicious = 0;
    let loud = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      const { record } = createInitialState({
        playerCount: 7,
        strategies: Array(7).fill("analyst"),
        variants: {},
        seed,
      });
      const all = temperamentsOf(7, seed);
      record.roles.forEach((r, s) => {
        if (r !== "spy") return;
        spies++;
        if (all[s]?.trust === "suspicious") suspicious++;
        if (all[s]?.voice === "loud") loud++;
      });
    }
    // 1/3 ± 0.02 (over 3.5 standard errors at 9,000 spies; the seeds are fixed).
    expect(Math.abs(suspicious / spies - 1 / 3)).toBeLessThan(0.02);
    expect(Math.abs(loud / spies - 1 / 3)).toBeLessThan(0.02);
  });

  it("reach only their own bot's request, and can be switched off", () => {
    const gs = createInitialState({
      playerCount: 5,
      strategies: Array(5).fill("res-operative"),
      variants: {},
      seed: 9,
    });
    const opts = { aiOn: true, language: "en", seed: 9 } as const;
    const all = [0, 1, 2, 3, 4].map(
      (s) => floorDecision(gs, EMPTY_MEMORY, s, opts).request.brief.temperament,
    );
    expect(all.every((t) => t?.length === 4)).toBe(true);
    expect(new Set(all.map((t) => JSON.stringify(t))).size).toBeGreaterThan(1);
    const off = { ...opts, tuning: { ...DEFAULT_TUNING, temper: "off" as const } };
    expect(floorDecision(gs, EMPTY_MEMORY, 0, off).request.brief.temperament).toBeUndefined();
  });

  it("an outspoken bot takes the floor sooner than a quiet one", () => {
    const facts = {
      seat: 0,
      linesThisRound: 0,
      namedByPerson: false,
      namedByBot: false,
      leader: false,
      onTeam: false,
      inTheSpotlight: false,
      spokeLast: false,
    };
    const loud = speakerScore({ ...facts, voice: "loud" }, 0) ?? 0;
    const quiet = speakerScore({ ...facts, voice: "quiet" }, 0) ?? 0;
    expect(loud).toBeGreaterThan(quiet);
  });
});

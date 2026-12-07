import { describe, expect, it } from "vitest";
import {
  configHash,
  parseArm,
  parseArms,
  sprt,
  straightWinsFor,
} from "../scripts/codenames-duet-arms.ts";
import {
  checkModel,
  type DuetPickModel,
  PICK_FEATURES,
  type PickContext,
  pickFeatures,
  winChance,
  worthTouching,
} from "./codenames-duet-pick.ts";

const ctx = (over: Partial<PickContext> = {}): PickContext => ({
  confidence: 0.6,
  rank: 1,
  clueCount: 2,
  foundThisTurn: 1,
  agentChance: 0.4,
  assassinChance: 0.05,
  mine: "bystander",
  ...over,
});

/** A model that reads only the bias: P(agent) and P(assassin) are fixed. */
const flat = (agent: number, assassin: number, win: Record<string, number>): DuetPickModel => {
  const zero = PICK_FEATURES.map(() => 0);
  const lg = (p: number) => Math.log(p / (1 - p));
  return {
    features: [...PICK_FEATURES],
    agent: [lg(agent), ...zero.slice(1)],
    assassin: [lg(assassin), ...zero.slice(1)],
    win,
  };
};

describe("duet arms", () => {
  it("parses each part into its own field", () => {
    expect(parseArm("bold-read-floor0.55#2")).toEqual({
      sharedTimer: true,
      clue: { behind: 1.4, read: true },
      guess: { votes: 1, duetFloor: 0.55, suddenDeath: "owed", finalTurn: "push" },
    });
    expect(parseArm("old").sharedTimer).toBe(false);
    expect(parseArm("behind1.6-commit").clue.behind).toBe(1.6);
    expect(parseArm("pace-commit").guess.duetCommit).toBe(4);
  });

  it("refuses an unknown part instead of running it as the baseline", () => {
    expect(() => parseArm("bold-raed")).toThrow(/unknown part "raed"/);
    expect(() => parseArm("fit")).toThrow(/--fit/);
  });

  it("hashes a config, not its name, and refuses two names for one config", () => {
    const tier = "codenames-hard";
    expect(configHash(parseArm("bold"), tier, 9)).toBe(configHash(parseArm("bold#2"), tier, 9));
    expect(configHash(parseArm("bold"), tier, 9)).not.toBe(configHash(parseArm("bold"), tier, 7));
    expect(() => parseArms(["bold", "bold#2"], tier, 9)).not.toThrow();
    expect(() => parseArms(["pace", "pace-commit0"], tier, 9)).not.toThrow();
    expect(() => parseArms(["bold", "behind1.4"], tier, 9)).toThrow(/one config/);
  });

  it("keeps arms apart: one arm's tuning is not another's", () => {
    const [a, b] = parseArms(["bold", "pace"], "codenames-hard", 9);
    expect(a?.config.clue.behind).toBe(1.4);
    expect(b?.config.clue.behind).toBeUndefined();
  });

  it("decides the SPRT only with enough discordant games", () => {
    expect(sprt(3, 1).decision).toBe("continue");
    expect(sprt(12, 1).decision).toBe("better");
    expect(sprt(4, 8).decision).toBe("continue");
    expect(sprt(3, 9).decision).toBe("not better");
  });

  it("states the straight-win bar", () => {
    expect(straightWinsFor(0.05)).toBe(59);
    expect(straightWinsFor(0.01)).toBe(299);
  });
});

describe("duet pick rule", () => {
  it("builds features in the declared order", () => {
    const x = pickFeatures(ctx({ foundThisTurn: 2, mine: "assassin" }));
    expect(x).toHaveLength(PICK_FEATURES.length);
    expect(x[0]).toBe(1);
    expect(x[PICK_FEATURES.indexOf("past the number")]).toBe(1);
    expect(x[PICK_FEATURES.indexOf("mine assassin")]).toBe(1);
    expect(x[PICK_FEATURES.indexOf("mine agent")]).toBe(0);
  });

  it("touches when the agent's win gain beats the assassin's loss", () => {
    const win = { "5:3": 0.6, "4:3": 0.8 };
    // gain 0.8 × 0.2 = 0.16 ≥ loss 0.02 × 0.6 = 0.012
    expect(worthTouching(flat(0.8, 0.02, win), ctx(), 5, 3).go).toBe(true);
    // gain 0.3 × 0.2 = 0.06 < loss 0.15 × 0.6 = 0.09
    expect(worthTouching(flat(0.3, 0.15, win), ctx(), 5, 3).go).toBe(false);
  });

  it("reads W from the nearest cell with the same tokens, 1 when nothing is hidden", () => {
    const m = flat(0.5, 0.05, { "6:2": 0.4, "4:2": 0.8 });
    expect(winChance(m, 5, 2)).toBeCloseTo(0.6);
    expect(winChance(m, 0, 0)).toBe(1);
    expect(winChance(m, 9, 2)).toBe(0.4);
  });

  it("refuses a model fitted on other features", () => {
    const m = flat(0.5, 0.05, {});
    expect(() => checkModel({ ...m, features: ["bias"] })).toThrow(/refit/);
    expect(checkModel(m)).toBe(m);
  });
});

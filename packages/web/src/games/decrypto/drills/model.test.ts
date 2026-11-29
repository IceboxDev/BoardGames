import { describe, expect, it } from "vitest";
import { DRILLS } from "./drills.generated";
import {
  aiAverage,
  aiLines,
  aiLineText,
  type Drill,
  drillOrder,
  EMPTY_GUESS,
  eraseDigit,
  isCompleteGuess,
  nextSession,
  pickDigit,
  recordDrill,
  recordSession,
  SESSION_SIZE,
  scoreDrill,
  startSession,
  summarize,
  typeDigit,
} from "./model";

const drill: Drill = {
  id: "t1",
  round: 3,
  sender: "decrypto-expert",
  keywords: ["jester", "mosaic", "cage", "windmill"],
  tape: [[{ round: 2, clue: "belled cap" }], [{ round: 1, clue: "tesserae" }], [], []],
  clues: ["a", "b", "c"],
  code: [1, 4, 2],
  ai: {
    "decrypto-hard": { tries: 1, hits: 0, digits: 1 },
    "decrypto-expert": { tries: 3, hits: 3, digits: 9 },
  },
};

describe("guess input", () => {
  it("a tapped digit moves off the clue that held it", () => {
    const g = pickDigit(pickDigit(EMPTY_GUESS, 0, 2), 1, 2);
    expect(g).toEqual([null, 2, null]);
  });
  it("tapping the same digit again clears it", () => {
    expect(pickDigit(pickDigit(EMPTY_GUESS, 0, 3), 0, 3)).toEqual(EMPTY_GUESS);
  });
  it("typed digits fill in order, skip used ones, Backspace undoes", () => {
    let g = typeDigit(EMPTY_GUESS, 4);
    g = typeDigit(g, 4);
    g = typeDigit(g, 1);
    expect(g).toEqual([4, 1, null]);
    g = typeDigit(g, 2);
    expect(isCompleteGuess(g)).toBe(true);
    expect(typeDigit(g, 3)).toEqual([4, 1, 2]);
    expect(eraseDigit(g)).toEqual([4, 1, null]);
    expect(eraseDigit(EMPTY_GUESS)).toEqual(EMPTY_GUESS);
  });
  it("only three distinct digits are complete", () => {
    expect(isCompleteGuess([1, 2, null])).toBe(false);
    expect(isCompleteGuess([1, 1, 2])).toBe(false);
  });
});

describe("scoring", () => {
  it("scores per clue and exact", () => {
    expect(scoreDrill(drill, [1, 4, 2])).toMatchObject({ exact: true, digits: 3 });
    const r = scoreDrill(drill, [1, 2, 4]);
    expect(r.perClue).toEqual([true, false, false]);
    expect(r).toMatchObject({ exact: false, digits: 1 });
  });
  it("pools every AI try", () => {
    expect(aiAverage(drill)).toEqual({ exact: 3 / 4, digits: 10 / 4 });
    expect(aiAverage({ ...drill, ai: {} })).toBeNull();
    const r = scoreDrill(drill, [1, 4, 2]);
    expect(r.aiExact).toBe(0.75);
  });
  it("names the strongest tier first", () => {
    const lines = aiLines(drill);
    expect(lines.map((l) => l.label)).toEqual(["Mastermind", "Analyst"]);
    expect(aiLineText(lines[0] as (typeof lines)[number])).toBe(
      "Mastermind cracked it every time (3 of 3)",
    );
    expect(aiLineText({ id: "x", label: "Analyst", tries: 4, hits: 3 })).toBe(
      "Analyst got this 3 of 4",
    );
    expect(aiLineText(lines[1] as (typeof lines)[number])).toBe("Analyst missed it");
  });
  it("sums a session against the AIs' average", () => {
    const s = summarize([scoreDrill(drill, [1, 4, 2]), scoreDrill(drill, [2, 1, 3])]);
    expect(s).toEqual({ drills: 2, exact: 1, digits: 3, aiExact: 1.5, aiDigits: 5 });
  });
});

describe("sessions and progress", () => {
  const order = drillOrder(DRILLS);
  it("the order is a stable permutation", () => {
    expect(drillOrder(DRILLS).map((d) => d.id)).toEqual(order.map((d) => d.id));
    expect(new Set(order.map((d) => d.id)).size).toBe(DRILLS.length);
  });
  it("sessions walk the order, then wrap", () => {
    const first = nextSession(order, new Set());
    expect(first.drills).toHaveLength(SESSION_SIZE);
    expect(first.wrapped).toBe(false);
    const seen = new Set(order.slice(0, order.length - 3).map((d) => d.id));
    const tail = nextSession(order, seen);
    expect(tail.wrapped).toBe(true);
    expect(tail.drills.slice(0, 3).map((d) => d.id)).toEqual(order.slice(-3).map((d) => d.id));
    expect(tail.drills.slice(3).map((d) => d.id)).toEqual(
      order.slice(0, SESSION_SIZE - 3).map((d) => d.id),
    );
  });
  it("records drills and sessions", () => {
    const p0 = { seen: [], best: 0, sessions: 0, played: 0, exact: 0 };
    let p = startSession(order, p0).progress;
    p = recordDrill(p, scoreDrill(drill, [1, 4, 2]));
    p = recordDrill(p, scoreDrill(drill, [1, 4, 2]));
    expect(p).toMatchObject({ seen: ["t1"], played: 2, exact: 2 });
    p = recordSession(p, summarize([scoreDrill(drill, [1, 4, 2])]));
    expect(p).toMatchObject({ sessions: 1, best: 1 });
    const wrappedStart = startSession(order, { ...p, seen: order.slice(0, -1).map((d) => d.id) });
    expect(wrappedStart.progress.seen).toEqual([]);
  });
});

describe("bundled drills", () => {
  it("has about 120 drills with unique ids and clue triples", () => {
    expect(DRILLS.length).toBeGreaterThanOrEqual(100);
    expect(new Set(DRILLS.map((d) => d.id)).size).toBe(DRILLS.length);
    expect(new Set(DRILLS.map((d) => d.clues.join("|").toLowerCase())).size).toBe(DRILLS.length);
  });
  it("spreads over rounds 2 and up", () => {
    const rounds = new Set(DRILLS.map((d) => d.round));
    expect(Math.min(...rounds)).toBe(2);
    expect(rounds.size).toBeGreaterThanOrEqual(4);
  });
  it.each(DRILLS.map((d) => [d.id, d] as const))("drill %s is well formed", (_, d) => {
    expect(d.clues).toHaveLength(3);
    for (const c of d.clues) expect(c.trim()).not.toBe("");
    expect(d.code).toHaveLength(3);
    expect(new Set(d.code).size).toBe(3);
    for (const digit of d.code) expect([1, 2, 3, 4]).toContain(digit);
    // The tape: one column per keyword, every earlier round's three clues on it.
    expect(d.tape).toHaveLength(4);
    const lines = d.tape.flat();
    expect(lines).toHaveLength(3 * (d.round - 1));
    for (let r = 1; r < d.round; r++) {
      const inRound = d.tape.filter((col) => col.some((l) => l.round === r));
      expect(inRound).toHaveLength(3);
    }
    for (const col of d.tape) {
      for (const l of col) expect(l.round).toBeLessThan(d.round);
    }
    expect(d.keywords).toHaveLength(4);
    expect(aiAverage(d)).not.toBeNull();
  });
});

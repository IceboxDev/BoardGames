import { describe, expect, it } from "vitest";
import { type ResistanceRecord, VariantsSchema } from "../record";
import type { ResistanceAction, ResistancePlayerView } from "../types";
import { adviseDecision, commanderOdds } from "./decisions";

// Spies 3 and 4. Seat 1 turns down every dirty team and backs the clean ones.
const record: ResistanceRecord = {
  playerCount: 5,
  variants: VariantsSchema.parse({}),
  firstLeader: 0,
  rounds: [
    {
      proposals: [
        { leader: 0, mission: 0, team: [0, 3], votes: [true, false, true, true, false] },
        { leader: 2, mission: 0, team: [0, 1], votes: [true, true, false, true, true] },
      ],
      result: { mission: 0, team: [0, 1], fails: 0, success: true },
    },
  ],
};
const name = (s: number) => `P${s}`;

function advise(over: Partial<ResistancePlayerView>, legal: ResistanceAction[], pSpy: number[]) {
  const view = { record, knownSpies: [], role: "resistance", ...over } as ResistancePlayerView;
  return adviseDecision(view, legal, pSpy, name);
}

describe("module advice", () => {
  it("reads the Commander from votes that knew the spies", () => {
    const p = commanderOdds(record, [3, 4]);
    expect(p[1]).toBe(Math.max(...p));
    expect(p[3]).toBe(0);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  it("names that seat for the Assassin, never a spy", () => {
    const legal = [0, 1, 2, 4].map((target): ResistanceAction => ({ type: "assassinate", target }));
    const a = advise(
      { step: { kind: "assassinate" }, role: "spy", knownSpies: [3, 4] },
      legal,
      [0, 0, 0, 1, 1],
    );
    expect(a?.action).toEqual({ type: "assassinate", target: 1 });
  });

  it("switches a card only on a strong read", () => {
    const legal: ResistanceAction[] = [
      { type: "switch", target: null },
      { type: "switch", target: 2 },
    ];
    const step = { kind: "sergeant" } as const;
    expect(advise({ step }, legal, [0, 0, 0.5, 0, 0])?.action).toEqual(legal[0]);
    expect(advise({ step }, legal, [0, 0, 0.9, 0, 0])?.action).toEqual(legal[1]);
  });

  it("aims a look at the least certain seat", () => {
    const legal = [1, 2, 3].map((target): ResistanceAction => ({ type: "inquire", target }));
    const a = advise({ step: { kind: "inquire" } }, legal, [0, 0.1, 0.45, 1, 0.45]);
    expect(a?.action).toEqual({ type: "inquire", target: 2 });
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createInitialState } from "../../game-engine";
import type { WonderId } from "../../types";
import { WONDER_IDS } from "../../types";
import { chooseAiAction } from "../agent";
import { parseSideAnswer, serializeSideSetup } from "../cpp-bridge";
import { heuristicAction } from "./choose";
import { architectSide } from "./sides";
import { SIDE_TABLE } from "./sides.gen";

const CPP_TABLE = resolve(__dirname, "../../../../../../../cpp/seven-wonders/src/sides.gen.cpp");

describe("Architect's side choice", () => {
  it("picks by the table, before any card is seen, and only while choosing", () => {
    for (const n of [3, 5, 7]) {
      const gs = createInitialState({ playerCount: n, seed: 40 + n, sideMode: "choose" });
      for (let seat = 0; seat < n; seat++) {
        const action = heuristicAction(gs, seat);
        expect(action).toEqual({ type: "choose-side", side: architectSide(gs, seat) });
      }
    }
  });

  it("keeps the dealt side where the table has no entry", () => {
    const gs = createInitialState({ playerCount: 4, seed: 9, sideMode: "choose" });
    for (let seat = 0; seat < 4; seat++) {
      const key = `4:0:${WONDER_IDS.indexOf(gs.players[seat].wonderId as WonderId)}`;
      if (!SIDE_TABLE[key]) expect(architectSide(gs, seat)).toBe(gs.players[seat].side);
    }
  });

  it("Random keeps its dealt side", async () => {
    const gs = createInitialState({ playerCount: 3, seed: 2, sideMode: "choose" });
    const action = await chooseAiAction(gs, 1, "random", null);
    expect(action).toEqual({ type: "choose-side", side: gs.players[1].side });
  });

  it("matches the C++ table entry for entry", () => {
    const cpp = readFileSync(CPP_TABLE, "utf8");
    const entries = [...cpp.matchAll(/\[(\d)\]\[(\d)\]\[(\d)\] = \{([-\d.e]+)f, ([-\d.e]+)f\}/g)];
    const fromCpp = Object.fromEntries(
      entries.map((m) => [`${m[1]}:${m[2]}:${m[3]}`, [Number(m[4]), Number(m[5])]]),
    );
    expect(fromCpp).toEqual(SIDE_TABLE);
  });
});

describe("sw7 side wire format", () => {
  it("sends the public setup only and reads the answer", () => {
    const gs = createInitialState({ playerCount: 3, seed: 5, sideMode: "choose", edifice: true });
    const ints = serializeSideSetup(gs, 2).split(" ").map(Number);
    expect(ints.slice(0, 3)).toEqual([3, 1, 2]);
    expect(ints.slice(3, 6)).toEqual(
      gs.players.map((p) => WONDER_IDS.indexOf(p.wonderId as WonderId)),
    );
    expect(ints.slice(6, 9)).toEqual(gs.players.map((p) => (p.side === "A" ? 0 : 1)));
    expect(ints).toHaveLength(12);
    expect(parseSideAnswer('B\n{"side":"B"}')).toBe("B");
    expect(parseSideAnswer("6 0 0 0 0")).toBeNull();
  });
});

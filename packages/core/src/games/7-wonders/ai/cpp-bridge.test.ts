import { describe, expect, it } from "vitest";
import { createRng } from "../../../lib/rng";
import { LEADERS } from "../expansions/leaders";
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../game-engine";
import { getLegalActions } from "../rules";
import type { GameState, SevenWondersConfig } from "../types";
import {
  canonOfAction,
  canonXOfAction,
  initialLeaderDeal,
  matchCanon,
  matchCanonX,
  serializeHistory,
  serializePosition,
} from "./cpp-bridge";

/** Every decision of a game played by seeded random legal moves. */
function walk(config: SevenWondersConfig, visit: (gs: GameState, seat: number) => void): GameState {
  const rand = createRng(config.seed ^ 0x5eed);
  let gs = createInitialState(config);
  const pick = (seat: number) => {
    visit(gs, seat);
    const legal = getLegalActions(gs, seat);
    return legal[Math.floor(rand() * legal.length)];
  };
  for (let guard = 0; gs.phase !== "game-over" && guard < 3000; guard++) {
    if (gs.phase === "selecting") {
      for (let i = 0; i < gs.playerCount; i++)
        if (gs.selections[i] === null) gs = applySelection(gs, i, pick(i));
      if (gs.phase === "revealing") gs = applyReveal(gs);
    } else if (gs.phase === "revealing") {
      gs = applyReveal(gs);
    } else {
      const seat = gs.pendingQueue[0].playerIndex;
      gs = applyPendingAction(gs, seat, pick(seat));
    }
  }
  return gs;
}

describe("cpp-bridge", () => {
  it("every legal action canonicalizes and matches back", () => {
    const gs = createInitialState({ playerCount: 5, seed: 7, sideMode: "random", edifice: true });
    for (let seat = 0; seat < 5; seat++) {
      for (const a of getLegalActions(gs, seat)) {
        const back = matchCanon(gs, seat, canonOfAction(a));
        expect(back).not.toBeNull();
        // matched action is canonically equivalent (duplicate cards collapse).
        if (back) expect(canonOfAction(back)).toEqual(canonOfAction(a));
      }
    }
  });

  it("serializes a position as a whitespace-separated integer stream", () => {
    const gs = createInitialState({ playerCount: 5, seed: 9, sideMode: "random" });
    const s = serializePosition(gs, 0);
    const ints = s.split(/\s+/);
    expect(ints.length).toBeGreaterThan(50);
    for (const t of ints) expect(Number.isInteger(Number(t))).toBe(true);
    // leading fields: seat=0, players=5, age=1, turn=1, phase=0 (selecting)
    expect(ints.slice(0, 5)).toEqual(["0", "5", "1", "1", "0"]);
    // no history yet: zero reveals, zero pending plays
    expect(ints.slice(-2)).toEqual(["0", "0"]);
  });

  it("expansion games: every legal action's 10-number tuple matches back", () => {
    let checked = 0;
    for (const [n, seed] of [
      [3, 31],
      [5, 32],
      [7, 33],
    ]) {
      walk(
        {
          playerCount: n,
          seed,
          sideMode: "random",
          edifice: true,
          leaders: true,
          cities: true,
          armada: true,
        },
        (gs, seat) => {
          if (checked > 4000) return;
          for (const a of getLegalActions(gs, seat)) {
            const back = matchCanonX(gs, seat, canonXOfAction(a));
            expect(back).not.toBeNull();
            if (back) expect(canonXOfAction(back)).toEqual(canonXOfAction(a));
            checked++;
          }
        },
      );
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("expansion games: the history carries Leaders and the position the draft's deal", () => {
    for (const sideMode of ["random", "A", "B"] as const) {
      const config: SevenWondersConfig = {
        playerCount: 5,
        seed: 40,
        sideMode,
        leaders: true,
        armada: true,
      };
      const deal = createInitialState(config).leaderDraft;
      let positions = 0;
      let leaderPlays = 0;
      walk(config, (gs, seat) => {
        if (positions > 60) return;
        positions++;
        expect(initialLeaderDeal(gs)).toEqual(
          deal?.map((h) => h.map((l) => LEADERS.findIndex((x) => x.name === l))),
        );
        const ints = serializePosition(gs, seat, Array(5).fill("search")).split(/\s+/).map(Number);
        for (const x of ints) expect(Number.isInteger(x)).toBe(true);
        leaderPlays += (serializeHistory(gs).match(/\b2\d\d\b/g) ?? []).length;
      });
      expect(positions).toBeGreaterThan(30);
      expect(leaderPlays).toBeGreaterThan(0);
    }
  });
});

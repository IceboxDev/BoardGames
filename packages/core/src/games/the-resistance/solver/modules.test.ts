import { describe, expect, it } from "vitest";
import { createRng } from "../../../lib/rng";
import { decideAction } from "../ai-strategies";
import { actorsOf, applyAction, createInitialState, getLegalActions } from "../game-engine";
import { buildPlayerView } from "../player-view";
import { type VariantsInput, VariantsSchema } from "../record";
import { maskOf } from "../rules";
import { setupProblems } from "../setup";
import type { GameState } from "../types";
import { defaultAssumptions } from "./assumptions";
import { perspectiveOf } from "./evidence";
import { analyze } from "./posterior";

/** The true world (starting spies) must survive in the CORE — the game's rule plus what's proven. */
function expectTruthAlive(gs: GameState) {
  const n = gs.record.playerCount;
  const truth = maskOf(gs.record.roles.flatMap((r, s) => (r === "spy" ? [s] : [])));
  for (let seat = -1; seat < n; seat++) {
    const view = buildPlayerView(gs, seat);
    const analysis = analyze(view.record, defaultAssumptions(), perspectiveOf(view));
    const i = analysis.worlds.indexOf(truth);
    const snap = analysis.snapshots.at(-1);
    expect(analysis.impossible, `seat ${seat}: an event no world explains`).toEqual([]);
    expect(snap?.core[i], `seat ${seat}: the truth was ruled out`).toBe(1);
  }
}

describe("Solver with modules", () => {
  const tables: [string, VariantsInput][] = [
    ["plot cards", { plotCards: true }],
    [
      "assassin",
      { modules: { assassin: { bodyGuard: true, deepCover: true, falseCommander: true } } },
    ],
    ["trapper", { modules: { trapper: true } }],
    ["defector", { modules: { defector: { know: true } } }],
    ["rogue", { modules: { rogue: {} } }],
    ["sergeant + inquisitor", { modules: { sergeant: true, inquisitor: true } }],
    ["reverser", { modules: { reverser: {} } }],
    [
      "hunter",
      {
        modules: {
          hunter: {
            dummyAgent: true,
            coordinator: true,
            deepAgent: true,
            pretender: true,
            blame: true,
          },
        },
      },
    ],
  ];
  for (const [name, variants] of tables) {
    it(`${name}: the truth is never ruled out, from any seat`, () => {
      for (const n of [5, 7, 10]) {
        if (setupProblems(n, VariantsSchema.parse(variants)).length > 0) continue;
        for (let seed = 1; seed <= 3; seed++) {
          const rng = createRng(seed * 13 + n);
          let gs = createInitialState({
            playerCount: n,
            strategies: Array(n).fill("analyst"),
            variants,
            seed,
          });
          for (let step = 0; step < 3000 && gs.phase !== "game-over"; step++) {
            const seat = actorsOf(gs)[0] ?? 0;
            const strategy = seed === 1 ? "random" : "analyst";
            const action = decideAction(
              strategy,
              buildPlayerView(gs, seat),
              getLegalActions(gs, seat),
              rng,
            );
            const before = gs.record.rounds.filter((r) => r.result).length;
            gs = applyAction(gs, seat, action);
            if (gs.record.rounds.filter((r) => r.result).length > before) expectTruthAlive(gs);
          }
        }
      }
    });
  }
});

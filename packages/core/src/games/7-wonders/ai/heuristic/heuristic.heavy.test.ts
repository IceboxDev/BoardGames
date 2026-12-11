// Architect's strength: paired deals (each played twice with the seats
// swapped) against Random and against the review's greedy "build the first
// affordable card" baseline. Numbers measured 2026-12-02 are in
// scratch/bench/7-wonders/NOTES.md.
import { describe, expect, it } from "vitest";
import { botFor, pairedMatch } from "./self-play";

/** Deals per matchup, each played twice: the margins are wide (≈ +18 points a game). */
const DEALS = 15;

describe("Architect (7 Wonders heuristic) strength", () => {
  for (const players of [3, 4, 5]) {
    it(`beats Random at ${players} players`, () => {
      const r = pairedMatch(
        (s) => botFor("heuristic", s),
        (s) => botFor("random", s),
        players,
        DEALS,
      );
      expect(r.aWins).toBeGreaterThanOrEqual(0.9);
      expect(r.delta - r.ci).toBeGreaterThan(0);
    });

    it(`outscores the greedy first-build baseline at ${players} players`, () => {
      const r = pairedMatch(
        (s) => botFor("heuristic", s),
        (s) => botFor("greedy", s),
        players,
        DEALS,
      );
      expect(r.delta - r.ci).toBeGreaterThan(0);
    });
  }
});

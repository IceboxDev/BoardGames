/**
 * Plays seeded base (and Edifice) games with Mason in every seat and hashes every
 * state on the way. `base-identity.test.ts` compares the digests with ones recorded
 * before the expansions were written, so a game with every expansion off stays
 * bit-identical to the original engine.
 */
import { createHash } from "node:crypto";
import { heuristicAction, tunedWeights } from "../ai/heuristic";
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  applySideChoice,
  createInitialState,
} from "../game-engine";
import type { GameState, SideMode } from "../types";

export interface IdentityCase {
  playerCount: number;
  seed: number;
  sideMode: SideMode;
  edifice: boolean;
}

export const IDENTITY_CASES: IdentityCase[] = [
  { playerCount: 3, seed: 11, sideMode: "random", edifice: false },
  { playerCount: 4, seed: 12, sideMode: "choose", edifice: false },
  { playerCount: 5, seed: 13, sideMode: "B", edifice: true },
  { playerCount: 7, seed: 14, sideMode: "choose", edifice: true },
];

export function stateDigest(c: IdentityCase): string {
  const hash = createHash("sha256");
  let gs: GameState = createInitialState({
    playerCount: c.playerCount,
    seed: c.seed,
    sideMode: c.sideMode,
    edifice: c.edifice,
  });
  const w = tunedWeights(c.playerCount);
  const feed = () => hash.update(JSON.stringify(gs));
  feed();
  for (let step = 0; step < 5000 && gs.phase !== "game-over"; step++) {
    if (gs.phase === "choosing-sides") {
      for (let i = 0; i < gs.playerCount; i++) {
        const a = heuristicAction(gs, i, w);
        if (a) gs = applySideChoice(gs, i, a);
      }
    } else if (gs.phase === "selecting") {
      const snapshot = gs;
      const picks = gs.selections.map((s, i) =>
        s === null ? heuristicAction(snapshot, i, w) : null,
      );
      for (let i = 0; i < gs.playerCount; i++) {
        const a = picks[i];
        if (a) gs = applySelection(gs, i, a);
      }
    } else if (gs.phase === "revealing") {
      gs = applyReveal(gs);
    } else if (gs.phase === "pending") {
      const seat = gs.pendingQueue[0].playerIndex;
      const a = heuristicAction(gs, seat, w);
      if (!a) throw new Error("no pending action");
      gs = applyPendingAction(gs, seat, a);
    }
    feed();
  }
  if (gs.phase !== "game-over") throw new Error("game did not finish");
  return hash.digest("hex");
}

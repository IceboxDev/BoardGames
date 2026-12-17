/**
 * Leaders: the draft before Age I, Recruitment costs, the Leaders' own pending
 * choices (`LEADERS.md`). Pure helpers over a `Work` copy.
 */
import type { GameState, PlayerState } from "../types";
import { leftOf, rightOf } from "../types";
import { effectsOfKind, hasEffect } from "./board";
import { getLeaderDef } from "./defs";
import type { Work } from "./work";

/** Leaders each seat keeps in the draft. */
export const DRAFT_SIZE = 4;

/** A Leader's printed cost ("A" = the current Age). */
export function printedCost(name: string, age: number): number {
  const cost = getLeaderDef(name).cost;
  return cost === "age" ? age : cost;
}

/** What recruiting `name` costs `seat` now: free with Maecenas / Roma Day, Roma Night discounts. */
export function recruitCost(state: GameState, seat: number, name: string): number {
  const me = state.players[seat];
  if (hasEffect(me, "free-leaders")) return 0;
  let cost = printedCost(name, state.age);
  for (const e of effectsOfKind(me, "leader-discount")) cost -= e.self;
  const n = state.playerCount;
  for (const nb of new Set([leftOf(seat, n), rightOf(seat, n)])) {
    if (nb === seat) continue;
    for (const e of effectsOfKind(state.players[nb], "leader-discount")) cost -= e.neighbors;
  }
  return Math.max(0, cost);
}

/** End of game: Abu Simbel's entombed Leaders score double their cost (an "A" Leader: 6). */
export function entombedPoints(p: PlayerState): number {
  return (p.entombed ?? []).reduce((sum, name) => sum + 2 * printedCost(name, 3), 0);
}

/**
 * One draft round: every seat keeps its pick and passes the rest to its right.
 * Once a single Leader is left, it is kept too and the draft ends.
 */
export function revealDraft(w: Work): boolean {
  const s = w.s;
  const n = s.playerCount;
  const draft = s.leaderDraft ?? s.players.map(() => []);
  for (let i = 0; i < n; i++) {
    const sel = s.selections[i];
    if (sel?.type !== "draft-leader") throw new Error("Draft reveal without a draft pick");
    draft[i] = draft[i].filter((name) => name !== sel.leader);
    s.players[i].leaderHand?.push(sel.leader);
  }
  const passed: string[][] = draft.map(() => []);
  for (let i = 0; i < n; i++) passed[rightOf(i, n)] = draft[i];
  if (passed.every((h) => h.length <= 1)) {
    for (let i = 0; i < n; i++) s.players[i].leaderHand?.push(...passed[i]);
    delete s.leaderDraft;
    w.log.push({ type: "draft-done" });
    return true;
  }
  s.leaderDraft = passed;
  return false;
}

/**
 * The end of a Recruitment turn. In Age III each seat played one of its two
 * Leaders; the other goes back to the box (Roma Night keeps it).
 */
export function endRecruitment(w: Work): void {
  if (w.s.age !== 3) return;
  for (const p of w.s.players) {
    if (p.wonderId === "roma" && p.side === "B") continue;
    w.s.leaderBox?.push(...(p.leaderHand ?? []));
    p.leaderHand = [];
  }
}

/** Roma Night: draw Leaders from the box into the hand. */
export function drawLeaders(w: Work, seat: number, amount: number): void {
  const drawn = w.s.leaderBox?.splice(0, amount) ?? [];
  w.s.players[seat].leaderHand?.push(...drawn);
}

/**
 * Cities (and every expansion's war): Coin losses settled at the end of a turn,
 * Debt, Diplomacy, and the Military Conflicts with Diplomacy, Boardings (Armada)
 * and the Leaders who change a war's tokens (`CITIES.md`, `ARMADA.md` §D).
 */
import type { CoinLoss, MilitaryOutcome } from "../types";
import { MILITARY_DEFEAT_POINTS, MILITARY_VICTORY_POINTS } from "../types";
import { effectsOfKind, hasEffect, shieldsOf } from "./board";
import type { Work } from "./work";
import { gain, turnEffects } from "./work";

/** A Military Victory token into the seat's city (Nero: +2 Coins each). */
export function takeVictory(w: Work, seat: number, value: number): void {
  w.s.players[seat].militaryTokens.push(value);
  for (const e of effectsOfKind(w.s.players[seat], "coins-on")) {
    if (e.on === "victory-token") gain(w, seat, e.amount);
  }
}

export function takeDebt(w: Work, seat: number, amount: number): void {
  const p = w.s.players[seat];
  p.debt = (p.debt ?? 0) + amount;
}

/**
 * The end-of-turn Coin losses. With Cities each owing seat chooses how much to pay
 * (the rest is Debt) — returns the losses still to choose; without Cities a seat
 * loses what it can and the rest is forgiven.
 */
export function settleLosses(w: Work): number[] | null {
  const te = turnEffects(w);
  const owed = te.owed;
  if (owed.every((x) => x === 0)) return null;
  if (w.s.expansions?.cities) return [...owed];
  const losses: CoinLoss[] = [];
  owed.forEach((loss, i) => {
    if (loss === 0) return;
    const coins = Math.min(loss, w.s.players[i].coins);
    w.s.players[i].coins -= coins;
    losses.push({ playerIndex: i, coins, debt: 0 });
  });
  w.log.push({ type: "coin-loss", age: w.s.age, turn: w.s.turn, losses });
  return null;
}

/** The Cities choice: each seat paid `coins` of its loss, the rest is Debt. */
export function payLosses(w: Work, owed: readonly number[], paid: readonly number[]): void {
  const losses: CoinLoss[] = [];
  owed.forEach((loss, i) => {
    if (loss === 0) return;
    const coins = Math.min(paid[i] ?? 0, loss, w.s.players[i].coins);
    w.s.players[i].coins -= coins;
    takeDebt(w, i, loss - coins);
    losses.push({ playerIndex: i, coins, debt: loss - coins });
  });
  w.log.push({ type: "coin-loss", age: w.s.age, turn: w.s.turn, losses });
}

/**
 * The end-of-Age wars. A seat with a Diplomacy token sits out (one token spent);
 * the nearest seats that fight face each other; two fighters meet once. Then every
 * Boarding is fought, Diplomacy or not. Tomyris hands her Defeats to the winner.
 */
export function resolveMilitaryX(w: Work): void {
  const s = w.s;
  const n = s.playerCount;
  const outcomes: MilitaryOutcome[] = s.players.map((_, i) => ({ playerIndex: i, tokens: [] }));
  const shields = s.players.map(shieldsOf);
  const diplomats: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = s.players[i];
    if ((p.diplomacy ?? 0) > 0) {
      p.diplomacy = (p.diplomacy ?? 0) - 1;
      diplomats.push(i);
    }
  }
  const fighters = s.players.map((_, i) => i).filter((i) => !diplomats.includes(i));
  const pairs: [number, number][] = [];
  if (fighters.length === 2) pairs.push([fighters[0], fighters[1]]);
  else if (fighters.length > 2) {
    for (let k = 0; k < fighters.length; k++) {
      pairs.push([fighters[k], fighters[(k + 1) % fighters.length]]);
    }
  }
  const victory = MILITARY_VICTORY_POINTS[s.age];
  const fight = (a: number, b: number): number => {
    if (shields[a] === shields[b]) {
      outcomes[a].tokens.push(0);
      outcomes[b].tokens.push(0);
      return -1;
    }
    const [win, lose] = shields[a] > shields[b] ? [a, b] : [b, a];
    takeVictory(w, win, victory);
    outcomes[win].tokens.push(victory);
    const defeatTo = hasEffect(s.players[lose], "defeats-to-winner") ? win : lose;
    s.players[defeatTo].militaryTokens.push(MILITARY_DEFEAT_POINTS);
    outcomes[defeatTo].tokens.push(MILITARY_DEFEAT_POINTS);
    return win;
  };
  for (const [a, b] of pairs) fight(a, b);
  const boardings = (s.boardings ?? []).map(({ from, to }) => ({
    from,
    to,
    winner: fight(from, to),
  }));
  s.boardings = [];
  w.log.push({
    type: "military",
    age: s.age,
    outcomes,
    ...(diplomats.length > 0 && { diplomats }),
    ...(boardings.length > 0 && { boardings }),
  });
}

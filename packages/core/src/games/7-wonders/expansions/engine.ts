/**
 * The turn flow of a Leaders / Cities / Armada game. The base engine hands every
 * transition of such a game (`state.expansions` set) to this module, so a base
 * game never runs a line of it. Edifice works alongside, through the base
 * helpers. Order of a turn (`ARMADA.md` "Turn order", `CITIES.md` §B):
 *
 * 1. pay (card or stage, its Naval Construction, a Leader's cost, trades);
 * 2. place cards, build stages, recruit, sell; advance Fleets;
 * 3. effects of what entered play (Coin losses wait); Edifice pawns;
 * 4. last turn of the Age: leftovers (Babylon's seventh card);
 * 5. pending choices: Fleets, Islands (dealt once every Fleet is placed), Telesilla,
 *    Abu Simbel, Roma Night, Babylon, builds from the discard;
 * 6. Berenice, Taxes, then Coin losses (Cities: a simultaneous pay-or-Debt step).
 */
import { getEdificeDef } from "../edifice";
import { constructEdifice, resolveEdificeEndOfAge } from "../game-engine";
import { determineWinner, scoreFinal, sharedWinners, winnersOf } from "../scoring";
import type {
  Age,
  Fleet,
  GameState,
  PendingAction,
  RevealedPlay,
  SevenWondersAction,
} from "../types";
import {
  cardIdName,
  DISCARD_COIN_VALUE,
  isLeaderCardId,
  leaderNameOf,
  leftOf,
  passDirection,
  rightOf,
  turnsPerAge,
} from "../types";
import {
  advanceFleet,
  dealIslands,
  farSeat,
  keepIsland,
  nextStepCost,
  resolveNaval,
  settleTaxes,
} from "./armada-engine";
import { buildableStages, effectsOfKind, hasEffect } from "./board";
import { payLosses, resolveMilitaryX, settleLosses } from "./cities-engine";
import { getAnyCardDef, getAnySide, getIslandDef, getLeaderDef } from "./defs";
import { applyEffects, onCardBuilt, onStageBuilt, queueFleetChoice, sortQueue } from "./effects";
import { endRecruitment, recruitCost, revealDraft } from "./leaders-engine";
import type { BuildAction } from "./legal";
import { freeReasons } from "./legal";
import { paymentCoins } from "./payment";
import type { Work } from "./work";
import { finishWork, freshTurnEffects, gain, startWork, turnEffects } from "./work";

// ── Paying ───────────────────────────────────────────────────────────────────

/** Coins a build owes the reserve (card or stage, its Naval step, Edifice, a Leader). */
function bankCoins(state: GameState, seat: number, sel: SevenWondersAction): number {
  const p = state.players[seat];
  let coins = 0;
  const step = (fleet: Fleet | undefined) => (fleet ? (nextStepCost(p, fleet)?.coins ?? 0) : 0);
  if (sel.type === "play-card") {
    if (sel.payment.kind === "resources" && !sel.via) {
      coins += getAnyCardDef(cardIdName(sel.cardId)).cost.coins ?? 0;
    }
    coins += step(sel.fleet);
  } else if (sel.type === "build-wonder") {
    const stage = sel.stage ?? buildableStages(p)[0];
    coins += getAnySide(p).stages[stage].cost.coins ?? 0;
    coins += step(sel.fleet);
    const edifice = state.edifices?.[state.age - 1];
    if (sel.participate && edifice) coins += getEdificeDef(edifice.card).cost;
  } else if (sel.type === "recruit") {
    coins += recruitCost(state, seat, sel.leader);
  }
  return coins;
}

/** Step 1 for every seat at once, against the balances before the reveal. */
function payAll(w: Work, before: GameState, seats: readonly number[]): void {
  const n = before.playerCount;
  const deltas = new Array<number>(n).fill(0);
  const bought: { seat: number; left: boolean; right: boolean }[] = [];
  for (const i of seats) {
    const sel = before.selections[i] as SevenWondersAction;
    deltas[i] -= bankCoins(before, i, sel);
    if (
      (sel.type === "play-card" || sel.type === "build-wonder") &&
      sel.payment.kind === "resources"
    ) {
      const pay = sel.payment;
      deltas[i] -= paymentCoins(pay);
      deltas[leftOf(i, n)] += pay.left;
      deltas[rightOf(i, n)] += pay.right;
      if (pay.farLeft) deltas[farSeat(before, i, "left")] += pay.farLeft;
      if (pay.farRight) deltas[farSeat(before, i, "right")] += pay.farRight;
      bought.push({ seat: i, left: pay.left > 0, right: pay.right > 0 });
    }
  }
  for (let i = 0; i < n; i++) w.s.players[i].coins += deltas[i];
  // Hatshepsut: +1 Coin per neighbour bought from this turn.
  for (const { seat, left, right } of bought) {
    for (const e of effectsOfKind(w.s.players[seat], "coin-per-neighbor-purchase")) {
      gain(w, seat, e.amount * ((left ? 1 : 0) + (right ? 1 : 0)));
    }
  }
}

// ── Placing ──────────────────────────────────────────────────────────────────

interface Placed {
  seat: number;
  sel: SevenWondersAction;
  /** build-wonder: the stage index built. */
  stage?: number;
}

function removeFromHand(w: Work, seat: number, cardId: string): void {
  const p = w.s.players[seat];
  if (isLeaderCardId(cardId)) {
    const name = leaderNameOf(cardId);
    p.leaderHand = (p.leaderHand ?? []).filter((l) => l !== name);
  } else {
    w.s.hands[seat] = w.s.hands[seat].filter((id) => id !== cardId);
  }
}

/** Step 2 for one seat: the card, stage, Leader or sale goes where it goes; Fleets move. */
function place(
  w: Work,
  before: GameState,
  seat: number,
  sel: SevenWondersAction,
  plays: RevealedPlay[],
): Placed {
  const p = w.s.players[seat];
  switch (sel.type) {
    case "play-card": {
      removeFromHand(w, seat, sel.cardId);
      p.tableau.push(sel.cardId);
      plays.push({
        playerIndex: seat,
        action: "play-card",
        cardId: sel.cardId,
        payment: sel.payment,
        ...(sel.fleet && { fleet: sel.fleet }),
      });
      if (sel.fleet) advanceFleet(w, seat, sel.fleet);
      return { seat, sel };
    }
    case "build-wonder": {
      removeFromHand(w, seat, sel.cardId);
      // A buried Leader goes back to the box (LEADERS.md engine rulings), as a sold one.
      if (isLeaderCardId(sel.cardId)) w.s.leaderBox?.push(leaderNameOf(sel.cardId));
      const stage = sel.stage ?? buildableStages(before.players[seat])[0];
      p.stagesBuilt += 1;
      p.stageOrder = [...(p.stageOrder ?? []), stage];
      plays.push({
        playerIndex: seat,
        action: "build-wonder",
        cardId: sel.cardId,
        payment: sel.payment,
        ...(sel.participate && { participate: true }),
        ...(sel.fleet && { fleet: sel.fleet }),
        ...(getAnySide(p).anyOrder && { stage }),
      });
      if (sel.fleet) advanceFleet(w, seat, sel.fleet);
      return { seat, sel, stage };
    }
    case "discard": {
      removeFromHand(w, seat, sel.cardId);
      // A sold Leader goes back to the box; an Age card to the discard pile.
      if (isLeaderCardId(sel.cardId)) w.s.leaderBox?.push(leaderNameOf(sel.cardId));
      else w.s.discard.push(sel.cardId);
      if (sel.sellFor === "yellow") advanceFleet(w, seat, "yellow");
      else gain(w, seat, DISCARD_COIN_VALUE);
      plays.push({
        playerIndex: seat,
        action: "discard",
        cardId: sel.cardId,
        ...(sel.sellFor && { sellFor: sel.sellFor }),
      });
      return { seat, sel };
    }
    case "recruit": {
      p.leaderHand = (p.leaderHand ?? []).filter((l) => l !== sel.leader);
      p.leaders = [...(p.leaders ?? []), sel.leader];
      plays.push({ playerIndex: seat, action: "recruit", cardId: `leader:${sel.leader}` });
      return { seat, sel };
    }
    default:
      return { seat, sel };
  }
}

// ── Effects ──────────────────────────────────────────────────────────────────

/** Step 3 for one seat. `before` is the table before the reveal (free-build reasons). */
function resolve(w: Work, before: GameState, placed: Placed): void {
  const { seat, sel } = placed;
  if (sel.type === "play-card") {
    const def = getAnyCardDef(cardIdName(sel.cardId));
    const free = sel.payment.kind === "free-build" || sel.via === "free";
    if (free && def.color === "black") {
      const why = freeReasons(before, seat, def);
      if (why.caligula && !why.olympia && !why.ramses) w.s.players[seat].freeBlackAge = before.age;
    }
    applyEffects(w, seat, def.effects);
    onCardBuilt(w, seat, {
      color: def.color,
      chain: sel.payment.kind === "chain" || sel.via === "chain",
    });
  } else if (sel.type === "build-wonder" && placed.stage !== undefined) {
    const p = w.s.players[seat];
    applyEffects(w, seat, getAnySide(p).stages[placed.stage].effects);
    onStageBuilt(w, seat);
    // Lost Island: every stage advances a Fleet of the seat's choice.
    if (hasEffect(p, "wonder-advances-any-fleet")) queueFleetChoice(w, seat);
  } else if (sel.type === "recruit") {
    applyEffects(w, seat, getLeaderDef(sel.leader).effects);
  }
}

/** Step 3b: Edifice pawns for this turn's participating stages (base rules). */
function joinEdifice(w: Work, before: GameState, seats: readonly number[]): void {
  const edifice = w.s.edifices?.[before.age - 1];
  if (!edifice || edifice.status !== "project") return;
  const joined: number[] = [];
  for (const i of seats) {
    const sel = before.selections[i];
    if (sel?.type === "build-wonder" && sel.participate && !edifice.participants.includes(i)) {
      edifice.participants.push(i);
      joined.push(i);
    }
  }
  if (joined.length === 0) return;
  edifice.pawnsLeft = Math.max(0, edifice.pawnsLeft - joined.length);
  if (edifice.pawnsLeft === 0) {
    constructEdifice(edifice, w.s.players);
    w.log.push({
      type: "edifice",
      age: edifice.age,
      card: edifice.card,
      outcome: "built",
      participants: [...edifice.participants],
    });
  }
}

// ── Reveal ───────────────────────────────────────────────────────────────────

export function applyExpansionReveal(state: GameState): GameState {
  if (state.phase !== "revealing") throw new Error("Not in revealing phase");
  if (state.step === "draft") return revealDraftStep(state);
  if (state.step === "coin-loss") return revealCoinLoss(state);
  return revealTurn(state);
}

function revealDraftStep(state: GameState): GameState {
  const w = startWork(state);
  const done = revealDraft(w);
  w.s.selections = w.s.selections.map(() => null);
  w.s.phase = "selecting";
  if (done) startRecruitment(w);
  return finishWork(w);
}

/** A Recruitment turn opens the Age (turn 0); seats without a Leader sit it out. */
function startRecruitment(w: Work): void {
  w.s.step = "recruit";
  w.s.turn = 0;
  w.s.selections = w.s.players.map((p) =>
    (p.leaderHand ?? []).length === 0 ? { type: "skip-pending" } : null,
  );
  w.s.phase = w.s.selections.every((s) => s !== null) ? "revealing" : "selecting";
}

function revealTurn(state: GameState): GameState {
  const w = startWork(state);
  const n = state.playerCount;
  w.s.turnEffects = freshTurnEffects(n);
  const seats = state.players
    .map((_, i) => i)
    .filter((i) => state.selections[i]?.type !== "skip-pending");
  for (const i of seats) {
    const sel = state.selections[i];
    if (!sel) throw new Error("Reveal with a missing selection");
  }
  const plays: RevealedPlay[] = [];
  payAll(w, state, seats);
  const placed = seats.map((i) =>
    place(w, state, i, state.selections[i] as SevenWondersAction, plays),
  );
  for (const pl of placed) resolve(w, state, pl);
  joinEdifice(w, state, seats);

  // Last turn of the Age: leftovers are discarded, Babylon Night plays its own.
  if (state.step !== "recruit" && state.turn === turnsPerAge(state)) {
    for (let i = 0; i < n; i++) {
      const leftover = w.s.hands[i][0];
      if (leftover === undefined) continue;
      const babylon = effectsOfKind(w.s.players[i], "play-seventh-card").length > 0;
      if (babylon) w.s.pendingQueue.push({ kind: "babylon-seventh", playerIndex: i });
      else {
        w.s.discard.push(leftover);
        w.s.hands[i] = [];
      }
    }
  }

  w.s.selections = w.s.selections.map(() => null);
  w.s.lastRevealed = plays;
  w.log.push({ type: "reveal", age: state.age, turn: state.turn, plays });
  return continueTurn(w);
}

const FLEET_KINDS = new Set(["advance-fleet", "advance-fleets"]);

/**
 * After a reveal or a pending choice: the next pending choice (Islands dealt
 * once no Fleet choice is ahead), else the end of the turn.
 */
function continueTurn(w: Work): GameState {
  const s = w.s;
  for (;;) {
    s.pendingQueue = sortQueue(s.pendingQueue);
    const head = s.pendingQueue[0];
    const exploring = (s.turnEffects?.explorations.length ?? 0) > 0;
    if (exploring && (!head || !FLEET_KINDS.has(head.kind))) {
      s.pendingQueue.unshift(...dealIslands(w));
      continue;
    }
    if (head) {
      s.phase = "pending";
      return finishWork(w);
    }
    break;
  }
  return endTurn(w);
}

/** Step 6: Berenice, the Tax, then the Coin losses. */
function endTurn(w: Work): GameState {
  const s = w.s;
  const te = turnEffects(w);
  for (let i = 0; i < s.playerCount; i++) {
    if (!te.gained[i]) continue;
    for (const e of effectsOfKind(s.players[i], "extra-coin-on-gain"))
      s.players[i].coins += e.amount;
  }
  settleTaxes(w);
  const owed = settleLosses(w);
  if (owed) {
    s.step = "coin-loss";
    s.coinLoss = owed;
    // A seat with nothing to lose, or no Coin to pay with, has no choice to make.
    s.selections = owed.map((x, i) =>
      x === 0 || s.players[i].coins === 0 ? { type: "pay-loss", coins: 0 } : null,
    );
    s.phase = s.selections.every((sel) => sel !== null) ? "revealing" : "selecting";
    return finishWork(w);
  }
  delete s.turnEffects;
  return finishTurnX(w);
}

function revealCoinLoss(state: GameState): GameState {
  const w = startWork(state);
  const owed = state.coinLoss ?? [];
  const paid = state.selections.map((sel) => (sel?.type === "pay-loss" ? sel.coins : 0));
  payLosses(w, owed, paid);
  delete w.s.coinLoss;
  delete w.s.turnEffects;
  w.s.step = state.turn === 0 ? "recruit" : undefined;
  if (w.s.step === undefined) delete w.s.step;
  return finishTurnX(w);
}

// ── Turn / Age transitions ───────────────────────────────────────────────────

function finishTurnX(w: Work): GameState {
  const s = w.s;
  s.selections = s.selections.map(() => null);
  if (s.step === "recruit") {
    endRecruitment(w);
    delete s.step;
    s.turn = 1;
    s.phase = "selecting";
    return finishWork(w);
  }
  if (s.turn < turnsPerAge(s)) {
    const n = s.playerCount;
    const dir = passDirection(s.age);
    const hands: string[][] = s.hands.map(() => []);
    s.hands.forEach((hand, i) => {
      hands[dir === "left" ? leftOf(i, n) : rightOf(i, n)] = hand;
    });
    s.hands = hands;
    s.turn += 1;
    s.phase = "selecting";
    return finishWork(w);
  }
  return endAge(w);
}

function endAge(w: Work): GameState {
  // Edifice failures first (base rules), then the wars, then the Naval Conflict.
  const afterEdifice = resolveEdificeEndOfAge(finishWork(w));
  const w2 = startWork(afterEdifice);
  resolveMilitaryX(w2);
  if (w2.s.expansions?.armada) resolveNaval(w2);
  const s = w2.s;
  delete s.turnEffects;
  if (s.age === 3) {
    const done = finishWork(w2);
    const breakdowns = scoreFinal(done);
    return {
      ...done,
      phase: "game-over",
      actionLog: [
        ...done.actionLog,
        {
          type: "game-end",
          totals: breakdowns.map((b) => b.total),
          winner: determineWinner(done, breakdowns),
          ...sharedWinners(winnersOf(done, breakdowns)),
        },
      ],
    };
  }
  const age = (s.age + 1) as Age;
  const size = turnsPerAge(s) + 1;
  const deck = s.ageDecks[age as 2 | 3];
  s.hands = s.players.map((_, i) => deck.slice(i * size, (i + 1) * size));
  s.age = age;
  s.turn = 1;
  s.phase = "selecting";
  s.selections = s.players.map(() => null);
  w2.log.push({ type: "age-start", age });
  if (s.expansions?.leaders) startRecruitment(w2);
  return finishWork(w2);
}

// ── Pending choices ──────────────────────────────────────────────────────────

export function applyExpansionPending(
  state: GameState,
  seat: number,
  action: SevenWondersAction,
): GameState {
  const pending = state.pendingQueue[0] as PendingAction;
  const w = startWork(state);
  const s = w.s;
  s.pendingQueue = s.pendingQueue.slice(1);
  const p = s.players[seat];
  let play: RevealedPlay | null = null;
  switch (action.type) {
    case "choose-fleet":
      advanceFleet(w, seat, action.fleet);
      break;
    case "choose-fleets":
      for (const fleet of action.fleets) advanceFleet(w, seat, fleet);
      break;
    case "pick-island":
      keepIsland(w, seat, action.island, pending.level ?? 1);
      applyEffects(w, seat, getIslandDef(action.island).effects);
      break;
    case "give-victory": {
      const at = p.militaryTokens.indexOf(action.value);
      if (at >= 0) p.militaryTokens.splice(at, 1);
      w.log.push({ type: "victory-lost", age: s.age, playerIndex: seat, value: action.value });
      break;
    }
    case "entomb":
      p.leaders = (p.leaders ?? []).filter((l) => l !== action.leader);
      p.entombed = [...(p.entombed ?? []), action.leader];
      w.log.push({ type: "entomb", age: s.age, playerIndex: seat, leader: action.leader });
      break;
    case "recruit": {
      p.coins -= recruitCost(state, seat, action.leader);
      p.leaderHand = (p.leaderHand ?? []).filter((l) => l !== action.leader);
      p.leaders = [...(p.leaders ?? []), action.leader];
      play = { playerIndex: seat, action: "recruit", cardId: `leader:${action.leader}` };
      applyEffects(w, seat, getLeaderDef(action.leader).effects);
      break;
    }
    case "pick-discard": {
      s.discard = s.discard.filter((id) => id !== action.cardId);
      p.tableau.push(action.cardId);
      const def = getAnyCardDef(cardIdName(action.cardId));
      play = { playerIndex: seat, action: "play-card", cardId: action.cardId };
      applyEffects(w, seat, def.effects);
      onCardBuilt(w, seat, { color: def.color, chain: false });
      break;
    }
    case "play-seventh": {
      const inner: BuildAction = action.action;
      // The seventh card is a one-seat turn: pay, place, resolve.
      const solo: GameState = {
        ...state,
        selections: state.selections.map((_, i) => (i === seat ? inner : null)),
      };
      payAll(w, solo, [seat]);
      const plays: RevealedPlay[] = [];
      const placed = place(w, solo, seat, inner, plays);
      resolve(w, solo, placed);
      joinEdifice(w, solo, [seat]);
      s.hands[seat] = [];
      play = plays[0] ?? null;
      break;
    }
    default:
      // skip-pending: nothing happens (a Babylon skip discards the leftover).
      if (pending.kind === "babylon-seventh") {
        const leftover = s.hands[seat][0];
        if (leftover !== undefined) s.discard.push(leftover);
        s.hands[seat] = [];
      }
      break;
  }
  w.log.push({
    type: "pending",
    age: s.age,
    turn: s.turn,
    playerIndex: seat,
    kind: pending.kind,
    play,
  });
  return continueTurn(w);
}

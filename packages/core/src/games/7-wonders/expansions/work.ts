/**
 * The mutable working copy a Leaders / Cities / Armada transition edits: a deep
 * enough copy of the state that no array of the input is touched, plus the log
 * entries and pending choices the transition adds.
 */
import { rngFrom } from "../../../lib/rng";
import type { GameState, LogEntry, PendingAction, PlayerState, TurnEffects } from "../types";

export interface Work {
  s: GameState;
  log: LogEntry[];
}

export function clonePlayer(p: PlayerState): PlayerState {
  return {
    ...p,
    tableau: [...p.tableau],
    militaryTokens: [...p.militaryTokens],
    victoryTokens: [...p.victoryTokens],
    debtTokens: [...p.debtTokens],
    bonusProduction: p.bonusProduction.map((set) => [...set]),
    ...(p.leaders && { leaders: [...p.leaders] }),
    ...(p.leaderHand && { leaderHand: [...p.leaderHand] }),
    ...(p.entombed && { entombed: [...p.entombed] }),
    ...(p.stageOrder && { stageOrder: [...p.stageOrder] }),
    ...(p.fleets && { fleets: { ...p.fleets } }),
    ...(p.islands && { islands: [...p.islands] }),
    ...(p.navalTokens && { navalTokens: [...p.navalTokens] }),
  };
}

export function freshTurnEffects(n: number): TurnEffects {
  return {
    owed: new Array<number>(n).fill(0),
    taxes: new Array<number>(n).fill(0),
    explorations: [],
    gained: new Array<boolean>(n).fill(false),
  };
}

export function startWork(state: GameState): Work {
  const te = state.turnEffects;
  const s: GameState = {
    ...state,
    players: state.players.map(clonePlayer),
    hands: state.hands.map((h) => [...h]),
    selections: [...state.selections],
    discard: [...state.discard],
    pendingQueue: state.pendingQueue.map((p) => ({ ...p })),
    edifices: state.edifices?.map((e) => ({ ...e, participants: [...e.participants] })),
    ...(state.leaderDraft && { leaderDraft: state.leaderDraft.map((h) => [...h]) }),
    ...(state.leaderBox && { leaderBox: [...state.leaderBox] }),
    ...(state.islandDecks && {
      islandDecks: {
        1: [...state.islandDecks[1]],
        2: [...state.islandDecks[2]],
        3: [...state.islandDecks[3]],
      },
    }),
    ...(state.islandOffers && {
      islandOffers: state.islandOffers.map((o) => (o ? [...o] : null)),
    }),
    ...(state.boardings && { boardings: state.boardings.map((b) => ({ ...b })) }),
    ...(te && {
      turnEffects: {
        owed: [...te.owed],
        taxes: [...te.taxes],
        explorations: te.explorations.map((e) => ({ ...e })),
        gained: [...te.gained],
      },
    }),
    ...(state.coinLoss && { coinLoss: [...state.coinLoss] }),
  };
  return { s, log: [] };
}

export function finishWork(w: Work): GameState {
  return w.log.length > 0 ? { ...w.s, actionLog: [...w.s.actionLog, ...w.log] } : w.s;
}

export function turnEffects(w: Work): TurnEffects {
  if (!w.s.turnEffects) w.s.turnEffects = freshTurnEffects(w.s.playerCount);
  return w.s.turnEffects;
}

/**
 * Coins from the reserve. Marks the turn's gain for Berenice ("+1 Coin when you
 * gain Coins from the reserve, once per turn"), paid at the end of the turn.
 */
export function gain(w: Work, seat: number, amount: number): void {
  if (amount <= 0) return;
  w.s.players[seat].coins += amount;
  turnEffects(w).gained[seat] = true;
}

/** A Coin loss settled at the end of the turn (after every gain). */
export function owe(w: Work, seat: number, amount: number): void {
  if (amount <= 0) return;
  turnEffects(w).owed[seat] += amount;
}

/** Mid-game randomness (Island reshuffles): seeded, carried in the state. */
export function workRng(w: Work): () => number {
  const carrier = { rngState: w.s.rngState ?? 0 };
  const rng = rngFrom(carrier);
  return () => {
    const x = rng();
    w.s.rngState = carrier.rngState;
    return x;
  };
}

export function pushPending(w: Work, pending: PendingAction): void {
  w.s.pendingQueue.push(pending);
}

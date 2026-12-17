/**
 * Small builders for the expansion tests: a seeded game with chosen flags, a seat
 * edited in place of a long game, a turn played through the real engine.
 */
import {
  actionKey,
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../game-engine";
import { getLegalActions } from "../rules";
import type { Age, CardId, GameState, PlayerState, SevenWondersAction } from "../types";
import { makeCardId } from "../types";
import { getAnyCardDef } from "./defs";

export interface GameOptions {
  n?: number;
  seed?: number;
  leaders?: boolean;
  cities?: boolean;
  armada?: boolean;
  edifice?: boolean;
}

export function newGame(o: GameOptions = {}): GameState {
  return createInitialState({
    playerCount: o.n ?? 3,
    seed: o.seed ?? 7,
    sideMode: "A",
    edifice: o.edifice,
    leaders: o.leaders,
    cities: o.cities,
    armada: o.armada,
  });
}

/** A card id (copy 0, the card's own Age unless given). */
export function card(name: string, age?: Age): CardId {
  return makeCardId(name, age ?? getAnyCardDef(name).age, 0);
}

export function editSeat(state: GameState, seat: number, patch: Partial<PlayerState>): GameState {
  return {
    ...state,
    players: state.players.map((p, i) => (i === seat ? { ...p, ...patch } : p)),
  };
}

/** An ordinary card turn: no step, turn `turn`, every hand as given. */
export function cardTurn(state: GameState, hands: CardId[][], turn = 1): GameState {
  const { step: _step, leaderDraft: _draft, ...rest } = state;
  return {
    ...rest,
    turn,
    phase: "selecting",
    hands,
    selections: state.players.map(() => null),
  };
}

/** Each seat's pick (`null`: sell the first card / take the cheapest legal move), then the reveal. */
export function play(state: GameState, picks: (SevenWondersAction | null)[]): GameState {
  let s = state;
  picks.forEach((pick, i) => {
    if (s.selections[i] !== null) return;
    const action = pick ?? getLegalActions(s, i)[0];
    s = applySelection(s, i, action);
  });
  return s.phase === "revealing" ? applyReveal(s) : s;
}

/** The pending seat's choice. */
export function resolvePending(state: GameState, action: SevenWondersAction): GameState {
  return applyPendingAction(state, state.pendingQueue[0].playerIndex, action);
}

/** Whether `action` is among the seat's legal actions. */
export function isLegal(state: GameState, seat: number, action: SevenWondersAction): boolean {
  const key = actionKey(action);
  return getLegalActions(state, seat).some((a) => actionKey(a) === key);
}

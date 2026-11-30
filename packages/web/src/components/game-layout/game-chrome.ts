import { useSyncExternalStore } from "react";
import type { GameOverAction } from "../game-over/GameOverLayout";

// ── Game chrome ──────────────────────────────────────────────────────────
//
// What the shell knows that every game's phone bar shows the same way: the
// game-over buttons (the menu's `end` group, published by `useSessionFlow`).
// A tiny external store, so the flow can publish from any
// render without re-rendering the shell; listeners hear only real changes
// (a new set of buttons), while the callbacks are always the latest.

export interface GameChrome {
  readonly endActions: readonly GameOverAction[];
}

export interface GameChromeStore {
  readonly get: () => GameChrome;
  readonly set: (next: GameChrome) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

const signature = (c: GameChrome) =>
  `${c.endActions.map((a) => `${a.kind ?? ""}:${a.label}:${a.variant}`).join(",")}`;

export function createGameChromeStore(): GameChromeStore {
  let state: GameChrome = { endActions: [] };
  let sig = signature(state);
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (next) => {
      const nextSig = signature(next);
      state = next;
      if (nextSig === sig) return;
      sig = nextSig;
      for (const l of listeners) l();
    },
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

const EMPTY_STORE = createGameChromeStore();

/** The chrome's current value (re-renders when the buttons change). */
export function useGameChrome(store: GameChromeStore | null): GameChrome {
  const s = store ?? EMPTY_STORE;
  // `get` returns the latest object; the store only notifies on a new
  // signature, so a re-render picks up fresh callbacks without a loop.
  useSyncExternalStore(s.subscribe, () => signature(s.get()));
  return s.get();
}

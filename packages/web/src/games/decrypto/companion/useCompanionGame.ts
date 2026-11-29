import { useEffect, useReducer } from "react";
import { type Game, type GameAction, GameSchema, gameReducer } from "./companion-state";

// The companion's game, kept on this phone across reloads and a locked
// screen. Nothing else is stored and nothing leaves the device.

export const STORAGE_KEY = "decrypto-companion:v1";

export function loadGame(): Game | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const parsed = GameSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function storeGame(game: Game | null): void {
  try {
    if (game === null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
  } catch {
    // Private mode / storage full: the game still works, it just won't survive a reload.
  }
}

export function useCompanionGame(): [Game | null, (action: GameAction) => void] {
  const [game, dispatch] = useReducer(gameReducer, null, loadGame);
  useEffect(() => storeGame(game), [game]);
  return [game, dispatch];
}

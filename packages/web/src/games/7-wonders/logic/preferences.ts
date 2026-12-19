import { SevenWondersConfigSchema } from "@boardgames/core/games/7-wonders/manifest";
import { DEFAULT_OPTIONS, type SevenWondersOptions } from "./options";

// The solo setup, remembered on this device: how many cities, the AI's level and the
// table's options, so a returning player starts where they left off.

export interface SevenWondersSetupPrefs {
  playerCount: number;
  strategy: string;
  options: SevenWondersOptions;
}

const KEY = "7-wonders.setup.v1";

/** The last setup started here, or null (none yet, or unreadable). */
export function readSetup(strategies: readonly string[]): SevenWondersSetupPrefs | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<{
      playerCount: unknown;
      strategy: unknown;
      options: unknown;
    }>;
    const parsed = SevenWondersConfigSchema.safeParse(v.options ?? {});
    const count = Number(v.playerCount);
    return {
      playerCount: Number.isInteger(count) && count >= 3 && count <= 7 ? count : 3,
      strategy: typeof v.strategy === "string" && strategies.includes(v.strategy) ? v.strategy : "",
      options: parsed.success
        ? {
            sideMode: parsed.data.sideMode,
            edifice: parsed.data.edifice,
            leaders: parsed.data.leaders,
            cities: parsed.data.cities,
            armada: parsed.data.armada,
          }
        : DEFAULT_OPTIONS,
    };
  } catch {
    return null;
  }
}

export function saveSetup(prefs: SevenWondersSetupPrefs): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Private mode: nothing to remember.
  }
}

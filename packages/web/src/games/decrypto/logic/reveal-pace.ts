// How the desk paces reveals for this player, remembered on this device.

/**
 * When a reveal waits for the player's Continue: on every code, only on a code
 * that gave a token (an interception or a misread — the ones worth reading),
 * or never. A clean reveal only confirms what the table expected, so the
 * default moves past it after the usual beat.
 */
export type RevealPace = "every" | "tokens" | "never";
const REVEAL_PACE_KEY = "decrypto.revealPace";
/** The old on/off switch ("Move on by itself"): "1" = never stop, "0" = stop on every code. */
const LEGACY_AUTO_CONTINUE_KEY = "decrypto.autoContinue";
/** A reveal that doesn't wait moves on after this long — the verdict board's reading beat. */
export const AUTO_CONTINUE_MS = 4000;
export const PACE_LABELS: Record<RevealPace, string> = {
  every: "every code",
  tokens: "tokens only",
  never: "never",
};

export function writeRevealPace(pace: RevealPace): void {
  try {
    window.localStorage.setItem(REVEAL_PACE_KEY, pace);
  } catch {
    // Private mode: the choice lasts this page only.
  }
}

export function readRevealPace(): RevealPace {
  try {
    const stored = window.localStorage.getItem(REVEAL_PACE_KEY);
    if (stored === "every" || stored === "tokens" || stored === "never") return stored;
    const legacy = window.localStorage.getItem(LEGACY_AUTO_CONTINUE_KEY);
    if (legacy === "1") return "never";
    if (legacy === "0") return "every";
  } catch {
    // Private mode: the default.
  }
  return "tokens";
}

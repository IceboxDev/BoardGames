// One-line coaching at the three moments a newcomer meets a new idea: the
// first clues they write, the first code they decode, the first interception.
// Each line shows once per device and goes for good when dismissed. Lines show
// for an account with no finished game yet — or after the setup's first-game
// preset, which asks for them — never for a player who already knows the game.

export type CoachTip = "encrypt" | "decode" | "intercept";

export const COACH_LINES: Record<CoachTip, string> = {
  encrypt:
    "Each clue must lead your team to its keyword — but the rivals collect every clue under its number, so don't make the column obvious.",
  decode:
    "Your encryptor's clues come in code order: match each one to one of your four keywords, then transmit the three digits.",
  intercept:
    "Their keywords never change: read down each column of their tape for what the clues there have in common.",
};

interface CoachState {
  /** Set by the first-game preset: show the lines whatever the record says. */
  forced: boolean;
  seen: CoachTip[];
}

const KEY = "decrypto.coach.v1";
const TIPS = new Set<string>(Object.keys(COACH_LINES));

export function readCoach(): CoachState {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { forced: false, seen: [] };
    const v = JSON.parse(raw) as Partial<CoachState>;
    return {
      forced: v.forced === true,
      seen: Array.isArray(v.seen) ? (v.seen.filter((t) => TIPS.has(t)) as CoachTip[]) : [],
    };
  } catch {
    return { forced: false, seen: [] };
  }
}

function write(state: CoachState): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Private mode: the lines come back next visit.
  }
}

export function markCoachSeen(tip: CoachTip): void {
  const state = readCoach();
  if (!state.seen.includes(tip)) write({ ...state, seen: [...state.seen, tip] });
}

/** The first-game preset: every line again, record or not. */
export function requestCoach(): void {
  write({ forced: true, seen: [] });
}

/** Whether `tip` shows: not yet dismissed, and the player is new (or asked). */
export function coachShows(
  tip: CoachTip | null,
  state: CoachState,
  gamesPlayed: number | null,
): boolean {
  if (tip === null || state.seen.includes(tip)) return false;
  return state.forced || gamesPlayed === 0;
}

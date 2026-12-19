/**
 * Who is at the table, for room games. Rooms tell the machine when a person's
 * connection drops and returns (`SEAT_CONNECTION`). The draft waits for every
 * person's pick, so one dropped player stalls the whole table: after a short wait
 * anyone still there may hand the empty seat to an AI **stand-in** (Scholar), and
 * the person takes it back at the start of the next turn after they return (the
 * stand-in's move in flight is never cut off).
 *
 *   away     — seat → since when (a dropped person, stand-in or not)
 *   standIns — seats an AI is playing for an absent person
 *   reclaims — stand-in seats whose person is back, handed back at the next routing
 *
 * Pure functions over the machine context; the machine applies them.
 */
import type { SevenWondersStrategyId } from "./ai/agent";

/** How long a person is gone before their seat may be handed to the AI (as Codenames, Decrypto). */
export const HANDOVER_AFTER_MS = 45_000;

/** Who plays a handed-over seat: the ladder's middle AI, reading only its own hand. */
export const STAND_IN_STRATEGY: SevenWondersStrategyId = "learned";

export interface SevenWondersPresence {
  strategies: (SevenWondersStrategyId | null)[];
  humanPlayers: number[];
  /** Absent = nobody (a context from before presence, or a test's). */
  away?: { seat: number; since: number }[];
  standIns?: number[];
  reclaims?: number[];
}

type Patch = Partial<SevenWondersPresence>;

/** The presence lists, absent ones empty. */
function lists(p: SevenWondersPresence) {
  return { away: p.away ?? [], standIns: p.standIns ?? [], reclaims: p.reclaims ?? [] };
}

const seated = (p: SevenWondersPresence, seat: number) =>
  Number.isInteger(seat) && seat >= 0 && seat < p.strategies.length;

/** A person's (or a stand-in's person's) connection dropped. AI seats have none to lose. */
export function markAway(p: SevenWondersPresence, seat: number, now: number): Patch {
  if (!seated(p, seat)) return {};
  if (!p.humanPlayers.includes(seat) && !lists(p).standIns.includes(seat)) return {};
  if (lists(p).away.some((a) => a.seat === seat)) return {};
  return {
    away: [...lists(p).away, { seat, since: now }],
    reclaims: lists(p).reclaims.filter((s) => s !== seat),
  };
}

/** The person is back: a stand-in seat is theirs again from the next turn. */
export function markBack(p: SevenWondersPresence, seat: number): Patch {
  if (!seated(p, seat)) return {};
  const away = lists(p).away.filter((a) => a.seat !== seat);
  if (!lists(p).standIns.includes(seat) || lists(p).reclaims.includes(seat)) return { away };
  return { away, reclaims: [...lists(p).reclaims, seat] };
}

/** When `seat` may be handed to the AI, or null when its person isn't away (or already is). */
export function handoverAt(p: SevenWondersPresence, seat: number): number | null {
  if (lists(p).standIns.includes(seat)) return null;
  const away = lists(p).away.find((a) => a.seat === seat);
  return away ? away.since + HANDOVER_AFTER_MS : null;
}

/** Why `sender` may not hand `seat` to the AI now, or null when they may. */
export function handOverProblem(
  p: SevenWondersPresence,
  sender: number,
  seat: number,
  now: number,
): string | null {
  if (!p.humanPlayers.includes(sender) || lists(p).away.some((a) => a.seat === sender)) {
    return "Only a player at the table can hand a seat over";
  }
  if (!seated(p, seat) || seat === sender) return "No such seat to hand over";
  const at = handoverAt(p, seat);
  if (at === null) return "That player is at the table";
  if (now < at) return "Give them a moment to come back";
  return null;
}

/** The AI plays `seat` until its person returns. */
export function handOver(p: SevenWondersPresence, seat: number): Patch {
  const strategies = p.strategies.slice();
  strategies[seat] = STAND_IN_STRATEGY;
  return {
    strategies,
    humanPlayers: p.humanPlayers.filter((s) => s !== seat),
    standIns: [...lists(p).standIns, seat],
    reclaims: lists(p).reclaims.filter((s) => s !== seat),
  };
}

/** Hand every reclaimed seat back to its person (at a turn boundary). */
export function applyReclaims(p: SevenWondersPresence): Patch {
  if (lists(p).reclaims.length === 0) return {};
  const strategies = p.strategies.slice();
  for (const seat of lists(p).reclaims) strategies[seat] = null;
  return {
    strategies,
    humanPlayers: [...new Set([...p.humanPlayers, ...lists(p).reclaims])].sort((a, b) => a - b),
    standIns: lists(p).standIns.filter((s) => !lists(p).reclaims.includes(s)),
    reclaims: [],
  };
}

// The floor: who of the AI bots speaks next in the town square.
//
// One bot at a time. A quick, deterministic judge (no model call) ranks the
// bots on what the square shows — who was just named, who is on the block,
// who hasn't spoken today — and only the winner's line is written (one model
// call, started at once in the background). Anything said in the square starts
// a new BASIS: the line being written on the old one is dropped (its call
// aborted) and the judge picks again, so no bot ever speaks to a conversation
// that has moved on.
//
// With a person in the circle, a line reaches the square only when one of them
// asks for it ("Hear Ada" — the `hear-next` action); with none (all bots, or a
// person Storyteller watching) the town talks on its own, a line every few
// seconds, paced for reading.

import { STORYTELLER_SEAT } from "../../manifest.ts";
import type { BotcOnline, RoomSeat } from "../state.ts";

/** A bot's floor lines per day when people set the pace — only a guard. */
export const FLOOR_LINES_PER_DAY = 6;
/** …and when nobody in the circle reads the square (it costs money). */
export const FLOOR_LINES_PER_DAY_UNWATCHED = 2;
/**
 * A runaway guard on a bot's whispers (started or answered) per day, against two
 * bots looping model calls all day — a cost cap, not a rule: how much to whisper
 * (and the public ticker's cost) is the AI's call, never the engine's.
 */
export const WHISPERS_PER_DAY_GUARD = 20;

/** The newest town-square message's id: anything said there starts a new basis. */
export function floorBasis(game: BotcOnline): number {
  return game.chat.at(-1)?.id ?? 0;
}

export function floorKey(day: number, basis: number, seat: RoomSeat): string {
  return `floor:${day}:${basis}:${seat}`;
}

/** The people sitting in the circle (not bots, not the Storyteller's chair). */
export function peopleInCircle(game: BotcOnline, bots: readonly RoomSeat[]): RoomSeat[] {
  return game.names.flatMap((_, seat) =>
    seat !== STORYTELLER_SEAT && !bots.includes(seat) ? [seat] : [],
  );
}

/** How long a line takes to read before the next one may follow (unwatched towns). */
export function readingMs(text: string): number {
  return Math.min(10_000, 2_500 + 45 * text.length);
}

/** When today began (the public day's `since`), or null at night and before the first day. */
export function dawnOf(game: Pick<BotcOnline, "day">): number | null {
  return game.day.since ?? null;
}

/** Does `text` name `name` as a word (any script, any case)? */
export function names(text: string, name: string): boolean {
  if (!name) return false;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${escaped}([^\\p{L}]|$)`, "iu").test(text);
}

/** What the judge weighs for one bot. */
export interface SpeakerFacts {
  readonly seat: RoomSeat;
  readonly alive: boolean;
  /** Square lines it said today. */
  readonly linesToday: number;
  /** Named in a square line since its own last line — by a person, by a bot. */
  readonly namedByPerson: boolean;
  readonly namedByBot: boolean;
  /** It was told something (an information role) since its own last square line. */
  readonly holdsInfo: boolean;
  /** Its part in the defence now running, if any. */
  readonly defence: "nominee" | "nominator" | null;
  /** It said the newest square line (no one speaks twice running). */
  readonly spokeLast: boolean;
  /** It already passed on this basis. */
  readonly passed: boolean;
  readonly cap: number;
}

/** Its claim to the floor, or null when it may not have it now. */
export function speakerScore(f: SpeakerFacts, jitter: number): number | null {
  if (f.spokeLast || f.passed || f.linesToday >= f.cap) return null;
  let score = jitter * 20;
  if (f.namedByPerson) score += 100;
  else if (f.namedByBot) score += 40;
  if (f.defence === "nominee") score += 80;
  if (f.defence === "nominator") score += 30;
  if (f.linesToday === 0) score += 30;
  // Fresh information is what the town needs to hear; the dead mostly listen.
  if (f.holdsInfo) score += 45;
  if (!f.alive) score -= 60;
  score -= 10 * f.linesToday;
  return score;
}

/** The bots in the order they get the floor (best first); those who may not speak are left out. */
export function rankSpeakers(
  facts: readonly SpeakerFacts[],
  jitter: (seat: RoomSeat) => number,
): RoomSeat[] {
  return facts
    .flatMap((f) => {
      const s = speakerScore(f, jitter(f.seat));
      return s === null ? [] : [{ seat: f.seat, s }];
    })
    .sort((a, b) => b.s - a.s || a.seat - b.seat)
    .map((x) => x.seat);
}

/** The square's facts about one bot, from the game (all public: the square, the vote, its life). */
export function speakerFacts(
  game: BotcOnline,
  seat: RoomSeat,
  opts: {
    readonly people: readonly RoomSeat[];
    /** When it was last told something (not its evil team), or null. */
    readonly infoAt: number | null;
    readonly passed: boolean;
    readonly cap: number;
  },
): SpeakerFacts {
  const dawn = dawnOf(game) ?? 0;
  const today = game.chat.filter((m) => m.at >= dawn);
  const mine = today.filter((m) => m.from === seat);
  const lastMine = mine.at(-1)?.id ?? -1;
  const name = game.names[seat] ?? "";
  const since = today.filter((m) => m.id > lastMine && m.from !== seat && names(m.text, name));
  const vote = game.day.vote;
  const defending = vote && vote.status === "open";
  return {
    seat,
    alive: game.publicLife[seat] !== false,
    linesToday: mine.length,
    namedByPerson: since.some((m) => opts.people.includes(m.from)),
    namedByBot: since.some((m) => !opts.people.includes(m.from)),
    holdsInfo: opts.infoAt !== null && opts.infoAt > (mine.at(-1)?.at ?? -Infinity),
    defence: defending
      ? vote.nominee === seat
        ? "nominee"
        : vote.nominator === seat
          ? "nominator"
          : null
      : null,
    spokeLast: game.chat.at(-1)?.from === seat,
    passed: opts.passed,
    cap: opts.cap,
  };
}

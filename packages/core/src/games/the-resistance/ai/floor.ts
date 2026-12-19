// The floor: which AI operative speaks next at the table.
//
// One bot at a time. A deterministic judge (no model call) ranks the bots on
// what the table shows — who was just named, who leads, who is on the team,
// who hasn't spoken this round, who is outspoken by temperament — and only the winner's line is written. With
// a person at the table a line is said only when they ask ("Hear Ada", the
// `hear-next` action); a table of bots talks on its own a few lines per
// discussion (`ResistanceTuning`). The only cap is a cost guard.

import { createRng } from "../../../lib/rng";
import type { ResistanceRecord } from "../record";
import { type Temperament, temperamentsOf } from "./temperament";

/** A runaway guard on one bot's lines per round — a cost cap, not a rule. */
export const LINES_PER_ROUND_GUARD = 12;

/** Does `text` name `name` as a word (any script, any case)? */
export function names(text: string, name: string): boolean {
  if (!name) return false;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${escaped}([^\\p{L}]|$)`, "iu").test(text);
}

export interface SpeakerFacts {
  readonly seat: number;
  readonly linesThisRound: number;
  readonly namedByPerson: boolean;
  readonly namedByBot: boolean;
  readonly leader: boolean;
  readonly onTeam: boolean;
  /** Just revealed, accused or blamed. */
  readonly inTheSpotlight: boolean;
  readonly spokeLast: boolean;
  readonly voice?: Temperament["voice"];
}

/** Its claim to the floor, or null when it may not have it now. */
export function speakerScore(f: SpeakerFacts, jitter: number): number | null {
  if (f.spokeLast || f.linesThisRound >= LINES_PER_ROUND_GUARD) return null;
  let score = jitter * 20;
  if (f.namedByPerson) score += 100;
  else if (f.namedByBot) score += 40;
  if (f.inTheSpotlight) score += 80;
  if (f.leader) score += 60;
  if (f.onTeam) score += 40;
  if (f.linesThisRound === 0) score += 30;
  if (f.voice === "loud") score += 20;
  if (f.voice === "quiet") score -= 20;
  score -= 15 * f.linesThisRound;
  return score;
}

/** The table's facts about each bot (all public: the talk, the record). */
export function speakerFacts(
  record: ResistanceRecord,
  bots: readonly number[],
  people: readonly number[],
  leader: number,
): SpeakerFacts[] {
  const round = Math.max(0, record.rounds.length - 1);
  const talk = record.talk ?? [];
  const thisRound = talk.filter((t) => t.round === round);
  const team = record.rounds.at(-1)?.proposals.at(-1)?.team ?? [];
  const events = record.rounds.at(-1)?.events ?? [];
  const lastEvent = events.at(-1);
  const spotlit = new Set<number>();
  if (lastEvent?.type === "accusation") spotlit.add(lastEvent.target).add(lastEvent.hunter);
  if (lastEvent?.type === "blame") spotlit.add(lastEvent.target).add(lastEvent.seat);
  if (lastEvent?.type === "assassination") spotlit.add(lastEvent.target);
  return bots.map((seat) => {
    const name = record.names?.[seat] ?? "";
    const mine = thisRound.filter((t) => t.seat === seat);
    let lastMineIndex = -1;
    talk.forEach((t, i) => {
      if (t.seat === seat) lastMineIndex = i;
    });
    const since = talk
      .slice(lastMineIndex + 1)
      .filter((t) => t.seat !== seat && names(t.text, name));
    return {
      seat,
      linesThisRound: mine.length,
      namedByPerson: since.some((t) => people.includes(t.seat)),
      namedByBot: since.some((t) => !people.includes(t.seat)),
      leader: seat === leader,
      onTeam: team.includes(seat),
      inTheSpotlight: spotlit.has(seat),
      spokeLast: talk.at(-1)?.seat === seat,
    };
  });
}

/** The next speaker (deterministic per table state), or null when none may speak. */
export function nextSpeaker(
  record: ResistanceRecord,
  bots: readonly number[],
  people: readonly number[],
  leader: number,
  seed: number,
  temper = true,
): number | null {
  const talk = record.talk ?? [];
  const rng = createRng(seed * 7919 + talk.length * 31 + record.rounds.length);
  const tempers = temper ? temperamentsOf(record.playerCount, seed) : [];
  const jitter = new Map(bots.map((s) => [s, rng()]));
  const ranked = speakerFacts(record, bots, people, leader)
    .flatMap((f) => {
      const s = speakerScore({ ...f, voice: tempers[f.seat]?.voice }, jitter.get(f.seat) ?? 0);
      return s === null ? [] : [{ seat: f.seat, s }];
    })
    .sort((a, b) => b.s - a.s || a.seat - b.seat);
  return ranked[0]?.seat ?? null;
}

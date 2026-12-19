// What a finished game says about how evil played — for the bench
// (server/scripts/botc-bench.ts), which compares arms on the same seeds.
// Pure, from the game alone.

import { CHARACTERS } from "../../characters.ts";
import { isEvilPlayer } from "../../companion.ts";
import type { BotcOnline, RoomSeat } from "../state.ts";
import { names as namesWord } from "./floor.ts";

export interface DemonDeath {
  /** The day it happened on (1 = the first day); a night death counts for the day before. */
  readonly day: number;
  /** How: executed by the town, shot by a Slayer, or anything else (a night death: the Imp's star-pass). */
  readonly cause: "execution" | "slayer" | "other";
  /** Milliseconds into that day (from its dawn). */
  readonly msIntoDay: number;
}

export interface EvilMetrics {
  /** The first Demon's death, or null when no Demon died. */
  readonly demonDeath: DemonDeath | null;
  /** Whispers between players (the Storyteller left out) — what the ticker shows everyone. */
  readonly whispers: number;
  /** …of them between two evil players. */
  readonly evilPairWhispers: number;
}

/** Each day's dawn (epoch ms), oldest first. */
function dawns(game: BotcOnline): number[] {
  return game.timeline
    .filter((t) => t.kind === "phase" && !t.retracted && / dawns\.$/.test(t.text))
    .map((t) => t.at);
}

export function evilMetrics(game: BotcOnline): EvilMetrics {
  const players = game.companion?.players ?? [];
  const roomOf = (chair: number): RoomSeat | undefined => players[chair]?.roomSeat;
  const demons = new Set(
    players.flatMap((p) =>
      CHARACTERS[p.character].type === "demon" && p.roomSeat !== undefined ? [p.roomSeat] : [],
    ),
  );
  const evil = new Set(
    players.flatMap((p) => (isEvilPlayer(p) && p.roomSeat !== undefined ? [p.roomSeat] : [])),
  );

  // Every way a Demon can have died, with when.
  const deaths: { seat: RoomSeat; at: number; cause: DemonDeath["cause"] }[] = [];
  for (const t of game.timeline) {
    if (t.retracted) continue;
    for (const seat of demons) {
      const name = game.names[seat];
      if (!name) continue;
      if (t.kind === "execution" && t.text.startsWith(`${name} is executed`)) {
        deaths.push({ seat, at: t.at, cause: "execution" });
      } else if (t.kind === "death" && namesWord(t.text, name)) {
        deaths.push({ seat, at: t.at, cause: "other" });
      }
    }
  }
  for (const l of game.log) {
    const a = l.action as {
      kind?: string;
      action?: { type?: string; target?: number; dies?: boolean };
    };
    if (a.kind !== "grimoire" || a.action?.type !== "recordSlayerShot" || !a.action.dies) continue;
    const seat = a.action.target !== undefined ? roomOf(a.action.target) : undefined;
    if (seat !== undefined && demons.has(seat)) deaths.push({ seat, at: l.at, cause: "slayer" });
  }
  // A shot or an execution is also announced as a death a moment later: the
  // earliest record of a seat's death says how it happened.
  deaths.sort((a, b) => a.at - b.at || rank(a.cause) - rank(b.cause));
  const first = deaths[0];
  const days = dawns(game);
  const demonDeath = first
    ? (() => {
        const day = days.filter((d) => d <= first.at).length;
        return {
          day,
          cause: first.cause,
          msIntoDay: first.at - (days[day - 1] ?? first.at),
        };
      })()
    : null;

  const between = game.whispers.filter((w) => w.to !== 0 && w.from !== 0);
  return {
    demonDeath,
    whispers: between.length,
    evilPairWhispers: between.filter((w) => evil.has(w.from) && evil.has(w.to)).length,
  };
}

/** At the same moment, the specific cause beats the bare death notice. */
function rank(cause: DemonDeath["cause"]): number {
  return cause === "other" ? 1 : 0;
}

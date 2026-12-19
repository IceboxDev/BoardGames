// The operatives' names: each bot takes one, a portrait goes with it
// (`operative-<name>` in ART-PROMPTS.md). A person keeps their own name.

import { createRng, shuffle } from "../../../lib/rng";
import type { StartSeat } from "../../../machines/seats";

export const OPERATIVE_NAMES = [
  "Vera",
  "Milo",
  "Juno",
  "Tomas",
  "Ines",
  "Kasper",
  "Noor",
  "Felix",
  "Lena",
  "Rafael",
  "Odile",
  "Bram",
  "Zara",
  "Emil",
  "Sasha",
  "Hugo",
  "Mira",
  "Dario",
] as const;

/**
 * Everyone's name at the table. A person keeps theirs (the server fills a
 * solo player's from their account); a nameless person is "You" at a solo
 * table, "Player N" in a room. Bots draw operative names by the seed, never
 * one a person already has.
 */
export function seatNamesOf(seats: readonly StartSeat[], seed: number): string[] {
  const solo = seats.some((s) => s.kind === "ai");
  const people = seats.map((s, i) =>
    s.kind === "ai"
      ? null
      : s.name?.trim()
        ? s.name.trim().slice(0, 24)
        : solo
          ? "You"
          : `Player ${i + 1}`,
  );
  const taken = new Set(people.flatMap((p) => (p ? [p.toLowerCase()] : [])));
  const pool = shuffle(
    OPERATIVE_NAMES.filter((n) => !taken.has(n.toLowerCase())),
    createRng(seed ^ 0x5eed),
  );
  let next = 0;
  return people.map((p) => p ?? pool[next++] ?? `Operative ${next}`);
}

/** The portrait id for a bot's name (`operative-vera`), or null for a person. */
export function portraitOf(name: string): string | null {
  const hit = OPERATIVE_NAMES.find((n) => n === name);
  return hit ? `operative-${hit.toLowerCase()}` : null;
}

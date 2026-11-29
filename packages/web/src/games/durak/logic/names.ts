import type { DurakPlayerView } from "@boardgames/core/games/durak/types";

/**
 * One short name per seat: "You" for the viewer, the room's / AI's name for
 * the rest. Identical names (three Sharks) get a number — "Shark 2" — so the
 * log and the table never mean two players by one word.
 */
export function seatLabels(view: DurakPlayerView, names: readonly (string | null)[]): string[] {
  const raw = view.players.map((p, i) => {
    if (i === view.me) return "You";
    // The plate marks an AI seat itself; its name needn't say "(AI)".
    const name = names[i]?.replace(/\s*\(AI\)$/, "").trim();
    return name && name !== "You" ? name : p.type === "ai" ? "AI" : `Player ${i + 1}`;
  });
  const total = new Map<string, number>();
  for (const n of raw) total.set(n, (total.get(n) ?? 0) + 1);
  const seen = new Map<string, number>();
  return raw.map((n, i) => {
    if (i === view.me || (total.get(n) ?? 0) < 2) return n;
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    return `${n} ${k}`;
  });
}

/** "you" in the middle of a sentence, the name otherwise. */
export function inSentence(label: string): string {
  return label === "You" ? "you" : label;
}

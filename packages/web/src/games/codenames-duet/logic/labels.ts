// Who is who at a Duet table: each side's name, the AI partner's, and the
// letter a side's bystander badge carries.

export const SIDE_NAMES = ["Agent A", "Agent B"] as const;

/** What an AI seat is called: Duet has one partner, its tier shown beside it. */
export const AI_PARTNER = "AI partner";

export function sideLabel(seat: number, names: readonly (string | null)[]): string {
  return names[seat] ?? SIDE_NAMES[seat] ?? "Spectator";
}

/**
 * The letter on a card a side has already seen as a bystander: the initial of
 * that side's name, or A / B when both names share one (or there are none).
 */
export function sideInitial(seat: number, names: readonly (string | null)[]): string {
  const initial = (s: number) => sideLabel(s, names).trim().charAt(0).toUpperCase();
  return initial(0) !== initial(1) ? initial(seat) : (SIDE_NAMES[seat]?.slice(-1) ?? "?");
}

/** Each seat's name in a Duet game: a person's own, an AI seat the AI partner. */
export function duetSeatNames(
  seats: readonly { kind: "human" | "ai"; name: string | null }[],
): (string | null)[] {
  return seats.map((s) => (s.kind === "ai" ? AI_PARTNER : s.name));
}

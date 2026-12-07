import { guessableCards, guesserOf, judgedSide } from "./rules";
import type { DuetKeyEntry, DuetState, Side } from "./types";

// ---------------------------------------------------------------------------
// What a guesser's own side of the key says about the partner's side.
//
// In Duet each player sees their own side of the key — the guesser too. The
// two sides are not independent (RULES.md, "Across both sides"): of the 9
// cards that are my agents, 3 are agents on my partner's side and 1 is their
// assassin; of my 13 bystanders, 5 are their agents and 1 their assassin; of
// my 3 assassins, 1 is their agent and 1 their assassin. So a word that is an
// assassin on MY side is a 1-in-3 assassin for the clue I am guessing, and a
// word that is only a bystander for me is likelier to be their agent than one
// that is my own agent.
//
// What the game has shown since narrows it further: every guess judged
// against the partner's side revealed that card's entry there. Within one of
// my groups the cards still unknown on the partner's side are exchangeable
// (the key is dealt at random), so the chance for each is the group's
// remaining count over its unknown cards — exact before the clue is read.
// ---------------------------------------------------------------------------

/** How many cards hold each (mine, theirs) pair — the same from either side. */
const MAKEUP: Record<DuetKeyEntry, Record<DuetKeyEntry, number>> = {
  agent: { agent: 3, bystander: 5, assassin: 1 },
  bystander: { agent: 5, bystander: 7, assassin: 1 },
  assassin: { agent: 1, bystander: 1, assassin: 1 },
};

export interface KeyOdds {
  card: number;
  /** The card on the guesser's own side of the key. */
  mine: DuetKeyEntry;
  /** Chance it is an agent on the side the guess is judged against. */
  agent: number;
  /** Chance it is the assassin there. */
  assassin: number;
}

/** What each guess so far revealed about `side`'s entries. */
function revealedOn(state: DuetState, side: Side): Map<number, DuetKeyEntry> {
  const out = new Map<number, DuetKeyEntry>();
  for (const turn of state.turns)
    for (const g of turn.guesses) if (g.by !== side) out.set(g.card, g.result);
  for (const [card, shown] of state.bystanders[side].entries())
    if (shown) out.set(card, "bystander");
  return out;
}

/** The current guesser's odds for every card it may touch; empty when no one is guessing. */
export function duetKeyOdds(state: DuetState): KeyOdds[] {
  const cards = guessableCards(state, guesserOf(state));
  if (cards.length === 0) return [];
  const mine = guesserOf(state);
  const theirs = judgedSide(state);
  const revealed = revealedOn(state, theirs);
  const entryOf = (card: number, side: Side): DuetKeyEntry =>
    state.key[card]?.[side] ?? "bystander";

  const odds = new Map<DuetKeyEntry, { agent: number; assassin: number }>();
  for (const group of ["agent", "bystander", "assassin"] as const) {
    const left = { ...MAKEUP[group] };
    let unknown = 0;
    state.key.forEach((_, card) => {
      if (entryOf(card, mine) !== group) return;
      const shown = revealed.get(card);
      if (shown) left[shown] -= 1;
      else unknown += 1;
    });
    odds.set(
      group,
      unknown > 0
        ? {
            agent: Math.max(0, left.agent) / unknown,
            assassin: Math.max(0, left.assassin) / unknown,
          }
        : { agent: 0, assassin: 0 },
    );
  }
  return cards.map((card) => {
    const group = entryOf(card, mine);
    const o = odds.get(group) ?? { agent: 0, assassin: 0 };
    return { card, mine: group, agent: o.agent, assassin: o.assassin };
  });
}

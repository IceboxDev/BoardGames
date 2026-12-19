/**
 * Advice on the module decisions: whom to investigate, accuse, assassinate or
 * hand a token to, whose card to switch or set aside. Read from the seat's
 * own view and its spy odds (`suspicion`), for the Coach and for the
 * model-free stand-in. Votes, teams and mission cards have their own pricing
 * (`recommend.ts`).
 */

import type { ResistanceRecord } from "../record";
import { passed } from "../rules";
import type { ResistanceAction, ResistancePlayerView } from "../types";

export interface Advice {
  action: ResistanceAction;
  /** One sentence on why. `names` resolves seats. */
  why: string;
}

/**
 * P(Commander) over the seats that aren't known spies, from how each voted
 * and led. The Commander alone among the Resistance knows the spies, so it
 * approves clean teams and turns down dirty ones more often than chance; the
 * likelihoods are a judgement, not fitted: 0.7 / 0.3 for a vote, 0.8 / 0.4
 * for leading a clean team.
 */
export function commanderOdds(record: ResistanceRecord, spies: readonly number[]): number[] {
  const log: number[] = Array.from({ length: record.playerCount }, (_, s) =>
    spies.includes(s) ? -1e9 : 0,
  );
  const add = (seat: number, x: number) => {
    log[seat] = (log[seat] ?? 0) + x;
  };
  for (const round of record.rounds) {
    for (const p of round.proposals) {
      const clean = !p.team.some((s) => spies.includes(s));
      add(p.leader, Math.log(clean ? 0.8 / 0.6 : 0.2 / 0.4));
      p.votes?.forEach((yes, s) => {
        // The fifth team is approved by anyone on the Resistance's side.
        if (s === p.leader || (round.proposals.length === 5 && passed(p, record.playerCount)))
          return;
        add(s, Math.log(yes === clean ? 0.7 / 0.5 : 0.3 / 0.5));
      });
    }
  }
  const top = Math.max(...log);
  const raw = log.map((x) => Math.exp(x - top));
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((x) => x / sum);
}

/** The best of `targets` by `score` (first one on a tie). */
function best(targets: readonly number[], score: (seat: number) => number): number | null {
  let top: number | null = null;
  for (const t of targets) if (top === null || score(t) > score(top)) top = t;
  return top;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;

/** The Coach's pick among the legal moves, or null when it has no grounds for one. */
export function adviseDecision(
  view: ResistancePlayerView,
  legal: readonly ResistanceAction[],
  pSpy: readonly number[],
  name: (seat: number) => string,
): Advice | null {
  const kind = view.step.kind;
  const spy = view.role === "spy";
  const odds = (s: number) => pSpy[s] ?? 0;
  const aimed = legal.flatMap((action) => {
    const seat = "target" in action ? action.target : "seat" in action ? action.seat : undefined;
    return typeof seat === "number" ? [{ action, seat }] : [];
  });
  const seats = aimed.map((a) => a.seat);
  const aim = (seat: number | null, why: (seat: number) => string): Advice | null => {
    const hit = aimed.find((a) => a.seat === seat);
    return hit && seat !== null ? { action: hit.action, why: why(seat) } : null;
  };
  const others = seats.filter((s) => !view.knownSpies.includes(s));
  const none = legal.find((a) => "target" in a && a.target === null);

  switch (kind) {
    case "assassinate": {
      const p = commanderOdds(view.record, view.knownSpies);
      return aim(
        best(others, (s) => p[s] ?? 0),
        (s) =>
          `${name(s)}'s votes and teams fit someone who knew the spies best (${pct(p[s] ?? 0)}).`,
      );
    }
    case "trapper":
      // A spy leader hides the card that would give a spy away.
      return spy
        ? aim(
            best(others, (s) => -odds(s)),
            (s) => `Setting aside ${name(s)}'s card keeps any Fail in the count.`,
          )
        : aim(
            best(seats, odds),
            (s) => `${name(s)} is the likeliest spy on the team (${pct(odds(s))}).`,
          );
    case "sergeant": {
      if (spy) return null;
      const t = best(seats, odds);
      // Switching helps only when the card is more likely a Fail than not.
      if (t !== null && odds(t) >= 0.75)
        return aim(
          t,
          (s) => `${name(s)} is ${pct(odds(s))} likely a spy: a switch turns a Fail around.`,
        );
      return none
        ? {
            action: none,
            why: "Nobody is suspect enough: a switch would more likely spoil a Success.",
          }
        : null;
    }
    case "investigate":
    case "accuse":
    case "early-accuse": {
      if (spy) return null;
      const t = best(seats, odds);
      if (kind !== "investigate" && none && (t === null || odds(t) < 0.75))
        return { action: none, why: "No one is suspect enough yet to spend an accusation on." };
      return aim(t, (s) => `${name(s)} is the likeliest spy (${pct(odds(s))}).`);
    }
    case "inquire":
      if (spy) return null;
      // The look that settles the most: the seat nearest to even odds.
      return aim(
        best(seats, (s) => -Math.abs(odds(s) - 0.5)),
        (s) => `${name(s)} is the seat you know least about (${pct(odds(s))} spy).`,
      );
    case "assign":
      if (spy) return null;
      return view.step.kind === "assign" && view.step.token === "watch"
        ? aim(
            best(seats, odds),
            (s) => `${name(s)} is the seat most worth watching (${pct(odds(s))}).`,
          )
        : aim(
            best(seats, (s) => -odds(s)),
            (s) => `${name(s)} is the seat you can trust most (${pct(odds(s))} spy).`,
          );
    default:
      return null;
  }
}

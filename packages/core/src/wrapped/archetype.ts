// The member's player personality: every archetype scores the member's
// metrics 0–1 (how strongly they fit it), the best fit wins, ties go to the
// earlier entry. Deterministic, so a rebuilt draft never reshuffles anyone.

import type { MemberMetrics } from "./metrics.ts";

export type Archetype = {
  id: string;
  name: string;
  tagline: string;
  /** How strongly the member fits, 0–1. */
  fit: (m: MemberMetrics) => number;
  reasons: (m: MemberMetrics) => string[];
};

const clamp = (x: number) => Math.max(0, Math.min(1, x));

function lateShare(m: MemberMetrics): number {
  const total = m.hours.reduce((s, v) => s + v, 0);
  if (total < 30) return 0;
  return (
    m.hours
      .slice(22)
      .concat(m.hours.slice(0, 4))
      .reduce((s, v) => s + v, 0) / total
  );
}

export const ARCHETYPES: readonly Archetype[] = [
  {
    id: "giant-slayer",
    name: "The Giant Slayer",
    tagline: "Nobody gave you a chance. You took it anyway.",
    fit: (m) =>
      m.upset ? clamp((0.35 - m.upset.chance) / 0.25) * 0.9 + (m.giantSlayer ? 0.1 : 0) : 0,
    reasons: (m) => [
      m.upset ? `Won at ${Math.max(1, Math.round(m.upset.chance * 100))} % odds` : "",
      m.giantSlayer ? `Ahead of the top-rated player ${m.giantSlayer.ahead}×` : "",
    ],
  },
  {
    id: "strategist",
    name: "The Strategist",
    tagline: "Heavy games, sharp plans, and a habit of winning them.",
    fit: (m) =>
      m.winRate !== null && m.wins + m.losses >= 8
        ? clamp((m.winRate - 0.3) / 0.3) * 0.7 +
          clamp(((m.heaviest?.weight ?? 0) - 2.5) / 1.5) * 0.3
        : 0,
    reasons: (m) => [
      m.winRate !== null ? `${Math.round(m.winRate * 100)} % of decided games won` : "",
      m.heaviest ? `Played games up to ${m.heaviest.weight.toFixed(1)} / 5 weight` : "",
    ],
  },
  {
    id: "teacher",
    name: "The Teacher",
    tagline: "Every group needs someone who reads the rulebook. You read all of them.",
    fit: (m) => (m.votes >= 6 ? clamp((m.teach / m.votes - 0.15) / 0.3) : 0),
    reasons: (m) => [
      `Offered to teach ${m.teach} games`,
      `${m.distinctVoted} different games voted for`,
    ],
  },
  {
    id: "explorer",
    name: "The Explorer",
    tagline: "A new box on the table? You're already sitting down.",
    fit: (m) => clamp((m.newToMe.length - 3) / 9) * 0.8 + clamp((m.learn - 1) / 6) * 0.2,
    reasons: (m) => [
      `${m.newToMe.length} games learned`,
      m.learn ? `${m.learn} "learn" votes` : "",
    ],
  },
  {
    id: "host",
    name: "The Host",
    tagline: "The kettle's on, the table's cleared, the night is yours.",
    fit: (m) => clamp((m.nightsHosted - 1) / 5),
    reasons: (m) => [`Hosted ${m.nightsHosted} nights`, `${m.peopleHosted} people at your table`],
  },
  {
    id: "iron-regular",
    name: "The Iron Regular",
    tagline: "If there's a game night, you're at it.",
    fit: (m) => (m.nightsHeld >= 6 ? clamp((m.attendancePct - 0.6) / 0.35) : 0),
    reasons: (m) => [
      `${m.nightsAttended} of ${m.nightsHeld} nights`,
      m.nightStreak >= 3 ? `${m.nightStreak} nights in a row` : "",
    ],
  },
  {
    id: "loyalist",
    name: "The Loyalist",
    tagline: "You found your game. Why would you play anything else?",
    fit: (m) =>
      m.matches >= 8 && m.topGames[0] ? clamp((m.topGames[0].count / m.matches - 0.25) / 0.3) : 0,
    reasons: (m) => [m.topGames[0] ? `${m.topGames[0].count} plays of one game` : ""],
  },
  {
    id: "scholar",
    name: "The Scholar",
    tagline: "Board games by night, flashcards by day.",
    fit: (m) => clamp((m.trainerReviews - 200) / 1200),
    reasons: (m) => [
      `${m.trainerReviews} trainer answers`,
      m.trainerStreak >= 5 ? `${m.trainerStreak}-day streak` : "",
    ],
  },
  {
    id: "night-owl",
    name: "The Night Owl",
    tagline: "The calendar fills up while everyone else is asleep.",
    fit: (m) => clamp((lateShare(m) - 0.2) / 0.25),
    reasons: (m) => [`${Math.round(lateShare(m) * 100)} % of your visits after 22:00`],
  },
  {
    id: "social-butterfly",
    name: "The Social Butterfly",
    tagline: "Every table, every face, every night.",
    fit: (m) => clamp((m.tablemates - 6) / 10),
    reasons: (m) => [`Played with ${m.tablemates} different people`],
  },
  {
    id: "co-op-hero",
    name: "The Co-op Hero",
    tagline: "Why beat your friends when you can beat the game together?",
    fit: (m) => (m.matches >= 5 ? clamp((m.coopPlays / Math.max(1, m.matches) - 0.35) / 0.35) : 0),
    reasons: (m) => [
      `${m.coopPlays} co-op games`,
      m.coopDecided ? `${m.coopWins} of ${m.coopDecided} won` : "",
    ],
  },
  {
    id: "planner",
    name: "The Planner",
    tagline: "Your calendar is always up to date — and when you say yes, you're there.",
    // A planner keeps their calendar current (many saves, corrections when
    // plans change) and keeps their word. One far-ahead fill-in isn't planning.
    fit: (m) => {
      if (m.calendarDays < 6) return 0;
      const reliability = m.rsvpYes >= 3 ? m.rsvpYesKept / m.rsvpYes : null;
      // Taking a yes back in time is planning too; only no-shows rule it out.
      if (reliability !== null && reliability < 0.85) return 0;
      return (
        clamp((m.calendarDays - 6) / 18) * 0.6 +
        clamp(m.calendarCorrections / 15) * 0.2 +
        (reliability ?? 0.5) * 0.2
      );
    },
    reasons: (m) => [
      `Updated your calendar on ${m.calendarDays} days`,
      m.rsvpYes >= 3 ? `Kept ${m.rsvpYesKept} of ${m.rsvpYes} yeses` : "",
      m.calendarCorrections >= 3 ? `${m.calendarCorrections} days corrected` : "",
    ],
  },
  {
    id: "online-warrior",
    name: "The Online Warrior",
    tagline: "When there's no table, there's always a server.",
    fit: (m) => clamp((m.onlineGames - 10) / 50),
    reasons: (m) => [
      `${m.onlineGames} online games`,
      m.hardestAiBeaten ? `Beat ${m.hardestAiBeaten.label}` : "",
    ],
  },
];

const FALLBACK: Archetype = {
  id: "wildcard",
  name: "The Wildcard",
  tagline: "Impossible to pin down — and that's exactly the point.",
  fit: () => 0,
  reasons: (m) => [
    m.matches ? `${m.matches} games played` : "",
    m.nightsAttended ? `${m.nightsAttended} nights` : "",
  ],
};

export type AssignedArchetype = Archetype & { reasonList: string[] };

function withReasons(a: Archetype, m: MemberMetrics): AssignedArchetype {
  return {
    ...a,
    reasonList: a
      .reasons(m)
      .filter((r) => r.length > 0)
      .slice(0, 3),
  };
}

/** The member's best fit on its own (no group context). */
export function archetypeFor(m: MemberMetrics): AssignedArchetype {
  let best = FALLBACK;
  let bestFit = MIN_FIT;
  for (const a of ARCHETYPES) {
    const f = a.fit(m);
    if (f > bestFit) {
      best = a;
      bestFit = f;
    }
  }
  return withReasons(best, m);
}

const MIN_FIT = 0.25;

/**
 * Everyone's archetype, chosen for what makes each member DISTINCT: a fit is
 * weighed by where the member stands among the group on that archetype (the
 * top fit counts in full, a fit half the group shares counts half), and no
 * archetype goes to more than a sixth of the group — the strongest claims
 * are settled first, the rest take their next best.
 */
export function assignArchetypes(
  members: readonly MemberMetrics[],
): Record<string, AssignedArchetype> {
  const n = members.length;
  const cap = Math.max(1, Math.ceil(n / 6));
  const raw = ARCHETYPES.map((a) => members.map((m) => a.fit(m)));
  const claims: { member: number; archetype: number; score: number; fit: number }[] = [];
  members.forEach((_, mi) => {
    ARCHETYPES.forEach((_, ai) => {
      const fit = raw[ai][mi];
      if (fit <= MIN_FIT) return;
      const below = raw[ai].filter((f) => f < fit).length;
      claims.push({ member: mi, archetype: ai, fit, score: fit * ((below + 1) / n) });
    });
  });
  claims.sort(
    (a, b) =>
      b.score - a.score ||
      b.fit - a.fit ||
      a.archetype - b.archetype ||
      (members[a.member].userId < members[b.member].userId ? -1 : 1),
  );
  const taken = new Map<number, number>();
  const chosen = new Map<number, number>();
  for (const c of claims) {
    if (chosen.has(c.member)) continue;
    if ((taken.get(c.archetype) ?? 0) >= cap) continue;
    chosen.set(c.member, c.archetype);
    taken.set(c.archetype, (taken.get(c.archetype) ?? 0) + 1);
  }
  const out: Record<string, AssignedArchetype> = {};
  members.forEach((m, mi) => {
    const ai = chosen.get(mi);
    out[m.userId] = withReasons(ai === undefined ? FALLBACK : ARCHETYPES[ai], m);
  });
  return out;
}

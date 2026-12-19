// The group's awards: one winner per award, each won on a number that clears a
// minimum (nobody is "Host of the Year" for hosting once). Awards are handed
// out in priority order and a member holds at most two, so the honours spread
// round the table instead of piling onto the most active player.

import { formatNumber, minutesLabel, percent, plural } from "./facts.ts";
import type { MemberMetrics } from "./metrics.ts";

export type AwardDef = {
  id: string;
  name: string;
  /** One line under the name, about a winner who topped the field outright. */
  blurb: string;
  /**
   * The line for a winner who did NOT top it — tied, or handed the award
   * because the two-award cap passed over the people ahead. It must hold for
   * anyone who clears `min`: never "most", "best", "first" or "than anyone".
   */
  runnerBlurb: string;
  /** The number the award is won on; null = not in the running. */
  value: (m: MemberMetrics) => number | null;
  /** Higher wins unless false. */
  higherIsBetter?: boolean;
  /** The minimum value to be in the running. */
  min: number;
  label: (m: MemberMetrics) => string;
};

/** "good, evil and alone" */
function listOf(words: readonly string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

export const AWARDS: readonly AwardDef[] = [
  {
    id: "iron-regular",
    name: "Iron Regular",
    blurb: "Came to more game nights than anyone.",
    runnerBlurb: "A regular at the game nights all year.",
    value: (m) => m.nightsAttended,
    min: 3,
    label: (m) => plural(m.nightsAttended, "night", "nights") + " at the table",
  },
  {
    id: "champion",
    name: "Champion",
    blurb: "Won more games than anyone else.",
    runnerBlurb: "Won game after game.",
    value: (m) => m.wins,
    min: 3,
    label: (m) => plural(m.wins, "game won", "games won"),
  },
  {
    id: "host",
    name: "Host of the Year",
    blurb: "Opened their home to the table most often.",
    runnerBlurb: "Kept their home open to the table.",
    value: (m) => m.nightsHosted,
    min: 2,
    label: (m) => plural(m.nightsHosted, "night hosted", "nights hosted"),
  },
  {
    id: "speed-voter",
    name: "Fastest Finger",
    blurb: "First to vote once a night opened.",
    runnerBlurb: "Quick to vote once a night opened.",
    value: (m) => m.voteDelayMedianMin,
    higherIsBetter: false,
    min: 0,
    label: (m) => `votes within ${minutesLabel(m.voteDelayMedianMin ?? 0)}`,
  },
  {
    id: "giant-slayer",
    name: "Giant Slayer",
    blurb: "Won the game nobody gave them a chance in.",
    runnerBlurb: "Won a game nobody gave them much chance in.",
    value: (m) => (m.upset ? m.upset.chance : null),
    higherIsBetter: false,
    min: 0,
    label: (m) => `won at ${Math.max(1, percent(m.upset?.chance ?? 0))} % odds`,
  },
  {
    id: "explorer",
    name: "The Explorer",
    blurb: "Learned the most new games.",
    runnerBlurb: "Kept sitting down to games they had never played.",
    value: (m) => m.newToMe.length,
    min: 3,
    label: (m) => `${plural(m.newToMe.length, "new game")} learned`,
  },
  {
    id: "teacher",
    name: "The Teacher",
    blurb: "Offered to teach more games than anyone.",
    runnerBlurb: "Kept offering to teach the table new games.",
    value: (m) => m.teach,
    min: 3,
    label: (m) => `offered to teach ${plural(m.teach, "time")}`,
  },
  {
    id: "sharpshooter",
    name: "Sharpshooter",
    blurb: "The best win rate at the table.",
    runnerBlurb: "Made the games they played count.",
    value: (m) => (m.wins + m.losses + m.draws >= 8 ? m.winRate : null),
    min: 0.01,
    label: (m) => `${percent(m.winRate ?? 0)} % of games won`,
  },
  {
    id: "kingmaker",
    name: "Kingmaker",
    blurb: "Their vote decided what got played.",
    runnerBlurb: "Their vote decided what got played.",
    value: (m) => m.kingmaker,
    min: 2,
    label: (m) => plural(m.kingmaker, "deciding vote"),
  },
  {
    id: "oracle",
    name: "The Oracle",
    blurb: "Voted for what ended up on the table.",
    runnerBlurb: "Voted for what ended up on the table.",
    value: (m) => (m.voteHitChances >= 5 ? m.voteHits / m.voteHitChances : null),
    min: 0.01,
    label: (m) => `${percent(m.voteHits / Math.max(1, m.voteHitChances))} % of their picks played`,
  },
  {
    id: "always-free",
    name: "Always Free",
    blurb: "Marked the most days available.",
    runnerBlurb: "Kept their calendar open for the table.",
    value: (m) => m.canDays + m.maybeDays,
    min: 10,
    label: (m) => `${plural(m.canDays + m.maybeDays, "day")} free to play`,
  },
  {
    id: "marathoner",
    name: "Marathoner",
    blurb: "Spent the most hours at the table.",
    runnerBlurb: "Put in the long hours at the table.",
    value: (m) => m.minutesAtTable,
    min: 600,
    label: (m) => `${plural(Math.round(m.minutesAtTable / 60), "hour")} of play`,
  },
  {
    id: "on-fire",
    name: "On Fire",
    blurb: "The longest winning streak of the year.",
    runnerBlurb: "Strung the wins together.",
    value: (m) => m.winStreak,
    min: 3,
    label: (m) => `${m.winStreak} wins in a row`,
  },
  {
    id: "social-butterfly",
    name: "Social Butterfly",
    blurb: "Shared a table with the most different people.",
    runnerBlurb: "Shared a table with a lot of different people.",
    value: (m) => m.tablemates,
    min: 5,
    label: (m) => `played with ${plural(m.tablemates, "person", "people")}`,
  },
  {
    id: "scholar",
    name: "The Scholar",
    blurb: "Answered the most trainer questions.",
    runnerBlurb: "Kept answering trainer questions.",
    value: (m) => m.trainerReviews,
    min: 100,
    label: (m) => `${formatNumber(m.trainerReviews)} trainer answers`,
  },
  {
    id: "online-ace",
    name: "Online Ace",
    blurb: "Won the most games on the site.",
    runnerBlurb: "Kept winning on the site.",
    value: (m) => m.onlineWins,
    min: 3,
    label: (m) => `${plural(m.onlineWins, "game")} won online`,
  },
  {
    id: "curator",
    name: "The Curator",
    blurb: "Played their own games the most.",
    runnerBlurb: "Kept the games on their own shelf in play.",
    value: (m) => m.shelfPlays,
    min: 3,
    label: (m) => `${plural(m.shelfPlays, "play")} from their shelf`,
  },
  {
    id: "early-bird",
    name: "First In",
    blurb: "First to say yes to a night, most often.",
    runnerBlurb: "Quick to say yes when a night was called.",
    value: (m) => m.firstToRsvp,
    min: 2,
    label: (m) => `first to say yes ${plural(m.firstToRsvp, "time")}`,
  },
  {
    id: "night-owl",
    name: "Night Owl",
    blurb: "Most at home on the site after dark.",
    runnerBlurb: "At home on the site after dark.",
    value: (m) => {
      const total = m.hours.reduce((s, v) => s + v, 0);
      if (total < 50) return null;
      const late = m.hours
        .slice(22)
        .concat(m.hours.slice(0, 4))
        .reduce((s, v) => s + v, 0);
      return late / total;
    },
    min: 0.15,
    label: () => "online after 22:00",
  },
  {
    // Last in the list: awards are handed out in order, so a new one never
    // takes a member away from an award they'd have won before it existed.
    id: "psychologist",
    name: "The Psychologist",
    blurb: "Knows how every side thinks.",
    runnerBlurb: "Knows how more than one side thinks.",
    value: (m) => m.hiddenSidesWon.length,
    min: 2,
    label: (m) => `Won social deduction games as ${listOf(m.hiddenSidesWon)}`,
  },
];

export const MAX_AWARDS_PER_MEMBER = 2;

export type AwardWinner = {
  awardId: string;
  name: string;
  userId: string;
  valueLabel: string;
  /** Alone at the top of the field: no one ahead, no one level. Picks `blurb` over `runnerBlurb`. */
  top: boolean;
};

export function assignAwards(members: readonly MemberMetrics[]): AwardWinner[] {
  const held = new Map<string, number>();
  const winners: AwardWinner[] = [];
  for (const award of AWARDS) {
    const field = members
      .map((m) => ({ m, v: award.value(m) }))
      .filter((e): e is { m: MemberMetrics; v: number } => {
        if (e.v === null || !Number.isFinite(e.v)) return false;
        return award.higherIsBetter === false ? e.v >= award.min : e.v >= award.min && e.v > 0;
      })
      .sort((a, b) => {
        const d = award.higherIsBetter === false ? a.v - b.v : b.v - a.v;
        return d !== 0 ? d : a.m.userId < b.m.userId ? -1 : 1;
      });
    // Fewer than two people in the running is not a contest.
    if (field.length < 2) continue;
    const pick = field.find((e) => (held.get(e.m.userId) ?? 0) < MAX_AWARDS_PER_MEMBER);
    if (!pick) continue;
    const top = pick === field[0] && field[1].v !== pick.v;
    held.set(pick.m.userId, (held.get(pick.m.userId) ?? 0) + 1);
    winners.push({
      awardId: award.id,
      name: award.name,
      userId: pick.m.userId,
      valueLabel: award.label(pick.m),
      top,
    });
  }
  return winners;
}

export function awardDef(id: string): AwardDef | undefined {
  return AWARDS.find((a) => a.id === id);
}

/**
 * The line under an award, true for its holder: the superlative only for an
 * outright top. A winner from before `top` was recorded gets the safe line.
 */
export function awardBlurb(awardId: string, top: boolean | undefined): string | undefined {
  const def = awardDef(awardId);
  if (!def) return undefined;
  return top === true ? def.blurb : def.runnerBlurb;
}

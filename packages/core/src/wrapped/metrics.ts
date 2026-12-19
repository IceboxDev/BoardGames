// Every number Wrapped can say about a member, computed once for the whole
// group (ranks and awards compare members, so nothing here is per-viewer).
// Presentation — which numbers make a slide, and how they read — lives in
// `facts.ts`; this file only measures.

import { isDeckGameSlug } from "../games/card-decks.ts";
import { groupMatchUnits, type MatchUnit, unitResult } from "../history/match-units.ts";
import { attributeNightsAttended } from "../history/nights-attended.ts";
import {
  deriveParticipantResult,
  extractParticipantIds,
  freeForAllPlacement,
  lastStandingPlacement,
} from "../history/participant-results.ts";
import { isPointlessFreeForAll, lowScoreWinsForSlug } from "../history/score-config.ts";
import { type StreakResult, streakInfo } from "../history/streaks.ts";
import type { MatchOutcome } from "../protocol/http/history.ts";
import { SKILL_TRAIT_IDS, type SkillTraitId } from "../protocol/http/skills.ts";
import { SKILL_CONFIG_V1 } from "../skill/config.ts";
import { fitSkillRatings, type SkillFitResult, type SkillMatchInput } from "../skill/fit.ts";
import { traitStandings } from "../skill/percentiles.ts";
import { gameStrength } from "../skill/team-balance.ts";
import type { WrappedInputs, WrappedMatchInput } from "./inputs.ts";
import {
  addDays,
  daysBetween,
  inPeriod,
  isoDay,
  localParts,
  longestGap,
  longestRun,
  median,
  monthOf,
  nightDay,
  weekdayOf,
} from "./time.ts";

export type Count = { key: string; count: number };

export type MemberMetrics = {
  userId: string;
  memberSinceDay: string;

  // ── Nights ──
  nightsHeld: number;
  nightsAttended: number;
  attendancePct: number;
  attendedNights: string[];
  nightStreak: number;
  /** The longest run of nights attended, with the nights around it. */
  nightRun: RunWindow | null;
  weekdayNights: number[];
  monthNights: number[];
  firstNight: string | null;
  lastNight: string | null;
  places: { key: string; label: string; count: number }[];
  hosts: Count[];
  nightsHosted: number;
  peopleHosted: number;
  privateInvites: number;
  /** The co-attendee whose nights overlap yours most (Jaccard), not just the most frequent. */
  tableTwin: { userId: string; nights: number; overlap: number } | null;
  tablemates: number;
  firstToRsvp: number;
  rsvpYes: number;
  rsvpYesKept: number;
  rsvpFlips: number;
  autoRsvps: number;
  biggestTable: { dateKey: string; people: number } | null;

  // ── Availability ──
  canDays: number;
  maybeDays: number;
  monthAvailable: number[];
  weekdayAvailable: number[];
  leadDaysMedian: number | null;
  /** Distinct days the member saved their availability. */
  calendarDays: number;
  /** Days changed or taken back after first marking them. */
  calendarCorrections: number;
  plannedAround: number;
  longestUnavailable: { days: number; from: string; to: string } | null;

  // ── Votes ──
  votes: number;
  hype: number;
  teach: number;
  learn: number;
  nightsVoted: number;
  distinctVoted: number;
  topVoted: Count | null;
  voteDelayMedianMin: number | null;
  voteDelayFastestMin: number | null;
  voteHits: number;
  voteHitChances: number;
  kingmaker: number;
  loneWolf: number;
  gotAway: Count | null;
  purchasePolls: number;
  purchaseWins: number;
  exitVotes: number;

  // ── Played ──
  matches: number;
  sittings: number;
  distinctGames: number;
  topGames: Count[];
  newToMe: string[];
  newToGroup: string[];
  genres: Count[];
  heaviest: { slug: string; weight: number } | null;
  coopPlays: number;
  competitivePlays: number;
  tableSizeMedian: number | null;
  /** Smallest and biggest table played at (people in a recorded game). */
  tableSizeRange: [number, number] | null;
  /** BGG weight averaged over every play of a game that has one. */
  weightAvg: number | null;
  campaigns: { slug: string; sessions: number; won: boolean | null }[];
  awayPlays: number;
  minutesAtTable: number;

  // ── Performance ──
  wins: number;
  losses: number;
  draws: number;
  winRate: number | null;
  bestGame: { slug: string; wins: number; plays: number } | null;
  /** The best record at one hidden-role game, over at least `HIDDEN_ROLE_MIN_PLAYS`. */
  hiddenRoleBest: { slug: string; title: string; wins: number; plays: number } | null;
  winStreak: number;
  /** The longest win run, with the results around it. */
  winRun: RunWindow | null;
  upset: { slug: string; chance: number; dateKey: string; table: number; team: boolean } | null;
  /** Times the member finished ahead of the group's top-rated player (same count as head to head). */
  giantSlayer: { userId: string; ahead: number } | null;
  nemesis: { userId: string; beatMe: number; iBeat: number } | null;
  rival: { userId: string; iBeat: number; beatMe: number } | null;
  closestWin: { slug: string; margin: number } | null;
  biggestWin: { slug: string; margin: number; share: number } | null;
  personalBest: { slug: string; score: number; plays: number } | null;
  coopWins: number;
  coopDecided: number;
  /** The win with the most opponents beaten (teammates don't count). */
  bigTableWin: { slug: string; table: number; beaten: number; team: number } | null;
  traitGrowth: { trait: SkillTraitId; from: number; to: number } | null;
  traitsAfter: Partial<Record<SkillTraitId, number>> | null;
  topTrait: { trait: SkillTraitId; score: number } | null;

  // ── Online & trainers ──
  onlineGames: number;
  onlineWins: number;
  onlineTop: Count | null;
  hardestAiBeaten: { slug: string; label: string; tier: number; tierName: string } | null;
  humanRooms: number;
  storyteller: number;
  companionRuns: number;
  duetGames: number;
  duetCities: number;
  trainerReviews: number;
  trainerIntroduced: number;
  trainerDays: number;
  trainerStreak: number;
  /** The trainer streak's first day. */
  trainerStreakFrom: string | null;
  trainerAccuracy: number | null;
  trainerDecks: Count[];
  chessImported: number;

  // ── Site ──
  activeDays: number;
  siteStreak: number;
  /** The site streak's first day. */
  siteStreakFrom: string | null;
  longestAbsence: { days: number; from: string; to: string } | null;
  /** Site activity per local hour — all zero when the member's clock isn't the group's (see `hoursKnown`). */
  hours: number[];
  /** Whether the member's activity follows the group's time zone (a quiet stretch at night). */
  hoursKnown: boolean;
  weekdayActive: number[];
  pageViews: number;
  topPage: Count | null;
  visits: number;
  themeChanges: number;
  avatarSaves: number;
  greetingsAnswered: number;

  // ── Shelf ──
  owned: number;
  acquired: { slug: string; on: string }[];
  /** Matches this member played of a game on their own shelf. A card deck's
   * games (Durak off a French deck) are left out: owning a deck is not
   * owning the game, and every deck plays it. */
  shelfPlays: number;
  shelfTop: Count | null;
  dustCollectors: string[];
  announcements: number;
};

export type GroupMetrics = {
  nights: number;
  matches: number;
  sittings: number;
  distinctGames: number;
  minutes: number;
  attendees: number;
  topGames: Count[];
  topVoted: Count | null;
  busiestMonth: { month: number; nights: number } | null;
  biggestNight: { dateKey: string; people: number } | null;
  newGames: number;
  votes: number;
  onlineGames: number;
  trainerReviews: number;
  /** The first day the activity log covers (presence stats start here). */
  presenceSince: string | null;
  /** Whether any match was recorded before the period ("first ever" means something). */
  historyBefore: boolean;
};

export type WrappedMetrics = {
  members: Record<string, MemberMetrics>;
  group: GroupMetrics;
};

// ── Helpers ────────────────────────────────────────────────────────────

function bump(map: Map<string, number>, key: string, by = 1): void {
  map.set(key, (map.get(key) ?? 0) + by);
}

/** Sorted counts, biggest first, ties by key — deterministic. */
/** Plays of one hidden-role game before its record counts (a lucky 2 of 2 is not reading people). */
export const HIDDEN_ROLE_MIN_PLAYS = 5;

export function topCounts(map: ReadonlyMap<string, number>, n = Infinity): Count[] {
  return [...map]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : 1))
    .slice(0, n);
}

function matchDay(m: WrappedMatchInput): string {
  return m.dateKey ? nightDay(m.dateKey) : isoDay(m.playedAt);
}

function chronological(a: WrappedMatchInput, b: WrappedMatchInput): number {
  const da = matchDay(a);
  const db = matchDay(b);
  if (da !== db) return da < db ? -1 : 1;
  if (a.playedAt !== b.playedAt) return a.playedAt < b.playedAt ? -1 : 1;
  return a.id - b.id;
}

function normalisePlace(address: string): string {
  return address.trim().toLowerCase().replace(/\s+/g, " ");
}

/** The street part of an address ("Hugo-Weiss-Straße 94, 81827 …" → "Hugo-Weiss-Straße 94"). */
function streetOf(address: string | null): string | null {
  return address?.split(",")[0]?.trim() || null;
}

/**
 * Whether a member's site activity keeps the group's clock: their quietest
 * six hours (in the group's zone) should fall around the night. Someone
 * abroad (asleep at noon here) has hours that would read as "night owl"
 * when they aren't — their hour facts are left out instead of guessed.
 */
export function followsGroupClock(hours: readonly number[]): boolean {
  const total = hours.reduce((s, v) => s + v, 0);
  if (total < 30) return false;
  let quietStart = 0;
  let quietSum = Number.POSITIVE_INFINITY;
  for (let h = 0; h < 24; h++) {
    let sum = 0;
    for (let k = 0; k < 6; k++) sum += hours[(h + k) % 24];
    if (sum < quietSum) {
      quietSum = sum;
      quietStart = h;
    }
  }
  const centre = (quietStart + 3) % 24;
  return centre >= 23 || centre <= 9;
}

/** The competing sides of a match: each side a list of member ids. */
function sides(outcome: MatchOutcome): string[][] {
  switch (outcome.kind) {
    case "free-for-all":
    case "last-standing":
      return outcome.players.map((p) => [p.userId]);
    case "teams":
      return outcome.teams.map((t) => t.members.map((m) => m.userId));
    case "one-vs-many":
      return [[outcome.solo.userId], outcome.team.members.map((m) => m.userId)];
    case "coop":
      return [];
  }
}

/** 1-based finishing position of `userId`'s side (1 = won), or null. */
function placement(outcome: MatchOutcome, userId: string, slug: string | null): number | null {
  const lowestWins = lowScoreWinsForSlug(slug);
  switch (outcome.kind) {
    case "free-for-all":
      if (outcome.draw) return 1;
      if (isPointlessFreeForAll(slug) && !outcome.players.some((p) => p.rank !== undefined)) {
        return deriveParticipantResult(outcome, userId, lowestWins) === "win" ? 1 : 2;
      }
      return freeForAllPlacement(outcome, userId, lowestWins)?.place ?? null;
    case "last-standing":
      return lastStandingPlacement(outcome, userId)?.place ?? null;
    case "teams":
    case "one-vs-many": {
      const r = deriveParticipantResult(outcome, userId, lowestWins);
      return r === "win" ? 1 : r === "loss" ? 2 : null;
    }
    case "coop":
      return null;
  }
}

/** Bradley–Terry chance of each side winning, from the fitted strengths. */
function sideChances(fit: SkillFitResult, slug: string, groups: string[][]): number[] {
  const strengths = groups.map((side) => {
    const values = side.map((id) => gameStrength(fit.players[id], slug).strength);
    return values.reduce((s, v) => s + v, 0) / Math.max(1, values.length);
  });
  const top = Math.max(...strengths);
  const exp = strengths.map((s) => Math.exp(s - top));
  const sum = exp.reduce((s, v) => s + v, 0);
  return exp.map((v) => v / sum);
}

function toFitInputs(units: readonly MatchUnit<FitRow>[]): SkillMatchInput[] {
  return units.map(({ rep }) => {
    let outcome = rep.outcome_json;
    if (
      outcome.kind === "coop" &&
      outcome.outcome === undefined &&
      outcome.score === undefined &&
      outcome.campaignResult !== undefined
    ) {
      outcome = { ...outcome, outcome: outcome.campaignResult };
    }
    return { slug: rep.game_slug, playedAt: rep.played_at, outcome };
  });
}

type FitRow = {
  id: number;
  game_slug: string | null;
  played_at: string;
  day: string;
  date_key: string | null;
  title: string;
  outcome_json: MatchOutcome;
};

function toRow(m: WrappedMatchInput): FitRow {
  return {
    id: m.id,
    game_slug: m.slug,
    played_at: m.playedAt,
    day: matchDay(m),
    date_key: m.dateKey,
    title: m.title,
    outcome_json: m.outcome,
  };
}

function traitScores(
  fit: SkillFitResult,
  visible: ReadonlySet<string>,
): Map<string, Partial<Record<SkillTraitId, number>>> {
  const standings = traitStandings(fit, visible, SKILL_CONFIG_V1);
  const out = new Map<string, Partial<Record<SkillTraitId, number>>>();
  for (const trait of SKILL_TRAIT_IDS) {
    for (const s of standings[trait]) {
      if (s.provisional) continue;
      const entry = out.get(s.userId) ?? {};
      entry[trait] = s.score;
      out.set(s.userId, entry);
    }
  }
  return out;
}

// ── The compute ────────────────────────────────────────────────────────

export function computeMetrics(inputs: WrappedInputs): WrappedMetrics {
  const { period } = inputs;
  const tz = period.timeZone;
  const within = (key: string) => inPeriod(key, period.start, period.end);
  const memberIds = new Set(inputs.members.map((m) => m.id));

  // Matches: all of history (first-ever plays), the period's as units.
  const allRows = [...inputs.matches].sort(chronological).map(toRow);
  const periodRows = allRows.filter((r) => within(r.day));
  const periodUnits = groupMatchUnits(periodRows);
  const nightsWithMatches = new Set(
    periodRows.flatMap((r) => (r.date_key !== null ? [r.date_key] : [])),
  );

  // First appearance of each slug, per member and for the whole group.
  const firstPlayByMember = new Map<string, Map<string, string>>();
  const firstPlayGroup = new Map<string, string>();
  for (const r of allRows) {
    if (!r.game_slug) continue;
    if (!firstPlayGroup.has(r.game_slug)) firstPlayGroup.set(r.game_slug, r.day);
    for (const id of extractParticipantIds(r.outcome_json)) {
      let mine = firstPlayByMember.get(id);
      if (!mine) {
        mine = new Map();
        firstPlayByMember.set(id, mine);
      }
      if (!mine.has(r.game_slug)) mine.set(r.game_slug, r.day);
    }
  }

  // Ratings: one fit through the period's end (odds), one before (growth).
  const fitUnits = groupMatchUnits(allRows.filter((r) => r.day <= period.end));
  const fit = fitSkillRatings(toFitInputs(fitUnits), SKILL_CONFIG_V1);
  const startFitRows = allRows.filter((r) => r.day < period.start);
  // A year with too little history before it compares against its own first half.
  const midDay = addDays(period.start, Math.floor(daysBetween(period.start, period.end) / 2));
  const beforeRows =
    startFitRows.length >= 20 ? startFitRows : allRows.filter((r) => r.day < midDay);
  const fitBefore = fitSkillRatings(toFitInputs(groupMatchUnits(beforeRows)), SKILL_CONFIG_V1);
  const scoresAfter = traitScores(fit, memberIds);
  const scoresBefore = traitScores(fitBefore, memberIds);
  // The group's strongest player (mean trait θ) — the giant to slay.
  let giant: string | null = null;
  let giantTheta = Number.NEGATIVE_INFINITY;
  for (const [id, p] of Object.entries(fit.players)) {
    if (!memberIds.has(id) || !p.eligible) continue;
    const mean = SKILL_TRAIT_IDS.reduce((s, t) => s + p.traits[t].theta, 0) / 6;
    if (mean > giantTheta) {
      giantTheta = mean;
      giant = id;
    }
  }

  // Nights the period held — only those that have happened.
  const asOf = period.asOf < period.end ? period.asOf : period.end;
  const nights = inputs.nights.filter((n) => within(n.dateKey) && nightDay(n.dateKey) <= asOf);
  const nightByKey = new Map(nights.map((n) => [n.dateKey, n]));

  // Where a night was: a named venue, else a host's home (any night a host
  // hosted at home names that address for every night held there), else the street.
  const homeByStreet = new Map<string, string>();
  for (const n of inputs.nights) {
    const street = streetOf(n.address);
    if (n.hostAtHome && n.hostUserId && street)
      homeByStreet.set(normalisePlace(street), n.hostUserId);
  }
  const placeOf = (
    night: WrappedInputs["nights"][number],
  ): { key: string; label: string } | null => {
    if (night.placeName)
      return { key: `venue:${normalisePlace(night.placeName)}`, label: night.placeName };
    const street = streetOf(night.address);
    const host =
      night.hostAtHome && night.hostUserId
        ? night.hostUserId
        : street
          ? homeByStreet.get(normalisePlace(street))
          : undefined;
    if (host) {
      const name = inputs.people[host]?.name ?? night.hostName ?? "a host";
      return { key: `host:${host}`, label: `${name}'s place` };
    }
    return street ? { key: normalisePlace(street), label: street } : null;
  };
  const rsvpsInPeriod = inputs.rsvps.filter((r) => nightByKey.has(r.dateKey));

  // Who was at each night: match participants, else yes-RSVPs.
  const attendeesByNight = new Map<string, Set<string>>();
  for (const r of periodRows) {
    if (!r.date_key || !nightByKey.has(r.date_key)) continue;
    const set = attendeesByNight.get(r.date_key) ?? new Set<string>();
    for (const id of extractParticipantIds(r.outcome_json)) set.add(id);
    attendeesByNight.set(r.date_key, set);
  }
  for (const r of rsvpsInPeriod) {
    if (r.status !== "yes" || nightsWithMatches.has(r.dateKey)) continue;
    const set = attendeesByNight.get(r.dateKey) ?? new Set<string>();
    set.add(r.userId);
    attendeesByNight.set(r.dateKey, set);
  }
  const nightsPerPerson = new Map<string, number>();
  for (const set of attendeesByNight.values()) for (const id of set) bump(nightsPerPerson, id);

  // Each night's first (non-automatic) yes.
  const firstYes = new Map<string, { userId: string; atMs: number }>();
  for (const r of rsvpsInPeriod) {
    if (r.status !== "yes" || r.auto) continue;
    const cur = firstYes.get(r.dateKey);
    if (!cur || r.atMs < cur.atMs) firstYes.set(r.dateKey, { userId: r.userId, atMs: r.atMs });
  }

  // Votes, per night.
  const votes = inputs.votes.filter((v) => nightByKey.has(v.dateKey));
  const votesByNight = new Map<string, typeof votes>();
  for (const v of votes) {
    const list = votesByNight.get(v.dateKey) ?? [];
    list.push(v);
    votesByNight.set(v.dateKey, list);
  }
  const playedSlugsByNight = new Map<string, Set<string>>();
  for (const r of periodRows) {
    if (!r.date_key || !r.game_slug) continue;
    const set = playedSlugsByNight.get(r.date_key) ?? new Set<string>();
    set.add(r.game_slug);
    playedSlugsByNight.set(r.date_key, set);
  }
  const groupPlayedSlugs = new Set(periodRows.flatMap((r) => (r.game_slug ? [r.game_slug] : [])));

  const activity = inputs.activity.filter((a) => within(localParts(a.atMs, tz).dateKey));
  const presenceSince = activity.length
    ? localParts(Math.min(...activity.map((a) => a.atMs)), tz).dateKey
    : null;
  const activityByMember = new Map<string, typeof activity>();
  for (const a of activity) {
    const list = activityByMember.get(a.userId) ?? [];
    list.push(a);
    activityByMember.set(a.userId, list);
  }
  const firstVoteActivity = new Map<string, number>(); // `${user} ${night}` → ms
  for (const a of activity) {
    if (a.type !== "game-vote" || a.on !== true || !a.date) continue;
    const key = `${a.userId} ${a.date}`;
    const cur = firstVoteActivity.get(key);
    if (cur === undefined || a.atMs < cur) firstVoteActivity.set(key, a.atMs);
  }

  const members: Record<string, MemberMetrics> = {};
  for (const member of inputs.members) {
    const me = member.id;
    const memberSinceDay = localParts(member.createdAtMs, tz).dateKey;

    // ── Nights ──
    const myNights = nights.filter(
      (n) => !n.private || n.hostUserId === me || n.expectedUserIds.includes(me),
    );
    const myRsvps = rsvpsInPeriod.filter((r) => r.userId === me);
    const playedNights = new Set<string>();
    for (const r of periodRows) {
      if (r.date_key && extractParticipantIds(r.outcome_json).includes(me)) {
        playedNights.add(r.date_key);
      }
    }
    const attribution = attributeNightsAttended({
      pastNights: myNights.map((n) => n.dateKey),
      rsvpYesNights: new Set(myRsvps.filter((r) => r.status === "yes").map((r) => r.dateKey)),
      nightsWithMatches,
      playedNights,
    });
    const attended = myNights
      .map((n) => n.dateKey)
      .filter((k) => attribution.get(k) !== null)
      .sort();
    const attendedSet = new Set(attended);
    let nightStreak = 0;
    let run = 0;
    const nightsInOrder = [...myNights].sort((a, b) => (a.dateKey < b.dateKey ? -1 : 1));
    for (const n of nightsInOrder) {
      run = attendedSet.has(n.dateKey) ? run + 1 : 0;
      nightStreak = Math.max(nightStreak, run);
    }
    const nightRun = longestRunWindow(
      nightsInOrder.map((n) => (attendedSet.has(n.dateKey) ? "on" : "off")),
      nightsInOrder.map((n) => n.dateKey),
    );
    const weekdayNights = Array(7).fill(0);
    const monthNights = Array(12).fill(0);
    const placeCounts = new Map<string, { label: string; count: number }>();
    const hostCounts = new Map<string, number>();
    const twin = new Map<string, number>();
    let biggestTable: MemberMetrics["biggestTable"] = null;
    for (const key of attended) {
      weekdayNights[weekdayOf(key)] += 1;
      monthNights[monthOf(key)] += 1;
      const night = nightByKey.get(key);
      if (night) {
        const place = placeOf(night);
        if (place) {
          const cur = placeCounts.get(place.key);
          placeCounts.set(place.key, {
            label: cur?.label ?? place.label,
            count: (cur?.count ?? 0) + 1,
          });
        }
        if (night.hostUserId && night.hostUserId !== me) bump(hostCounts, night.hostUserId);
      }
      const people = attendeesByNight.get(key) ?? new Set<string>();
      for (const id of people) if (id !== me) bump(twin, id);
      const size = Math.max(people.size, 1);
      if (!biggestTable || size > biggestTable.people)
        biggestTable = { dateKey: key, people: size };
    }
    const hosted = myNights.filter((n) => n.hostUserId === me);
    const hostedPeople = new Set<string>();
    for (const n of hosted) {
      for (const id of attendeesByNight.get(n.dateKey) ?? []) if (id !== me) hostedPeople.add(id);
    }
    // The twin is whoever's nights overlap yours most — sharing nights with
    // someone who comes to everything says nothing about the two of you.
    let twinTop: MemberMetrics["tableTwin"] = null;
    for (const [id, shared] of twin) {
      if (!memberIds.has(id) || shared < 3) continue;
      const overlap = shared / (attended.length + (nightsPerPerson.get(id) ?? shared) - shared);
      if (
        !twinTop ||
        overlap > twinTop.overlap ||
        (overlap === twinTop.overlap &&
          (shared > twinTop.nights || (shared === twinTop.nights && id < twinTop.userId)))
      ) {
        twinTop = { userId: id, nights: shared, overlap };
      }
    }
    const finalYes = myRsvps.filter((r) => r.status === "yes");
    const myActivity = activityByMember.get(me) ?? [];

    // ── Availability ──
    const myDays = inputs.availability.filter((a) => a.userId === me && within(a.dateKey));
    const monthAvailable = Array(12).fill(0);
    const weekdayAvailable = Array(7).fill(0);
    for (const d of myDays) {
      monthAvailable[monthOf(d.dateKey)] += 1;
      weekdayAvailable[weekdayOf(d.dateKey)] += 1;
    }
    const leads: number[] = [];
    const calendarDays = new Set<string>();
    let calendarCorrections = 0;
    for (const a of myActivity) {
      if (a.type !== "availability") continue;
      const day = localParts(a.atMs, tz).dateKey;
      calendarDays.add(day);
      calendarCorrections += a.corrections ?? 0;
      if (!a.dates) continue;
      for (const d of a.dates) {
        const lead = daysBetween(day, d);
        if (lead >= 0) leads.push(lead);
      }
    }
    const markedDays = [...new Set(myDays.map((d) => d.dateKey))].sort();
    const availabilityFrom = [period.start, memberSinceDay, markedDays[0] ?? asOf].sort()[2];

    // ── Votes ──
    const myVotes = votes.filter((v) => v.userId === me);
    const votedNights = [...new Set(myVotes.map((v) => v.dateKey))];
    const slugCounts = new Map<string, number>();
    const slugNights = new Map<string, Set<string>>();
    for (const v of myVotes) {
      bump(slugCounts, v.slug);
      const set = slugNights.get(v.slug) ?? new Set<string>();
      set.add(v.dateKey);
      slugNights.set(v.slug, set);
    }
    const delays: number[] = [];
    let voteHits = 0;
    let voteHitChances = 0;
    let kingmaker = 0;
    let loneWolf = 0;
    for (const key of votedNights) {
      const night = nightByKey.get(key);
      const mine = myVotes.filter((v) => v.dateKey === key);
      const first = Math.min(
        ...mine.map((v) => v.atMs),
        firstVoteActivity.get(`${me} ${key}`) ?? Number.POSITIVE_INFINITY,
      );
      if (night?.openedAtMs != null && first >= night.openedAtMs) {
        delays.push((first - night.openedAtMs) / 60_000);
      }
      const played = playedSlugsByNight.get(key);
      const mySlugs = new Set(mine.map((v) => v.slug));
      if (played) {
        voteHitChances += 1;
        if ([...mySlugs].some((s) => played.has(s))) voteHits += 1;
      }
      const all = votesByNight.get(key) ?? [];
      const perSlugVoters = new Map<string, Set<string>>();
      for (const v of all) {
        const set = perSlugVoters.get(v.slug) ?? new Set<string>();
        set.add(v.userId);
        perSlugVoters.set(v.slug, set);
      }
      for (const slug of mySlugs) {
        if (perSlugVoters.get(slug)?.size === 1) loneWolf += 1;
      }
      const voters = new Set(all.map((v) => v.userId));
      const ranked = [...perSlugVoters]
        .map(([slug, set]) => ({ slug, n: set.size }))
        .sort((a, b) => b.n - a.n || (a.slug < b.slug ? -1 : 1));
      const top = ranked[0];
      const second = ranked[1]?.n ?? 0;
      if (
        voters.size >= 2 &&
        top &&
        mySlugs.has(top.slug) &&
        top.n - second <= 1 &&
        played?.has(top.slug)
      ) {
        kingmaker += 1;
      }
    }
    const myPlayedSlugs = new Set<string>();
    for (const r of periodRows) {
      if (r.game_slug && extractParticipantIds(r.outcome_json).includes(me)) {
        myPlayedSlugs.add(r.game_slug);
      }
    }
    const gotAway = topCounts(
      new Map(
        [...slugNights]
          .filter(([slug, set]) => set.size >= 2 && !myPlayedSlugs.has(slug))
          .map(([slug, set]) => [slug, set.size]),
      ),
      1,
    )[0];
    const myPolls = inputs.purchasePolls.filter((p) => p.votes.some((v) => v.userId === me));
    const purchaseWins = myPolls.filter(
      (p) =>
        p.winnerSlug !== null && p.votes.some((v) => v.userId === me && v.slug === p.winnerSlug),
    ).length;

    // ── Played & performance ──
    const myUnits = periodUnits.filter((u) =>
      u.rows.some((r) => extractParticipantIds(r.outcome_json).includes(me)),
    );
    const gameCounts = new Map<string, number>();
    const genreCounts = new Map<string, number>();
    const tableSizes: number[] = [];
    const results: StreakResult[] = [];
    const resultDays: (string | null)[] = [];
    const perGame = new Map<string, { wins: number; plays: number }>();
    const beatMe = new Map<string, number>();
    const iBeat = new Map<string, number>();
    const scoredGames = new Map<string, { best: number; plays: number }>();
    let wins = 0;
    let losses = 0;
    let draws = 0;
    let coopPlays = 0;
    let coopWins = 0;
    let coopDecided = 0;
    let competitivePlays = 0;
    let awayPlays = 0;
    let sittings = 0;
    let minutesAtTable = 0;
    let weightSum = 0;
    let weighted = 0;
    let upset: MemberMetrics["upset"] = null;
    let closestWin: MemberMetrics["closestWin"] = null;
    let biggestWin: MemberMetrics["biggestWin"] = null;
    let bigTableWin: MemberMetrics["bigTableWin"] = null;
    const campaigns: MemberMetrics["campaigns"] = [];
    for (const unit of myUnits) {
      const slug = unit.rep.game_slug;
      const outcome = unit.rep.outcome_json;
      const lowestWins = lowScoreWinsForSlug(slug);
      const { result } = unitResult(outcome, me, lowestWins, slug);
      const mySessions = unit.rows.filter((r) =>
        extractParticipantIds(r.outcome_json).includes(me),
      );
      sittings += mySessions.length;
      for (const r of mySessions) {
        const minutes = r.game_slug ? inputs.games[r.game_slug]?.minutes : null;
        if (minutes) minutesAtTable += minutes;
      }
      if (slug) {
        bump(gameCounts, slug);
        const genre = inputs.games[slug]?.genre;
        if (genre) bump(genreCounts, genre);
      }
      if (unit.rows.every((r) => r.date_key === null)) awayPlays += 1;
      tableSizes.push(extractParticipantIds(outcome).length);
      const weight = slug ? inputs.games[slug]?.weight : null;
      if (weight) {
        weightSum += weight;
        weighted += 1;
      }
      if (unit.sessions > 1 && slug) {
        campaigns.push({
          slug,
          sessions: mySessions.length,
          won: result === "win" ? true : result === "loss" ? false : null,
        });
      }
      if (outcome.kind === "coop") {
        coopPlays += 1;
        if (result === "win" || result === "loss") {
          coopDecided += 1;
          if (result === "win") coopWins += 1;
        }
        continue;
      }
      competitivePlays += 1;
      if (result === "win") wins += 1;
      else if (result === "loss") losses += 1;
      else if (result === "draw") draws += 1;
      if (result === "win" || result === "loss" || result === "draw") {
        results.push(result);
        resultDays.push(unit.rep.date_key ?? null);
        if (slug) {
          const g = perGame.get(slug) ?? { wins: 0, plays: 0 };
          g.plays += 1;
          if (result === "win") g.wins += 1;
          perGame.set(slug, g);
        }
      }

      // Head to head.
      const myPlace = placement(outcome, me, slug);
      const groups = sides(outcome);
      const mySide = groups.find((s) => s.includes(me));
      if (myPlace !== null && mySide) {
        for (const side of groups) {
          if (side === mySide) continue;
          for (const other of side) {
            const theirPlace = placement(outcome, other, slug);
            if (theirPlace === null) continue;
            if (theirPlace < myPlace) bump(beatMe, other);
            else if (myPlace < theirPlace) bump(iBeat, other);
          }
        }
      }

      // Against the odds, and the giant.
      if (result === "win" && slug && groups.length >= 2) {
        const chances = sideChances(fit, slug, groups);
        const idx = groups.findIndex((s) => s.includes(me));
        const chance = chances[idx] ?? 1;
        const fair = 1 / groups.length;
        const day = unit.rep.day;
        const table = extractParticipantIds(outcome).length;
        const team = mySide?.length ?? 1;
        if (chance < fair * 0.8 && (!upset || chance < upset.chance)) {
          upset = { slug, chance, dateKey: day, table, team: team > 1 };
        }
        const beaten = table - team;
        if (beaten >= 3 && (!bigTableWin || beaten > bigTableWin.beaten)) {
          bigTableWin = { slug, table, beaten, team };
        }
      }

      // Margins and scores (scored free-for-alls only).
      if (
        outcome.kind === "free-for-all" &&
        !outcome.draw &&
        !isPointlessFreeForAll(slug) &&
        slug
      ) {
        const mine = outcome.players.find((p) => p.userId === me);
        if (mine) {
          const g = scoredGames.get(slug) ?? { best: mine.score, plays: 0 };
          g.plays += 1;
          g.best = lowestWins ? Math.min(g.best, mine.score) : Math.max(g.best, mine.score);
          scoredGames.set(slug, g);
          if (result === "win" && outcome.players.length >= 2) {
            const others = outcome.players.filter((p) => p.userId !== me).map((p) => p.score);
            const next = lowestWins ? Math.min(...others) : Math.max(...others);
            const margin = lowestWins ? next - mine.score : mine.score - next;
            if (margin > 0) {
              const share = margin / Math.max(Math.abs(mine.score), Math.abs(next), 1);
              if (!closestWin || margin < closestWin.margin) closestWin = { slug, margin };
              if (!biggestWin || share > biggestWin.share) biggestWin = { slug, margin, share };
            }
          }
        }
      }
    }
    const decisive = wins + losses + draws;
    const bestGame =
      [...perGame]
        .filter(([, g]) => g.plays >= 3 && g.wins > 0)
        .map(([slug, g]) => ({ slug, ...g }))
        .sort(
          (a, b) =>
            b.wins / b.plays - a.wins / a.plays || b.plays - a.plays || (a.slug < b.slug ? -1 : 1),
        )[0] ?? null;
    const hiddenRoleBest =
      [...perGame]
        .filter(([slug, g]) => inputs.games[slug]?.hiddenRoles && g.plays >= HIDDEN_ROLE_MIN_PLAYS)
        .map(([slug, g]) => ({ slug, title: inputs.games[slug]?.title ?? slug, ...g }))
        .sort(
          (a, b) =>
            b.wins / b.plays - a.wins / a.plays || b.plays - a.plays || (a.slug < b.slug ? -1 : 1),
        )[0] ?? null;
    const nemesisTop = topCounts(beatMe, 1)[0];
    const rivalTop = topCounts(iBeat, 1)[0];
    const personalBest =
      [...scoredGames]
        .map(([slug, g]) => ({ slug, score: g.best, plays: g.plays }))
        .filter((g) => g.plays >= 2)
        .sort((a, b) => b.plays - a.plays || (a.slug < b.slug ? -1 : 1))[0] ?? null;
    const heaviest =
      [...gameCounts.keys()]
        .map((slug) => ({ slug, weight: inputs.games[slug]?.weight ?? 0 }))
        .filter((g) => g.weight > 0)
        .sort((a, b) => b.weight - a.weight || (a.slug < b.slug ? -1 : 1))[0] ?? null;
    const myFirsts = firstPlayByMember.get(me) ?? new Map<string, string>();
    const newToMe = [...gameCounts.keys()].filter((slug) => within(myFirsts.get(slug) ?? ""));
    const newToGroup = newToMe.filter((slug) => within(firstPlayGroup.get(slug) ?? ""));

    const after = scoresAfter.get(me) ?? null;
    const before = scoresBefore.get(me) ?? null;
    let traitGrowth: MemberMetrics["traitGrowth"] = null;
    if (after && before) {
      for (const trait of SKILL_TRAIT_IDS) {
        const a = after[trait];
        const b = before[trait];
        if (a === undefined || b === undefined) continue;
        if (a - b > 0 && (!traitGrowth || a - b > traitGrowth.to - traitGrowth.from)) {
          traitGrowth = { trait, from: b, to: a };
        }
      }
    }
    let topTrait: MemberMetrics["topTrait"] = null;
    if (after) {
      for (const trait of SKILL_TRAIT_IDS) {
        const s = after[trait];
        if (s !== undefined && (!topTrait || s > topTrait.score)) topTrait = { trait, score: s };
      }
    }

    // ── Online & trainers ──
    const myOnline = inputs.online.filter(
      (g) =>
        within(localParts(g.atMs, tz).dateKey) &&
        g.seats.some((s) => s.kind === "human" && s.userId === me),
    );
    const onlineCounts = new Map<string, number>();
    let onlineWins = 0;
    let humanRooms = 0;
    let storyteller = 0;
    let hardestAiBeaten: MemberMetrics["hardestAiBeaten"] = null;
    for (const g of myOnline) {
      bump(onlineCounts, g.slug);
      const seat = g.seats.find((s) => s.kind === "human" && s.userId === me);
      if (g.seats.filter((s) => s.kind === "human" && s.userId).length >= 2) humanRooms += 1;
      if (seat?.result === "moderator") storyteller += 1;
      if (seat?.result !== "win") continue;
      onlineWins += 1;
      for (const s of g.seats) {
        if (s.kind !== "ai" || !s.strategy) continue;
        const info = inputs.strategies[`${g.slug}:${s.strategy}`];
        if (info && (!hardestAiBeaten || info.tier > hardestAiBeaten.tier)) {
          hardestAiBeaten = { slug: g.slug, ...info };
        }
      }
    }
    const myCompanion = inputs.companion.filter(
      (c) => c.userId === me && within(localParts(c.atMs, tz).dateKey),
    );
    storyteller += myCompanion.filter((c) => c.slug === "blood-on-the-clocktower").length;
    const myDuet = inputs.duet.filter(
      (d) => d.userIds.includes(me) && within(localParts(d.atMs, tz).dateKey),
    );
    const myTrainer = inputs.trainerDays.filter((d) => d.userId === me && within(d.dateKey));
    const deckCounts = new Map<string, number>();
    let trainerReviews = 0;
    let trainerIntroduced = 0;
    let trainerCorrect = 0;
    for (const d of myTrainer) {
      trainerReviews += d.reviews;
      trainerIntroduced += d.introduced;
      trainerCorrect += d.correct;
      bump(deckCounts, d.deck, d.reviews);
    }
    const trainerDayList = [...new Set(myTrainer.map((d) => d.dateKey))].sort();

    // ── Site ──
    const dayList = [...new Set(myActivity.map((a) => localParts(a.atMs, tz).dateKey))].sort();
    const rawHours: number[] = Array(24).fill(0);
    const weekdayActive = Array(7).fill(0);
    const pageCounts = new Map<string, number>();
    for (const a of myActivity) {
      rawHours[localParts(a.atMs, tz).hour] += 1;
      if (a.type === "page-view" && a.page) bump(pageCounts, a.page);
    }
    for (const d of dayList) weekdayActive[weekdayOf(d)] += 1;
    const hoursKnown = followsGroupClock(rawHours);
    const hours = hoursKnown ? rawHours : Array(24).fill(0);
    const presenceFrom = [period.start, memberSinceDay, presenceSince ?? asOf].sort()[2];

    // ── Shelf ──
    const collection = inputs.collections.find((c) => c.userId === me);
    const ownedSet = new Set(collection?.owned ?? []);
    const shelfCounts = new Map<string, number>();
    for (const r of periodRows) {
      const slug = r.game_slug;
      if (!slug || !ownedSet.has(slug) || isDeckGameSlug(slug)) continue;
      if (extractParticipantIds(r.outcome_json).includes(me)) bump(shelfCounts, slug);
    }
    const dustCollectors = [...ownedSet]
      .filter((slug) => inputs.games[slug] && !groupPlayedSlugs.has(slug))
      .sort(
        (a, b) =>
          (inputs.games[b]?.weight ?? 0) - (inputs.games[a]?.weight ?? 0) || (a < b ? -1 : 1),
      );

    members[me] = {
      userId: me,
      memberSinceDay,
      nightsHeld: myNights.length,
      nightsAttended: attended.length,
      attendancePct: myNights.length ? attended.length / myNights.length : 0,
      attendedNights: attended,
      nightStreak,
      nightRun,
      weekdayNights,
      monthNights,
      firstNight: attended[0] ?? null,
      lastNight: attended[attended.length - 1] ?? null,
      places: [...placeCounts]
        .map(([key, v]) => ({ key, ...v }))
        .sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : 1)),
      hosts: topCounts(hostCounts),
      nightsHosted: hosted.length,
      peopleHosted: hostedPeople.size,
      privateInvites: myNights.filter((n) => n.private && n.hostUserId !== me).length,
      tableTwin: twinTop,
      tablemates: twin.size,
      firstToRsvp: [...firstYes.values()].filter((f) => f.userId === me).length,
      rsvpYes: finalYes.length,
      rsvpYesKept: finalYes.filter((r) => attendedSet.has(r.dateKey)).length,
      rsvpFlips: myActivity.filter(
        (a) => a.type === "rsvp" && a.previous === "yes" && a.status === "no",
      ).length,
      autoRsvps: finalYes.filter((r) => r.auto).length,
      biggestTable,

      canDays: myDays.filter((d) => d.status === "can").length,
      maybeDays: myDays.filter((d) => d.status === "maybe").length,
      monthAvailable,
      weekdayAvailable,
      leadDaysMedian: leads.length >= 5 ? median(leads) : null,
      calendarDays: calendarDays.size,
      calendarCorrections,
      plannedAround: nights.filter((n) => !n.private && n.expectedUserIds.includes(me)).length,
      longestUnavailable:
        markedDays.length >= 10 ? longestGap(markedDays, availabilityFrom, asOf) : null,

      votes: myVotes.length,
      hype: myVotes.filter((v) => v.reaction === "hype").length,
      teach: myVotes.filter((v) => v.reaction === "teach").length,
      learn: myVotes.filter((v) => v.reaction === "learn").length,
      nightsVoted: votedNights.length,
      distinctVoted: slugCounts.size,
      topVoted: topCounts(slugCounts, 1)[0] ?? null,
      voteDelayMedianMin: delays.length >= 3 ? median(delays) : null,
      voteDelayFastestMin: delays.length ? Math.min(...delays) : null,
      voteHits,
      voteHitChances,
      kingmaker,
      loneWolf,
      gotAway: gotAway ?? null,
      purchasePolls: myPolls.length,
      purchaseWins,
      exitVotes: inputs.exitVotes.filter((v) => v.userId === me && within(v.dateKey)).length,

      matches: myUnits.length,
      sittings,
      distinctGames: gameCounts.size,
      topGames: topCounts(gameCounts, 5),
      newToMe,
      newToGroup,
      genres: topCounts(genreCounts),
      heaviest,
      coopPlays,
      competitivePlays,
      tableSizeMedian: median(tableSizes),
      tableSizeRange: tableSizes.length ? [Math.min(...tableSizes), Math.max(...tableSizes)] : null,
      weightAvg: weighted ? Math.round((weightSum / weighted) * 10) / 10 : null,
      campaigns,
      awayPlays,
      minutesAtTable,

      wins,
      losses,
      draws,
      winRate: decisive > 0 ? wins / decisive : null,
      bestGame,
      hiddenRoleBest,
      winStreak: streakInfo(results).bestWin,
      winRun: longestRunWindow(
        results.map((r) => (r === "win" ? "on" : r === "loss" ? "off" : "tie")),
        resultDays,
      ),
      upset,
      giantSlayer:
        giant && giant !== me && iBeat.get(giant)
          ? { userId: giant, ahead: iBeat.get(giant) ?? 0 }
          : null,
      nemesis: nemesisTop
        ? {
            userId: nemesisTop.key,
            beatMe: nemesisTop.count,
            iBeat: iBeat.get(nemesisTop.key) ?? 0,
          }
        : null,
      rival: rivalTop
        ? { userId: rivalTop.key, iBeat: rivalTop.count, beatMe: beatMe.get(rivalTop.key) ?? 0 }
        : null,
      closestWin,
      biggestWin,
      personalBest,
      coopWins,
      coopDecided,
      bigTableWin,
      traitGrowth,
      traitsAfter: after,
      topTrait,

      onlineGames: myOnline.length,
      onlineWins,
      onlineTop: topCounts(onlineCounts, 1)[0] ?? null,
      hardestAiBeaten,
      humanRooms,
      storyteller,
      companionRuns: myCompanion.length,
      duetGames: myDuet.length,
      duetCities: new Set(myDuet.filter((d) => d.won).map((d) => d.city)).size,
      trainerReviews,
      trainerIntroduced,
      trainerDays: trainerDayList.length,
      trainerStreak: longestRun(trainerDayList).length,
      trainerStreakFrom: longestRun(trainerDayList).from,
      trainerAccuracy: trainerReviews >= 20 ? trainerCorrect / trainerReviews : null,
      trainerDecks: topCounts(deckCounts),
      chessImported: inputs.chessImports.find((c) => c.userId === me)?.games ?? 0,

      activeDays: dayList.length,
      siteStreak: longestRun(dayList).length,
      siteStreakFrom: longestRun(dayList).from,
      longestAbsence: dayList.length >= 3 ? longestGap(dayList, presenceFrom, asOf) : null,
      hours,
      hoursKnown,
      weekdayActive,
      pageViews: myActivity.filter((a) => a.type === "page-view").length,
      topPage: topCounts(pageCounts, 1)[0] ?? null,
      visits: myActivity.filter((a) => a.type === "visit" || a.type === "login").length,
      themeChanges: myActivity.filter((a) => a.type === "theme-update").length,
      avatarSaves: myActivity.filter((a) => a.type === "avatar-save").length,
      greetingsAnswered: myActivity.filter((a) => a.type === "greeting-response").length,

      owned: ownedSet.size,
      acquired: [...(collection?.acquired ?? [])].sort((a, b) => (a.on < b.on ? -1 : 1)),
      shelfPlays: [...shelfCounts.values()].reduce((s, n) => s + n, 0),
      shelfTop: topCounts(shelfCounts, 1)[0] ?? null,
      dustCollectors,
      announcements: collection?.announcements ?? 0,
    };
  }

  // ── Group ──
  const groupGames = new Map<string, number>();
  let groupMinutes = 0;
  for (const r of periodRows) {
    if (r.game_slug) {
      bump(groupGames, r.game_slug);
      groupMinutes += inputs.games[r.game_slug]?.minutes ?? 0;
    }
  }
  const groupVoted = new Map<string, number>();
  for (const v of votes) bump(groupVoted, v.slug);
  const monthCounts = new Map<string, number>();
  for (const n of nights) bump(monthCounts, String(monthOf(n.dateKey)));
  const busiest = topCounts(monthCounts, 1)[0];
  let biggestNight: GroupMetrics["biggestNight"] = null;
  for (const [dateKey, set] of attendeesByNight) {
    if (!biggestNight || set.size > biggestNight.people)
      biggestNight = { dateKey, people: set.size };
  }
  const attendees = new Set<string>();
  for (const set of attendeesByNight.values())
    for (const id of set) if (memberIds.has(id)) attendees.add(id);
  const group: GroupMetrics = {
    nights: nights.length,
    matches: periodUnits.length,
    sittings: periodRows.length,
    distinctGames: groupGames.size,
    minutes: groupMinutes,
    attendees: attendees.size,
    topGames: topCounts(groupGames, 5),
    topVoted: topCounts(groupVoted, 1)[0] ?? null,
    busiestMonth: busiest ? { month: Number(busiest.key), nights: busiest.count } : null,
    biggestNight,
    newGames: [...firstPlayGroup.values()].filter(within).length,
    votes: votes.length,
    onlineGames: inputs.online.filter((g) => within(localParts(g.atMs, tz).dateKey)).length,
    trainerReviews: inputs.trainerDays
      .filter((d) => within(d.dateKey))
      .reduce((s, d) => s + d.reviews, 0),
    presenceSince,
    historyBefore: allRows.some((r) => r.day < period.start),
  };

  return { members, group };
}

// ── Runs ────────────────────────────────────────────────────────────────

/** One step of a run: a win / a night attended, a loss / a night missed, a draw. */
export type RunMark = "on" | "off" | "tie";

/** The longest run of "on" marks, with a few marks either side of it. */
export interface RunWindow {
  marks: RunMark[];
  /** Where the run starts in `marks`. */
  from: number;
  length: number;
  /** The run's first and last day (YYYY-MM-DD), when known. */
  first: string | null;
  last: string | null;
}

const RUN_CONTEXT = 6;
const RUN_MARKS = 40;

/** The first longest run of "on" in `marks`, shown with up to six marks either side. */
export function longestRunWindow(
  marks: readonly RunMark[],
  days: readonly (string | null)[],
): RunWindow | null {
  let best = 0;
  let bestAt = -1;
  let run = 0;
  marks.forEach((m, i) => {
    run = m === "on" ? run + 1 : 0;
    if (run > best) {
      best = run;
      bestAt = i - run + 1;
    }
  });
  if (best === 0) return null;
  const around = Math.max(0, Math.min(RUN_CONTEXT, Math.floor((RUN_MARKS - best) / 2)));
  const start = Math.max(0, bestAt - around);
  const end = Math.min(marks.length, bestAt + best + around);
  return {
    marks: marks.slice(start, end).slice(0, RUN_MARKS),
    from: bestAt - start,
    length: best,
    first: days[bestAt] ?? null,
    last: days[bestAt + best - 1] ?? null,
  };
}

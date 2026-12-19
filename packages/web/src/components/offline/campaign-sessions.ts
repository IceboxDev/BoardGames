// A campaign's sessions, for the campaign night's thread: the locked nights
// of this campaign game that belong to the current night's campaign, in
// order, each with its party and the matches recorded on it. A won campaign,
// a long pause or an admin's say (`campaignStart`) starts a new campaign. Derived entirely from what the client
// already has — the calendar locks (each night's sealed vote winner or fixed
// game) and the game's match history — so the thread can never disagree with
// the calendar's campaign-night look.

import type { MatchRecord } from "@boardgames/core/history/types";
import { campaignNightFor } from "@boardgames/core/ical/campaign";
import { type CalendarLocks, nightDate } from "@boardgames/core/protocol";
import { variantConfigForSlug } from "../../games/match-variants";

export type SessionWhen = "past" | "tonight" | "upcoming";

export type CampaignSession = {
  nightKey: string;
  /** 1-based session number across the whole campaign. */
  n: number;
  when: SessionWhen;
  hostName: string | null;
  eventTime: string | null;
  /** Who is (or was) at the table, in RSVP order. */
  partyIds: string[];
  /** Matches of this game recorded on the night, in play order. */
  matches: MatchRecord[];
};

/** True when the night is a night of `slug`'s campaign. */
function isCampaignNightOf(slug: string, lock: CalendarLocks[string]): boolean {
  if (lock.redacted) return false;
  return campaignNightFor(lock.picksLockedAt, lock.topGameSlug)?.slug === slug;
}

function partyOf(lock: CalendarLocks[string]): string[] {
  if (lock.isPrivate && lock.seatedUserIds.length > 0) return lock.seatedUserIds;
  return Object.entries(lock.rsvps)
    .filter(([, status]) => status === "yes")
    .map(([id]) => id);
}

/**
 * A pause longer than this between two nights of the game starts a new
 * campaign, unless an admin said otherwise on the later night
 * (`campaignStart`). Half a year between two D&D nights is a new adventure,
 * not "session 3".
 */
export const CAMPAIGN_BREAK_DAYS = 90;

const DAY_MS = 86_400_000;
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(nightDate(b)) - Date.parse(nightDate(a))) / DAY_MS);

/** Why a campaign starts where it does. */
export type CampaignStartReason = "first" | "won" | "pause" | "admin";

export type CampaignThread = {
  /** The current night's campaign, numbered from its own first night. */
  sessions: CampaignSession[];
  /** Why the campaign starts on its first night. */
  startReason: CampaignStartReason;
  /** The last night of the campaign before this one, when there was one. */
  previousCampaignEnd: string | null;
};

/**
 * True when night `key` (after night `prev`) starts a new campaign: the
 * campaign was won by `prev` (`prevWon`), or a long pause; an admin's say
 * overrides both.
 */
function startsCampaign(
  prev: string,
  key: string,
  lock: CalendarLocks[string],
  prevWon: boolean,
): boolean {
  if (lock.campaignStart !== null) return lock.campaignStart;
  return prevWon || daysBetween(prev, key) > CAMPAIGN_BREAK_DAYS;
}

const isCoopWin = (m: MatchRecord) => m.outcome.kind === "coop" && m.outcome.outcome === "win";

export function campaignThread(
  slug: string,
  locks: CalendarLocks,
  currentKey: string,
  matches: readonly MatchRecord[],
): CampaignThread {
  const keys = Object.keys(locks).filter(
    (k) => k === currentKey || isCampaignNightOf(slug, locks[k]),
  );
  // Night keys sort as dates; a second night ("…_2") follows its first.
  keys.sort();
  // A campaign is won on the night its last mission is cleared, or — for a
  // game without numbered missions (D&D) — on a night with a co-op win.
  const missions = missionsOf(slug);
  let cleared = new Set<number>();
  const winsCampaign = (k: string): boolean => {
    const played = matches.filter((m) => m.dateKey === k && m.gameSlug === slug);
    if (missions.length === 0) return played.some(isCoopWin);
    for (const m of played) {
      const n = missionOfMatch(m);
      if (n !== null && isCoopWin(m)) cleared.add(n);
    }
    return missions.every((x) => cleared.has(x.n));
  };
  // Cut the nights into campaigns and keep the one tonight belongs to.
  let start = 0;
  let end = keys.length;
  let won = keys.length > 0 && winsCampaign(keys[0]);
  const wonBy: boolean[] = [won];
  for (let i = 1; i < keys.length; i++) {
    const starts = startsCampaign(keys[i - 1], keys[i], locks[keys[i]], won);
    if (starts) cleared = new Set();
    won = winsCampaign(keys[i]);
    wonBy.push(won);
    if (!starts) continue;
    if (keys[i] <= currentKey) start = i;
    else {
      end = i;
      break;
    }
  }
  const first = keys[start];
  const startReason: CampaignStartReason =
    start === 0
      ? "first"
      : locks[first]?.campaignStart === true
        ? "admin"
        : wonBy[start - 1]
          ? "won"
          : "pause";
  const sessions = keys.slice(start, end).map((k, i) => {
    const lock = locks[k];
    return {
      nightKey: k,
      n: i + 1,
      when: (k === currentKey ? "tonight" : k < currentKey ? "past" : "upcoming") as SessionWhen,
      hostName: lock.host?.name ?? null,
      eventTime: lock.eventTime ?? null,
      partyIds: partyOf(lock),
      matches: matches
        .filter((m) => m.dateKey === k && m.gameSlug === slug)
        // sortOrder runs newest first (a new match takes the lowest), so play
        // order is the reverse.
        .sort((a, b) => b.sortOrder - a.sortOrder || a.playedAt.localeCompare(b.playedAt)),
    };
  });
  return { sessions, startReason, previousCampaignEnd: start > 0 ? keys[start - 1] : null };
}

/** The sessions of the campaign the current night belongs to. */
export function campaignSessions(
  slug: string,
  locks: CalendarLocks,
  currentKey: string,
  matches: readonly MatchRecord[],
): CampaignSession[] {
  return campaignThread(slug, locks, currentKey, matches).sessions;
}

// ── Missions ──────────────────────────────────────────────────────────

export type Mission = { n: number; label: string };

/**
 * The game's numbered missions, when its match-history picker numbers them
 * ("#4 Training: First Day in the Field" → { n: 4, label: "Training: …" }).
 * Empty for games without numbered missions (D&D, most campaigns today).
 */
export function missionsOf(slug: string): Mission[] {
  const options = variantConfigForSlug(slug)?.options ?? [];
  const out: Mission[] = [];
  for (const o of options) {
    const m = /^#(\d+)\s+(.*)$/.exec(o.value);
    if (!m) return [];
    out.push({ n: Number(m[1]), label: m[2] });
  }
  return out;
}

/** The mission number a match was played on, from its stored scenario. */
export function missionOfMatch(m: MatchRecord): number | null {
  const scenario = m.outcome.kind === "one-vs-many" ? undefined : m.outcome.scenario;
  const hit = scenario ? /^#(\d+)\b/.exec(scenario) : null;
  return hit ? Number(hit[1]) : null;
}

// ── One chip per match ────────────────────────────────────────────────

export type MatchChip = { label: string; tone: "won" | "lost" | "neutral"; title: string };

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * A match in one chip: "#3 ✓" for a mission won, "#3 ✗" lost; otherwise the
 * result (a co-op's Won/Lost or score, a competitive match's winner).
 */
export function matchChip(m: MatchRecord): MatchChip {
  const mission = missionOfMatch(m);
  const o = m.outcome;
  const scenario = o.kind === "one-vs-many" ? undefined : o.scenario;
  const prefix = mission !== null ? `#${mission} ` : "";
  const title = [m.gameTitle, scenario].filter(Boolean).join(" · ");
  if (o.kind === "coop") {
    if (o.outcome === "win") return { label: `${prefix}✓`, tone: "won", title: `${title} — won` };
    if (o.outcome === "loss")
      return { label: `${prefix}✗`, tone: "lost", title: `${title} — lost` };
    if (o.score !== undefined) return { label: `${prefix}${o.score}`, tone: "neutral", title };
    return { label: prefix.trim() || "Played", tone: "neutral", title };
  }
  if (o.kind === "free-for-all") {
    const winner =
      o.players.find((p) => p.rank === 1) ?? [...o.players].sort((a, b) => b.score - a.score)[0];
    return {
      label: `${prefix}${winner ? firstName(winner.displayName) : "Played"}`,
      tone: "neutral",
      title,
    };
  }
  if (o.kind === "teams") {
    const won = o.winnerTeamIndices.map((i) => o.teams[i]).filter(Boolean);
    const lead = won[0]?.members[0];
    return {
      label: `${prefix}${lead ? `${firstName(lead.displayName)}'s team` : "Played"}`,
      tone: "neutral",
      title,
    };
  }
  return { label: prefix.trim() || "Played", tone: "neutral", title };
}

// ── The summary line under the campaign's name ────────────────────────

/** Missions cleared so far: distinct numbered missions with a won match. */
export function clearedMissions(sessions: readonly CampaignSession[]): Set<number> {
  const out = new Set<number>();
  for (const s of sessions) {
    if (s.when === "upcoming") continue;
    for (const m of s.matches) {
      const n = missionOfMatch(m);
      if (n !== null && m.outcome.kind === "coop" && m.outcome.outcome === "win") out.add(n);
    }
  }
  return out;
}

export function summaryLine(
  slug: string,
  sessions: readonly CampaignSession[],
  formatDay: (key: string) => string,
): string {
  const tonight = sessions.find((s) => s.when === "tonight");
  const first = sessions[0];
  if (!tonight || !first) return "";
  if (first === tonight) return `Session ${tonight.n} — the campaign starts tonight`;
  const missions = missionsOf(slug);
  const since = `since ${formatDay(nightDate(first.nightKey))}`;
  if (missions.length > 0) {
    const cleared = clearedMissions(sessions).size;
    const tries = missionAttempts(sessions);
    const inTries = tries > 0 ? ` in ${tries} ${tries === 1 ? "attempt" : "attempts"}` : "";
    return `Session ${tonight.n} · ${cleared} of ${missions.length} missions cleared${inTries} · ${since}`;
  }
  const logged = sessions
    .filter((s) => s.when !== "upcoming")
    .reduce((n, s) => n + s.matches.length, 0);
  return `Session ${tonight.n} · ${logged} ${logged === 1 ? "match" : "matches"} logged · ${since}`;
}

/**
 * Attempts so far, like the logbook's tally: every recorded match on a
 * numbered mission (tonight's included), or only those on mission `n`.
 */
export function missionAttempts(sessions: readonly CampaignSession[], n?: number): number {
  let count = 0;
  for (const s of sessions) {
    if (s.when === "upcoming") continue;
    for (const m of s.matches) {
      const mission = missionOfMatch(m);
      if (mission !== null && (n === undefined || mission === n)) count++;
    }
  }
  return count;
}

/** The next mission not yet cleared, when the game numbers its missions. */
export function nextMission(slug: string, sessions: readonly CampaignSession[]): Mission | null {
  const missions = missionsOf(slug);
  if (missions.length === 0) return null;
  const cleared = clearedMissions(sessions);
  return missions.find((m) => !cleared.has(m.n)) ?? null;
}

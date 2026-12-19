// Everything Wrapped is computed from: plain rows, loaded by the server
// (`server/src/lib/wrapped/load.ts`) for one period. No I/O happens past this
// point, so the whole compute is a pure function a fixture test can drive.
//
// Times are epoch ms (UTC); day keys are local calendar days (`YYYY-MM-DD`, in
// `period.timeZone`). Every list may contain rows outside the period where
// that is needed to tell what came BEFORE it (matches: a "first ever" play);
// the compute filters by period itself.

import type { MatchOutcome } from "../protocol/http/history.ts";

export type WrappedInputPeriod = {
  year: number;
  /** First day counted (inclusive, local). */
  start: string;
  /** Last day counted (inclusive, local). */
  end: string;
  /**
   * The last day there is data for: `end`, or today when the build runs
   * before it. Nights after it haven't happened; gaps stop here.
   */
  asOf: string;
  /** IANA zone the group's calendar lives in (day and hour buckets). */
  timeZone: string;
};

export type WrappedMemberInput = {
  id: string;
  name: string;
  image: string | null;
  /** When the account was made (ms). */
  createdAtMs: number;
  accentHex: string | null;
};

export type WrappedNightInput = {
  /** Night key: the date, or `date_2` for a second night that day. */
  dateKey: string;
  hostUserId: string | null;
  hostName: string | null;
  address: string | null;
  /** Hosted at the host's home (an unset flag on an older night counts as home). */
  hostAtHome: boolean;
  /** A known venue's name for the address (a club house), which beats the street. */
  placeName: string | null;
  private: boolean;
  /** Who the night was planned around (the lock's expected list / invitees). */
  expectedUserIds: readonly string[];
  /** When the night was first opened for votes (ms), if known. */
  openedAtMs: number | null;
};

export type WrappedRsvpInput = {
  dateKey: string;
  userId: string;
  status: "yes" | "no";
  atMs: number;
  auto: boolean;
};

/** A game vote that still stands (`game_requests`). */
export type WrappedVoteInput = {
  dateKey: string;
  userId: string;
  slug: string;
  reaction: "hype" | "teach" | "learn";
  atMs: number;
};

export type WrappedAvailabilityInput = {
  userId: string;
  /** The day marked (local). */
  dateKey: string;
  status: "can" | "maybe";
};

/**
 * One activity-log row, pre-parsed to what Wrapped reads. `page` is set for
 * page views; `dates` holds the days an availability diff ADDED; `previous`
 * an RSVP's earlier answer.
 */
export type WrappedActivityInput = {
  userId: string;
  type: string;
  atMs: number;
  page?: string;
  dates?: readonly string[];
  status?: string;
  previous?: string;
  /** Availability diffs: how many days it changed or took back. */
  corrections?: number;
  date?: string;
  on?: boolean;
};

export type WrappedMatchInput = {
  id: number;
  /** The night it was played at, or null when away from a game night. */
  dateKey: string | null;
  /** Loose ISO wall-clock time. */
  playedAt: string;
  slug: string | null;
  title: string;
  outcome: MatchOutcome;
};

export type WrappedOnlineSeatInput = {
  userId: string | null;
  kind: "human" | "ai";
  strategy: string | null;
  result: "win" | "loss" | "draw" | "moderator" | null;
};

export type WrappedOnlineGameInput = {
  id: number;
  slug: string;
  atMs: number;
  seats: readonly WrappedOnlineSeatInput[];
};

/** Trainer reviews, folded per member, deck and local day. */
export type WrappedTrainerDayInput = {
  userId: string;
  deck: string;
  dateKey: string;
  reviews: number;
  /** Cards seen for the first time that day. */
  introduced: number;
  /** Reviews graded as remembered. */
  correct: number;
};

export type WrappedDuetGameInput = {
  userIds: readonly string[];
  city: string;
  won: boolean;
  atMs: number;
};

export type WrappedCompanionInput = {
  userId: string;
  slug: string;
  atMs: number;
};

export type WrappedCollectionInput = {
  userId: string;
  /** Every slug the member owns today (expansions included). */
  owned: readonly string[];
  /** Copies whose `acquired_on` falls in the period — private to the owner. */
  acquired: readonly { slug: string; on: string }[];
  /** "I got X" announcements made in the period. */
  announcements: number;
};

export type WrappedPurchasePollInput = {
  id: number;
  closedAtMs: number | null;
  winnerSlug: string | null;
  votes: readonly { userId: string; slug: string }[];
};

export type WrappedChessImportInput = {
  userId: string;
  games: number;
  wins: number;
};

/** What Wrapped knows about a game (catalog + BGG snapshot). */
export type WrappedGameInfo = {
  title: string;
  /** BGG playing time, minutes. */
  minutes: number | null;
  /** BGG average weight 1–5. */
  weight: number | null;
  /** BGG subdomain ("Strategy", "Party", …) — the game's genre. */
  genre: string | null;
  /** BGG lists the "Hidden Roles" mechanic (Werewolf, The Resistance, Blood on the Clocktower…). */
  hiddenRoles: boolean;
};

/** An AI's difficulty, for "the hardest AI you beat". */
export type WrappedStrategyInfo = { label: string; tier: number; tierName: string };

export type WrappedInputs = {
  period: WrappedInputPeriod;
  /** Members who get a story (no guests, no internal accounts). */
  members: readonly WrappedMemberInput[];
  /** Every locked, not-cancelled night in the period. */
  nights: readonly WrappedNightInput[];
  rsvps: readonly WrappedRsvpInput[];
  votes: readonly WrappedVoteInput[];
  availability: readonly WrappedAvailabilityInput[];
  activity: readonly WrappedActivityInput[];
  /** EVERY recorded table match, the period's and before (first-ever plays). */
  matches: readonly WrappedMatchInput[];
  online: readonly WrappedOnlineGameInput[];
  trainerDays: readonly WrappedTrainerDayInput[];
  duet: readonly WrappedDuetGameInput[];
  companion: readonly WrappedCompanionInput[];
  collections: readonly WrappedCollectionInput[];
  purchasePolls: readonly WrappedPurchasePollInput[];
  chessImports: readonly WrappedChessImportInput[];
  /** EXIT night box votes in the period, per member. */
  exitVotes: readonly { userId: string; dateKey: string }[];
  /** Title/time/weight/genre per slug; a missing slug falls back to its match title. */
  games: Readonly<Record<string, WrappedGameInfo>>;
  /** `${slug}:${strategyId}` → difficulty. */
  strategies: Readonly<Record<string, WrappedStrategyInfo>>;
  /** Every member's display info, guests included (people slides name). */
  people: Readonly<Record<string, { name: string; image: string | null }>>;
};

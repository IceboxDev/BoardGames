// Pure helpers extracted from RecordMatchModal so the (kind A → kind B)
// participant-carry-over matrix and the per-kind validation rules can be
// tested without spinning up the modal itself. Nothing here touches React,
// the query cache, or the network — every function is a pure transform.

import {
  challengeTierIndex,
  inferQuiztopiaOutcome,
  QUIZTOPIA_BUILDINGS,
  QUIZTOPIA_SLUG,
  quiztopiaLossAt,
} from "@boardgames/core/history/coop-challenge";
import { describeDecryptoRecordError } from "@boardgames/core/history/decrypto-tokens";
import { describeRoundScoresError } from "@boardgames/core/history/round-scores";
import {
  describeScoreRaceError,
  isRaceTotalsOnly,
  scoreRaceForSlug,
} from "@boardgames/core/history/score-race";
import { TRIVIAL_PURSUIT_SLUG } from "@boardgames/core/history/trivial-pursuit";
import type {
  MatchKind,
  MatchOutcome,
  MatchOutcomeCoop,
  MatchOutcomeFreeForAll,
  MatchOutcomeLastStanding,
  MatchOutcomeOneVsMany,
  MatchOutcomeTeams,
  Participant,
} from "@boardgames/core/history/types";
import { nightDate } from "@boardgames/core/protocol";
import { isClocktowerTraveller } from "../../games/blood-on-the-clocktower/characters";
import { coopLeaderRole } from "../../games/match-kinds";
import { JAIPUR_BEST_OF_ONE } from "../../games/match-variants";
import { coopMaxScoreForSlug, isSingleWinnerFfa, isWinDrawLossFfa } from "../../games/score-config";
import { isVillainousSlug } from "../../games/villainous/villains";
import { dateKey } from "../../lib/offline-availability";
import { isDndSlug } from "./dnd";
import { DURAK_SLUG, describeDurakError } from "./durak-record";
import {
  describeSensoFfaError,
  describeSensoTeamsError,
  isSensoSlug,
} from "./forms/senso-standings";

/** Current timestamp as an ISO string. Wrapped so tests can stub it. */
export function isoNow(): string {
  return new Date().toISOString();
}

/**
 * Build a fresh outcome of the given kind, seeded with a flat participant
 * list. Used both for the create-mode initial state and as the destination
 * shape when the user flips kind mid-form.
 */
export function emptyOutcome(kind: MatchKind, prefill: Participant[]): MatchOutcome {
  switch (kind) {
    case "free-for-all":
      return {
        kind,
        players: prefill.map((p) => ({ ...p, score: 0 })),
      };
    case "teams":
      // Drop the whole pre-filled roster into team 0 so the admin can split it
      // into actual teams from there. For ClocktowerForm / WerewolfForm — which
      // read every team's members as a single roster — this puts them all in
      // the per-player role picker immediately.
      return {
        kind,
        teams: [{ members: prefill.map((p) => ({ ...p })) }, { members: [] }],
        winnerTeamIndices: [],
      };
    case "last-standing":
      return { kind, players: prefill.map((p) => ({ ...p })) };
    case "coop":
      return { kind, participants: prefill.map((p) => ({ ...p })), outcome: "win" };
    case "one-vs-many":
      return {
        kind,
        solo: { userId: "", displayName: "" },
        team: { members: [] },
        winnerSide: "team",
      };
  }
}

/** The wire cap on `scenario` (`z.string().max(64)` on every kind in history.ts). */
export const SCENARIO_MAX_LENGTH = 64;

/**
 * Read the per-game variant tag (`scenario`) off an outcome. one-vs-many is the
 * only kind without that field, so it always reads as undefined.
 */
export function getScenario(outcome: MatchOutcome): string | undefined {
  return outcome.kind === "one-vs-many" ? undefined : outcome.scenario;
}

/**
 * Set (or clear, when `scenario` is undefined) the variant tag on an outcome.
 * one-vs-many has no scenario field so it's returned untouched. Shared by the
 * variant picker and the modal's default-seeding so the write is identical.
 */
export function applyScenario(outcome: MatchOutcome, scenario: string | undefined): MatchOutcome {
  if (outcome.kind === "one-vs-many") return outcome;
  const { scenario: _drop, ...rest } = outcome;
  return scenario === undefined ? (rest as MatchOutcome) : ({ ...rest, scenario } as MatchOutcome);
}

/**
 * Convert the modal's local state into the wire-shaped create input. Mostly a
 * shallow projection plus the trim-empty-to-null trick on notes that the
 * server-side schema requires.
 */
export function toCreateInput(state: {
  dateKey: string | null;
  playedAt: string;
  gameSlug: string | null;
  gameTitle: string;
  outcome: MatchOutcome;
  notes: string;
}) {
  return {
    dateKey: state.dateKey,
    playedAt: state.playedAt,
    gameSlug: state.gameSlug,
    gameTitle: state.gameTitle,
    outcome: state.outcome,
    notes: state.notes.trim() ? state.notes.trim() : null,
  };
}

/**
 * Sort the game-night dropdown: today and past nights only (newest → oldest,
 * a date's first night before its second). Future-dated locks are filtered
 * out — you can't record a match for a game night that hasn't happened yet.
 * Keys are NIGHT keys (`date` or `date_2`), so the cut-off compares the
 * night's date, and "today" is the local calendar day like the calendar's.
 */
export function sortLockKeys(keys: string[]): string[] {
  const today = dateKey(new Date());
  return keys
    .filter((k) => nightDate(k) <= today)
    .sort((a, b) => nightDate(b).localeCompare(nightDate(a)) || a.localeCompare(b));
}

/**
 * The day a standalone match belongs to — its UTC date, the same key the
 * history page groups standalone days by (`HistoryPage`'s `dayLabelOf`).
 */
export function standaloneDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

/**
 * A standalone match stores a day, not a time (the card shows none): noon UTC
 * of `day`, so it lands in that day's group from any timezone.
 */
export function standaloneDayToIso(day: string): string {
  return `${day}T12:00:00.000Z`;
}

/** Everyone who took part in these matches — players and moderators — in first-seen order. */
export function attendeesOf(matches: readonly { outcome: MatchOutcome }[]): Participant[] {
  const seen = new Map<string, Participant>();
  for (const m of matches) {
    const moderator =
      m.outcome.kind === "teams" || m.outcome.kind === "coop" ? m.outcome.moderator : undefined;
    const people = [...flatParticipants(m.outcome), ...(moderator ? [moderator] : [])];
    for (const p of people) {
      if (!seen.has(p.userId)) {
        seen.set(p.userId, { userId: p.userId, displayName: p.displayName });
      }
    }
  }
  return [...seen.values()];
}

/** Convert an ISO timestamp to the local-tz string `<input type="datetime-local">` expects. */
export function isoToLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const tz = d.getTimezoneOffset();
  const local = new Date(d.getTime() - tz * 60_000);
  return local.toISOString().slice(0, 16);
}

/** Inverse of `isoToLocalInput`. Falls back to now() when the input is empty / invalid. */
export function localInputToIso(local: string): string {
  if (!local) return new Date().toISOString();
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  return d.toISOString();
}

/**
 * Pre-flight check run before we hit the wire schema. The Zod request schema
 * is correct but the errors it surfaces ("Invalid input" at
 * `outcome.winnerTeamIndices`) are useless to a human. Catch the empty/missing
 * cases here so the admin gets actionable feedback instead.
 */
export function describeOutcomeError(
  outcome: MatchOutcome,
  gameSlug: string | null,
): string | null {
  // Multi-select variants join into one `scenario` string capped at 64 on the
  // wire (history.ts); a long expansion list would otherwise fail at save
  // time with an unreadable schema error.
  const scenario = getScenario(outcome);
  if (scenario && scenario.length > SCENARIO_MAX_LENGTH) {
    return "Too many expansions for one match — untick a few";
  }
  switch (outcome.kind) {
    case "free-for-all":
      if (isVillainousSlug(gameSlug)) return describeVillainousError(outcome);
      if (gameSlug === "lovecraft-letter") return describeLovecraftLetterError(outcome);
      if (isWinDrawLossFfa(gameSlug)) return describeWinDrawLossError(outcome);
      if (isSingleWinnerFfa(gameSlug)) return describeSingleWinnerError(outcome);
      if (gameSlug === "jaipur") return describeJaipurError(outcome);
      if (scoreRaceForSlug(gameSlug)) return describeRaceError(outcome, gameSlug);
      if (isSensoSlug(gameSlug)) return describeSensoFfaError(outcome);
      if (outcome.players.length < 2) return "Add at least two players";
      return null;
    case "teams":
      if (isSensoSlug(gameSlug)) return describeSensoTeamsError(outcome);
      if (gameSlug === "blood-on-the-clocktower") return describeClocktowerError(outcome);
      if (gameSlug === "one-night-ultimate-werewolf") return describeWerewolfError(outcome);
      if (gameSlug === "the-resistance") return describeResistanceError(outcome);
      if (gameSlug === "decrypto") return describeDecryptoError(outcome);
      if (gameSlug === TRIVIAL_PURSUIT_SLUG) return describeTrivialPursuitTeamsError(outcome);
      return describeGenericTeamsError(outcome);
    case "last-standing":
      if (gameSlug === DURAK_SLUG) return describeDurakError(outcome);
      if (outcome.players.length < 2) return "Add at least two players";
      if (outcome.players.every((p) => p.eliminationOrder !== undefined))
        return "At least one player must survive";
      return null;
    case "coop":
      if (isDndSlug(gameSlug)) return describeDndError(outcome);
      if (outcome.participants.length < 1) return "Add at least one participant";
      // Quiztopia: only difficulty + the buildings split are entered; the
      // win/loss is IMPLIED (reaching the tier's required count wins) and the
      // form stamps it, so validation checks the counts are complete, within
      // the tier's real bounds, and consistent with the stamped outcome.
      if (gameSlug === QUIZTOPIA_SLUG) {
        const tier = challengeTierIndex(QUIZTOPIA_SLUG, outcome.difficulty);
        if (tier === null) return "Pick the difficulty";
        if (outcome.score === undefined || outcome.opponentScore === undefined)
          return "Enter buildings won and lost";
        if (outcome.score + outcome.opponentScore > QUIZTOPIA_BUILDINGS)
          return `Won + lost can't exceed ${QUIZTOPIA_BUILDINGS} buildings`;
        if (outcome.opponentScore > quiztopiaLossAt(tier))
          return `The game ends lost at ${quiztopiaLossAt(tier)} buildings lost on this difficulty`;
        const inferred = inferQuiztopiaOutcome(
          outcome.difficulty,
          outcome.score,
          outcome.opponentScore,
        );
        if (inferred !== null && outcome.outcome !== inferred)
          return "Buildings don't match the recorded result — re-check the counts";
      }
      {
        // Scored co-ops (Just One, Medical Mysteries) bank a team score
        // instead of a win/loss — require it and keep it within the game's max.
        const max = coopMaxScoreForSlug(gameSlug);
        if (max !== undefined) {
          if (outcome.score === undefined) return `Enter the team score (0–${max})`;
          if (outcome.score < 0 || outcome.score > max) return `Score must be between 0 and ${max}`;
        }
      }
      {
        const leader = coopLeaderRole(gameSlug);
        if (leader && !outcome.participants.some((p) => p.role === leader.label))
          return `Pick the ${leader.label.toLowerCase()}`;
      }
      return null;
    case "one-vs-many":
      if (!outcome.solo.userId) return "Pick the solo player";
      if (outcome.team.members.length < 1) return "Add at least one team player";
      return null;
  }
}

/**
 * D&D is a co-op with a required campaign / one-shot name. Resolution is
 * optional — an "ongoing" session (no win/loss recorded yet) is valid; it just
 * continues next time. Per-player death is optional metadata, never required.
 */
export function describeDndError(outcome: MatchOutcomeCoop): string | null {
  if (!outcome.campaign || outcome.campaign.trim().length === 0) {
    return "Name the campaign or one-shot";
  }
  if (outcome.participants.length < 1) return "Add at least one player";
  return null;
}

/**
 * Villainous is a point-less free-for-all: every player must be tagged with the
 * villain they played, and exactly one of them wins (marked `rank: 1`).
 */
export function describeVillainousError(outcome: MatchOutcomeFreeForAll): string | null {
  if (outcome.players.length < 2) return "Add at least two players";
  const noVillain = outcome.players.find((p) => !p.role);
  if (noVillain) return `Pick a villain for ${noVillain.displayName}`;
  const winners = outcome.players.filter((p) => p.rank === 1);
  if (winners.length === 0) return "Crown the player who won";
  if (winners.length > 1) return "Only one player can win Villainous";
  return null;
}

/**
 * Lovecraft Letter is a point-less free-for-all: exactly one winner (`rank: 1`),
 * no scores. The win condition is the scenario, picked in the variant picker.
 */
export function describeLovecraftLetterError(outcome: MatchOutcomeFreeForAll): string | null {
  if (outcome.players.length < 2) return "Add at least two players";
  const winners = outcome.players.filter((p) => p.rank === 1);
  if (winners.length === 0) return "Crown the player who won";
  if (winners.length > 1) return "Only one player can win";
  if (!winners[0].role) return `Pick how ${winners[0].displayName} won`;
  return null;
}

/**
 * Jaipur: a strictly two-player game. The Standard format is a best-of-three
 * recorded round by round (JaipurForm keeps `roundScores`/`score`/`rank`/
 * `roundTiebreaks` in sync, so by save time the actionable gaps are "nothing
 * entered yet" and the shared core validator's specific per-round messages —
 * a round with no rupees, a tie missing its bonus/goods token counts, seals
 * split 1–1 over two rounds). The "Best of 1" format is a plain scored round
 * with the generic free-for-all semantics.
 */
export function describeJaipurError(outcome: MatchOutcomeFreeForAll): string | null {
  if (outcome.players.length !== 2) return "Jaipur is a two-player game — pick exactly two";
  if (outcome.scenario === JAIPUR_BEST_OF_ONE) return null;
  const untouched = outcome.players.every((p) => (p.roundScores ?? []).every((s) => s === 0));
  if (outcome.players.some((p) => p.roundScores === undefined) || untouched) {
    return "Enter each round's rupees";
  }
  return describeRoundScoresError(outcome);
}

/**
 * Take 5 / Bandit: hands are entered one by one until a total crosses the
 * game's limit (ScoreRaceForm). A record from before hand-by-hand entry —
 * final totals only, no hands — stays valid so old matches can still be
 * edited; a fresh one must reach the end of the game.
 */
export function describeRaceError(
  outcome: MatchOutcomeFreeForAll,
  gameSlug: string | null,
): string | null {
  if (outcome.players.length < 2) return "Add at least two players";
  const race = scoreRaceForSlug(gameSlug);
  if (!race) return null;
  if (isRaceTotalsOnly(outcome.players)) return null;
  return describeScoreRaceError(race, outcome);
}

/**
 * A different game was picked: drop a score-race record (Take 5 / Bandit
 * hands) the new game's form wouldn't keep in step with the scores.
 */
export function stripRaceRounds(outcome: MatchOutcome): MatchOutcome {
  if (outcome.kind !== "free-for-all" || !outcome.players.some((p) => p.raceRounds)) {
    return outcome;
  }
  return { ...outcome, players: outcome.players.map(({ raceRounds: _drop, ...p }) => p) };
}

/**
 * Chess / Connect 4: a point-less duel recorded as win/draw/loss. Either
 * exactly one player is crowned (`rank: 1`) or the game is a draw — never
 * neither, never both (the form clears ranks when the draw is toggled on).
 */
export function describeWinDrawLossError(outcome: MatchOutcomeFreeForAll): string | null {
  if (outcome.players.length < 2) return "Add at least two players";
  if (outcome.draw) return null;
  const winners = outcome.players.filter((p) => p.rank === 1);
  if (winners.length === 0) return "Crown the winner — or call it a draw";
  if (winners.length > 1) return "Only one player can win";
  return null;
}

/**
 * Plain single-winner games (Unstable Unicorns): a point-less free-for-all
 * with exactly one crowned player (`rank: 1`) and no draw.
 */
export function describeSingleWinnerError(outcome: MatchOutcomeFreeForAll): string | null {
  if (outcome.players.length < 2) return "Add at least two players";
  const winners = outcome.players.filter((p) => p.rank === 1);
  if (winners.length === 0) return "Crown the player who won";
  if (winners.length > 1) return "Only one player can win";
  return null;
}

/** Trivial Pursuit in teams: the generic checks, and exactly ONE winning team. */
export function describeTrivialPursuitTeamsError(outcome: MatchOutcomeTeams): string | null {
  const generic = describeGenericTeamsError(outcome);
  if (generic) return generic;
  if (outcome.winnerTeamIndices.length > 1) return "Only one team can win";
  return null;
}

export function describeGenericTeamsError(outcome: MatchOutcomeTeams): string | null {
  const empty = outcome.teams.findIndex((t) => t.members.length === 0);
  if (empty !== -1) return `Team ${empty + 1} needs at least one player`;
  if (outcome.winnerTeamIndices.length === 0) return "Pick at least one winning team";
  return null;
}

/**
 * The Resistance: team 0 is the Resistance Operatives, team 1 the Spies. Both
 * sides need at least one player and exactly one side wins.
 */
/**
 * Decrypto: two teams (White = 0, Black = 1) and a round-by-round token
 * record from which the winner is DERIVED — nothing is picked by hand except
 * the keyword-guess tiebreaker when the points tie. The heavy lifting lives
 * in core (`describeDecryptoRecordError`) so client, wire schema, and server
 * agree.
 */
export function describeDecryptoError(outcome: MatchOutcomeTeams): string | null {
  const [white, black] = outcome.teams;
  if (!white || white.members.length === 0) return "Add at least one White-team player";
  if (!black || black.members.length === 0) return "Add at least one Black-team player";
  if (!outcome.decryptoRounds || outcome.decryptoRounds.length === 0) {
    return "Record the tokens round by round";
  }
  return describeDecryptoRecordError(outcome);
}

export function describeResistanceError(outcome: MatchOutcomeTeams): string | null {
  const [resistance, spies] = outcome.teams;
  if (!resistance || resistance.members.length === 0)
    return "Add at least one Resistance Operative";
  if (!spies || spies.members.length === 0) return "Add at least one Spy";
  if (outcome.winnerTeamIndices.length === 0) return "Pick the winning side";
  return null;
}

export function describeWerewolfError(outcome: MatchOutcomeTeams): string | null {
  const allMembers = outcome.teams.flatMap((t) => t.members);
  if (allMembers.length === 0) return "Add players";
  const unassigned = allMembers.find((m) => !m.role);
  if (unassigned) return `Pick a role for ${unassigned.displayName}`;
  if (outcome.teams.length < 2)
    return "Match needs at least one Werewolf, Minion, or Tanner besides Village";
  if (outcome.winnerTeamIndices.length === 0)
    return "No winning team — adjust roles or vote-outs so a side wins";
  return null;
}

export function describeClocktowerError(outcome: MatchOutcomeTeams): string | null {
  const allMembers = outcome.teams.flatMap((t) => t.members);
  if (allMembers.length === 0) return "Add players";
  const unassigned = allMembers.find((m) => !m.role);
  if (unassigned) return `Pick a character for ${unassigned.displayName}`;
  // Travellers sit on the side the Storyteller gave them, but a town still
  // needs a resident on each side — a Demon and someone to hunt it.
  const [good, evil] = outcome.teams;
  const residents = (t: MatchOutcomeTeams["teams"][number] | undefined) =>
    (t?.members ?? []).filter((m) => !isClocktowerTraveller(m.role));
  if (residents(good).length === 0) return "At least one good player is required";
  if (residents(evil).length === 0) return "At least one evil player is required";
  if (outcome.winnerTeamIndices.length === 0) return "Pick the winning side";
  return null;
}

/**
 * Pull whatever participants the user has already selected into the new kind's
 * shape so we don't lose work when they flip the type. Only safe across kinds
 * that operate on a flat list of players (free-for-all, last-standing, coop).
 * Teams and one-vs-many start fresh because their slots are structurally
 * different.
 */
export function carryOverParticipants(nextKind: MatchKind, prev: MatchOutcome): MatchOutcome {
  const flat = flatParticipants(prev);
  return applyParticipants(nextKind, emptyOutcome(nextKind, flat), flat);
}

export function flatParticipants(outcome: MatchOutcome): Participant[] {
  switch (outcome.kind) {
    case "free-for-all":
    case "last-standing":
      return outcome.players.map((p) => ({ userId: p.userId, displayName: p.displayName }));
    case "teams":
      return outcome.teams.flatMap((t) => t.members);
    case "coop":
      // Bare players: a captain or a D&D casualty belongs to the game it was
      // recorded for, not the next one picked.
      return outcome.participants.map((p) => ({ userId: p.userId, displayName: p.displayName }));
    case "one-vs-many":
      return [
        ...(outcome.solo.userId
          ? [{ userId: outcome.solo.userId, displayName: outcome.solo.displayName }]
          : []),
        ...outcome.team.members,
      ];
  }
}

export function applyParticipants(
  kind: MatchKind,
  base: MatchOutcome,
  participants: Participant[],
): MatchOutcome {
  switch (kind) {
    case "free-for-all": {
      const ffa = base as MatchOutcomeFreeForAll;
      const byId = new Map(ffa.players.map((p) => [p.userId, p] as const));
      return {
        ...ffa,
        // Keep score/role/rank for players that remain (Villainous villain +
        // winner survive a game-night re-prefill); refresh name from the picker.
        players: participants.map((p) => {
          const prev = byId.get(p.userId);
          return prev ? { ...prev, ...p } : { ...p, score: 0 };
        }),
      };
    }
    case "last-standing": {
      const ls = base as MatchOutcomeLastStanding;
      const prevById = new Map(ls.players.map((p) => [p.userId, p] as const));
      return {
        ...ls,
        players: participants.map((p) => {
          const prev = prevById.get(p.userId);
          return {
            ...p,
            ...(prev?.eliminationOrder !== undefined
              ? { eliminationOrder: prev.eliminationOrder }
              : {}),
            ...(prev?.survivorRank !== undefined ? { survivorRank: prev.survivorRank } : {}),
          };
        }),
      };
    }
    case "coop":
      return { ...(base as MatchOutcomeCoop), participants };
    case "teams": {
      // Re-load the picked-night's roster into team 0 (or team 1 if the form
      // already has team-1 members alongside an empty team 0 — preserves edits
      // the admin already made). Roles get carried over when the same userId
      // re-appears so we don't wipe a partially-assigned Clocktower/Werewolf
      // form on a re-prefill.
      const teamsBase = base as MatchOutcomeTeams;
      const existingByUserId = new Map(
        teamsBase.teams.flatMap((t) => t.members.map((m) => [m.userId, m] as const)),
      );
      const dumpInto =
        teamsBase.teams[0].members.length === 0 && teamsBase.teams[1]?.members.length ? 1 : 0;
      const teams = teamsBase.teams.map((t, i) => {
        if (i !== dumpInto) return t;
        return {
          ...t,
          members: participants.map((p) => existingByUserId.get(p.userId) ?? p),
        };
      });
      return { ...teamsBase, teams };
    }
    case "one-vs-many":
      // one-vs-many's structure (solo + team) isn't a flat list, so we keep
      // whatever the user already has. flatParticipants/carryOver still works
      // for transitions OUT of one-vs-many — only the inverse skips the merge.
      return base as MatchOutcomeOneVsMany;
  }
}

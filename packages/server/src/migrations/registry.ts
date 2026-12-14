// The ordered list of every migration, ever. Append-only.
//
// To change the schema: create `NNNN-name.ts` exporting a `Migration` with the
// next version, then append it here. Never edit or reorder a migration that has
// shipped — the runner records each migration's checksum and refuses to start
// if an applied migration's definition changed.

import { baseline } from "./0001-baseline.ts";
import { dropTestDummy } from "./0002-drop-test-dummy.ts";
import { onlineMode } from "./0003-online-mode.ts";
import { matchSortOrder } from "./0004-match-sort-order.ts";
import { userProfiles } from "./0005-user-profiles.ts";
import { dndCampaigns } from "./0006-dnd-campaigns.ts";
import { dndCharacters } from "./0007-dnd-characters.ts";
import { dndNpcs } from "./0008-dnd-npcs.ts";
import { matchClientId } from "./0009-match-client-id.ts";
import { availabilityDays } from "./0010-availability-days.ts";
import { fkLockedDates } from "./0011-fk-locked-dates.ts";
import { fkRsvpsGameRequests } from "./0012-fk-rsvps-game-requests.ts";
import { fkUserOwned } from "./0013-fk-user-owned.ts";
import { dndPartiesNodesFiles } from "./0014-dnd-parties-nodes-files.ts";
import { dndNodeTemplates } from "./0015-dnd-node-templates.ts";
import { dndNodeTypes } from "./0016-dnd-node-types.ts";
import { dndDangerTables } from "./0017-dnd-danger-tables.ts";
import { dndHistory } from "./0018-dnd-history.ts";
import { dndCombats } from "./0019-dnd-combats.ts";
import { dndNodeLinks } from "./0020-dnd-node-links.ts";
import { dndCampaignKindCharacterState } from "./0021-dnd-campaign-kind-character-state.ts";
import { villainousSplit } from "./0022-villainous-split.ts";
import { activityLog } from "./0023-activity-log.ts";
import { matchParticipants } from "./0024-match-participants.ts";
import { campaignResultBackfill } from "./0025-campaign-result-backfill.ts";
import { userDevices } from "./0026-user-devices.ts";
import { exitGameVotes } from "./0027-exit-game-votes.ts";
import { cardDeckInventory } from "./0028-card-deck-inventory.ts";
import { collectionManager } from "./0029-collection-manager.ts";
import { ownershipAnnouncements } from "./0030-ownership-announcements.ts";
import { collectionContainers } from "./0031-collection-containers.ts";
import { collectionExtraBoxes } from "./0032-collection-extra-boxes.ts";
import { skillRatings } from "./0033-skill-ratings.ts";
import { skillGreetings } from "./0034-skill-greetings.ts";
import { lockedDatesSoftUnlock } from "./0035-locked-dates-soft-unlock.ts";
import { purchasePolls } from "./0036-purchase-polls.ts";
import { userTheme } from "./0037-user-theme.ts";
import { adminActivitySeen } from "./0038-admin-activity-seen.ts";
import { purchaseArrivals } from "./0039-purchase-arrivals.ts";
import { adminAwayDays } from "./0040-admin-away-days.ts";
import { privateNights } from "./0041-private-nights.ts";
import { quiztopiaTrainer } from "./0042-quiztopia-trainer.ts";
import { trainerDecks } from "./0043-trainer-decks.ts";
import { dropTournamentGames } from "./0044-drop-tournament-games.ts";
import { dropTournaments } from "./0045-drop-tournaments.ts";
import { matchOutcomes } from "./0046-match-outcomes.ts";
import { activityEventTime } from "./0047-activity-event-time.ts";
import { purchasePollTheme } from "./0048-purchase-poll-theme.ts";
import { quiztopiaWikiReadLog } from "./0049-quiztopia-wiki-read-log.ts";
import { quiztopiaReports } from "./0050-quiztopia-reports.ts";
import { onboarding } from "./0051-onboarding.ts";
import { goReviews } from "./0052-go-reviews.ts";
import { companionRecords } from "./0053-companion-records.ts";
import { replaySeatsModerator } from "./0054-replay-seats-moderator.ts";
import { chessTrainer } from "./0055-chess-trainer.ts";
import { chessFarm } from "./0056-chess-farm.ts";
import { chessTrainerLibrary } from "./0057-chess-trainer-library.ts";
import { chessEvalStage } from "./0058-chess-eval-stage.ts";
import { gameRequestHeadcount } from "./0059-game-request-headcount.ts";
import { chessEvalPopularity } from "./0060-chess-eval-popularity.ts";
import { quizPlatform } from "./0061-quiz-platform.ts";
import { quizReportsRussian } from "./0062-quiz-reports-russian.ts";
import { quizFactRedirects } from "./0063-quiz-fact-redirects.ts";
import { chessExplorerCache } from "./0064-chess-explorer-cache.ts";
import { quizReportLinks } from "./0065-quiz-report-links.ts";
import { adminPicks } from "./0066-admin-picks.ts";
import { fixedGame } from "./0067-fixed-game.ts";
import { duetCampaigns } from "./0068-duet-campaigns.ts";
import { siteHibernation } from "./0069-site-hibernation.ts";
import { nonDrinker } from "./0070-non-drinker.ts";
import { adminMemberNotes } from "./0071-admin-member-notes.ts";
import { wrapped } from "./0072-wrapped.ts";
import { quizCapture } from "./0073-quiz-capture.ts";
import { dndSolo } from "./0074-dnd-solo.ts";
import { quizCaptureCategory } from "./0075-quiz-capture-category.ts";
import { quizCapturePictures } from "./0076-quiz-capture-pictures.ts";
import { aiCalls } from "./0077-ai-calls.ts";
import { bgaAccounts } from "./0078-bga-accounts.ts";
import { reservedSeats } from "./0079-reserved-seats.ts";
import { dndGroupRuns } from "./0080-dnd-group-runs.ts";
import { extraGuests } from "./0081-extra-guests.ts";
import { campaignStart } from "./0082-campaign-start.ts";
import type { Migration } from "./types.ts";

export const migrations: readonly Migration[] = [
  baseline,
  dropTestDummy,
  onlineMode,
  matchSortOrder,
  userProfiles,
  dndCampaigns,
  dndCharacters,
  dndNpcs,
  matchClientId,
  availabilityDays,
  fkLockedDates,
  fkRsvpsGameRequests,
  fkUserOwned,
  dndPartiesNodesFiles,
  dndNodeTemplates,
  dndNodeTypes,
  dndDangerTables,
  dndHistory,
  dndCombats,
  dndNodeLinks,
  dndCampaignKindCharacterState,
  villainousSplit,
  activityLog,
  matchParticipants,
  campaignResultBackfill,
  userDevices,
  exitGameVotes,
  cardDeckInventory,
  collectionManager,
  ownershipAnnouncements,
  collectionContainers,
  collectionExtraBoxes,
  skillRatings,
  skillGreetings,
  lockedDatesSoftUnlock,
  purchasePolls,
  userTheme,
  adminActivitySeen,
  purchaseArrivals,
  adminAwayDays,
  privateNights,
  quiztopiaTrainer,
  trainerDecks,
  dropTournamentGames,
  dropTournaments,
  matchOutcomes,
  activityEventTime,
  purchasePollTheme,
  quiztopiaWikiReadLog,
  quiztopiaReports,
  onboarding,
  goReviews,
  companionRecords,
  replaySeatsModerator,
  chessTrainer,
  chessFarm,
  chessTrainerLibrary,
  chessEvalStage,
  gameRequestHeadcount,
  chessEvalPopularity,
  quizPlatform,
  quizReportsRussian,
  quizFactRedirects,
  chessExplorerCache,
  quizReportLinks,
  adminPicks,
  fixedGame,
  duetCampaigns,
  siteHibernation,
  nonDrinker,
  adminMemberNotes,
  wrapped,
  quizCapture,
  dndSolo,
  quizCaptureCategory,
  quizCapturePictures,
  aiCalls,
  bgaAccounts,
  reservedSeats,
  dndGroupRuns,
  extraGuests,
  campaignStart,
];

/**
 * Fail loudly at module load if the registry is malformed. These invariants are
 * what the runner relies on: versions start at 1, are contiguous and ascending,
 * names are unique, and every statement is a single non-empty SQL statement
 * (libsql `batch` rejects multi-statement strings).
 */
function validateRegistry(list: readonly Migration[]): void {
  const seenVersions = new Set<number>();
  const seenNames = new Set<string>();

  list.forEach((m, i) => {
    const expected = i + 1;
    if (m.version !== expected) {
      throw new Error(
        `migrations registry: entry at index ${i} has version ${m.version}, expected ${expected} (versions must start at 1 and be contiguous & ascending)`,
      );
    }
    if (seenVersions.has(m.version)) {
      throw new Error(`migrations registry: duplicate version ${m.version}`);
    }
    seenVersions.add(m.version);

    if (!m.name.trim()) {
      throw new Error(`migrations registry: version ${m.version} has an empty name`);
    }
    if (seenNames.has(m.name)) {
      throw new Error(`migrations registry: duplicate name "${m.name}"`);
    }
    seenNames.add(m.name);

    if (m.statements.length === 0) {
      throw new Error(`migrations registry: version ${m.version} (${m.name}) has no statements`);
    }
    m.statements.forEach((sql, j) => {
      const trimmed = sql.trim().replace(/;+\s*$/, "");
      if (!trimmed) {
        throw new Error(
          `migrations registry: version ${m.version} (${m.name}) statement ${j} is empty`,
        );
      }
      if (trimmed.includes(";")) {
        throw new Error(
          `migrations registry: version ${m.version} (${m.name}) statement ${j} contains multiple statements (a ';'). Split it into separate array entries.`,
        );
      }
    });
  });
}

validateRegistry(migrations);

export const LATEST_VERSION = migrations.length;

export const qk = {
  inventory: (userId: string | null | undefined) => ["inventory", userId] as const,
  adminUsers: () => ["admin", "users"] as const,
  adminUserInventory: (targetUserId: string) => ["admin", "user-inventory", targetUserId] as const,
  adminUserNewSlugs: (targetUserId: string) => ["admin", "user-new-slugs", targetUserId] as const,
  adminPendingInventory: () => ["admin", "pending-inventory"] as const,
  /** Site hibernation status, per signed-in user (it says whether THEY may go online). */
  siteStatus: (userId: string | null | undefined) => ["site", "status", userId ?? null] as const,
  adminSiteLog: () => ["admin", "site", "log"] as const,
  adminSitePreview: () => ["admin", "site", "preview"] as const,
  availability: (userId: string | null | undefined) => ["availability", userId] as const,
  availabilityCounts: () => ["availability", "counts"] as const,
  calendarLocks: () => ["calendar", "locks"] as const,
  hostStats: () => ["calendar", "host-stats"] as const,
  availableGames: (date: string | null) => ["calendar", "games", date] as const,
  /** Prefix of every night's picker payload — for invalidating them all. */
  availableGamesAll: () => ["calendar", "games"] as const,
  exitNight: (date: string | null) => ["calendar", "exit", date] as const,
  adminUserAvailability: (targetUserId: string) =>
    ["admin", "user-availability", targetUserId] as const,
  adminUserActivity: (targetUserId: string) => ["admin", "user-activity", targetUserId] as const,
  adminUserDevices: (targetUserId: string) => ["admin", "user-devices", targetUserId] as const,
  adminUnseenActivity: () => ["admin", "unseen-activity"] as const,
  adminAggregateAvailability: () => ["admin", "availability", "all"] as const,
  /** Every member's admin-noted away days (userId → date keys), today on. */
  adminAwayDays: () => ["admin", "away-days"] as const,
  /** What every member still owes the group (items + open-note counts). */
  adminOutstanding: () => ["admin", "outstanding"] as const,
  /** The admins' notes on one member. */
  adminMemberNotes: (targetUserId: string) => ["admin", "member-notes", targetUserId] as const,
  history: () => ["history"] as const,
  historyByNight: (dateKey: string) => ["history", "by-night", dateKey] as const,
  historyByGame: (slug: string) => ["history", "by-game", slug] as const,
  dndOpenCampaigns: () => ["history", "dnd-campaigns"] as const,
  gameReplays: (gameSlug: string) => ["game-replays", gameSlug] as const,
  companionRecords: (gameSlug: string) => ["companion-records", gameSlug] as const,
  tournamentResults: (slug: string) => ["tournament-results", slug] as const,
  calendarFeed: () => ["calendar", "feed"] as const,
  players: () => ["players"] as const,
  libraryOwners: () => ["inventory", "owners"] as const,
  profile: (userId: string | null | undefined) => ["profile", userId] as const,
  profileMatches: (userId: string) => ["profile", userId, "matches"] as const,
  profileMatchSummary: (userId: string) => ["profile", userId, "match-summary"] as const,
  profileNights: (userId: string) => ["profile", userId, "nights"] as const,
  skillPlayer: (userId: string) => ["skills", "player", userId] as const,
  skillLeaderboards: () => ["skills", "leaderboards"] as const,
  // App-wide greeting queue. Root key "greetings" is matched by name in the
  // persister exclusion (App.tsx) — a nag must re-evaluate every app open,
  // never hydrate from disk.
  greetings: () => ["greetings"] as const,
  // Board Games Wrapped. Root "wrapped" is excluded from the persister: the
  // resume point must come from the server.
  wrappedIndex: () => ["wrapped"] as const,
  wrappedStory: (year: number) => ["wrapped", year] as const,
  adminWrapped: () => ["admin", "wrapped"] as const,
  adminWrappedPreview: (year: number, userId: string) =>
    ["admin", "wrapped", year, userId] as const,
  adminWrappedCards: (year: number, userId: string) =>
    ["admin", "wrapped", year, userId, "cards"] as const,
  purchaseVote: () => ["purchase-vote"] as const,
  adminPurchaseVote: () => ["admin", "purchase-vote"] as const,
  adminArrivals: () => ["admin", "arrivals"] as const,
  collection: (userId: string) => ["collection", userId] as const,
  purchases: (userId: string) => ["purchases", userId] as const,
  adminAnnouncements: () => ["admin", "announcements"] as const,
  adminSkills: () => ["admin", "skills"] as const,
  adminLastAttended: () => ["admin", "last-attended"] as const,
  dndCampaigns: () => ["dnd", "campaigns"] as const,
  dndCharacters: (partyId: string) => ["dnd", "characters", partyId] as const,
  dndParties: (campaignId: string) => ["dnd", "parties", campaignId] as const,
  dndNodes: (partyId: string) => ["dnd", "nodes", partyId] as const,
  dndHistory: (partyId: string) => ["dnd", "history", partyId] as const,
  dndCombat: (partyId: string) => ["dnd", "combat", partyId] as const,
  dndActions: (characterId: string) => ["dnd", "actions", characterId] as const,
  dndNpcs: (campaignId: string) => ["dnd", "npcs", campaignId] as const,
  dndFiles: () => ["dnd", "files"] as const,
  dndActiveSession: () => ["dnd", "session", "active"] as const,
  // Go reviews (KataGo analysis of a match or an imported SGF).
  goReviewByReplay: (replayId: number) => ["go", "review", "replay", replayId] as const,
  goReview: (id: number) => ["go", "review", id] as const,
  goReviews: () => ["go", "reviews"] as const,
  // Quiz trainer + wiki. Root key "quiz" is excluded from the persister
  // (App.tsx): queues are date-bound and content chunks are big.
  quizOverview: (today: string) => ["quiz", "overview", today] as const,
  quizQueue: (domain: string | null, today: string) => ["quiz", "queue", domain, today] as const,
  quizStates: (ids: readonly string[]) => ["quiz", "states", ids.join(",")] as const,
  quizHistory: (days: number, today: string) => ["quiz", "history", days, today] as const,
  quizSettings: () => ["quiz", "settings"] as const,
  quizPins: () => ["quiz", "pins"] as const,
  quizSearch: (q: string, lang: string, domain: string | null) =>
    ["quiz", "search", q, lang, domain] as const,
  quizWikiReads: () => ["quiz", "wiki-reads"] as const,
  quizArticleHistory: (articleId: string) => ["quiz", "article-history", articleId] as const,
  quizRecentMisses: () => ["quiz", "recent-misses"] as const,
  quizJournal: (tz: string) => ["quiz", "journal", tz] as const,
  quizJournalAll: () => ["quiz", "journal"] as const,
  quizReports: () => ["quiz", "reports"] as const,
  quizContent: (kind: "article" | "index" | "timeline", id: string) =>
    ["quiz", "content", kind, id] as const,
  onboarding: () => ["onboarding"] as const,
  // Codenames: Duet campaigns (the mission map).
  duetCampaigns: () => ["duet-campaigns"] as const,
  duetCampaignList: () => ["duet-campaigns", "list"] as const,
  duetCampaign: (id: string) => ["duet-campaigns", "one", id] as const,
  duetCampaignPartners: () => ["duet-campaigns", "partners"] as const,
  adminQuizReports: (status: string) => ["admin", "quiz-reports", status] as const,
  adminQuizReportsAll: () => ["admin", "quiz-reports"] as const,
  // Prefixes for invalidation (every date / id variant of one read).
  quizAll: () => ["quiz"] as const,
  quizOverviewAll: () => ["quiz", "overview"] as const,
  quizQueueAll: () => ["quiz", "queue"] as const,
  quizStatesAll: () => ["quiz", "states"] as const,
  quizHistoryAll: () => ["quiz", "history"] as const,
  // World Geography trainer. Root "geography" is excluded from the persister
  // like "quiz": the overview is date-bound.
  geographyOverview: (today: string) => ["geography", "overview", today] as const,
  geographyHistory: (days: number, today: string) => ["geography", "history", days, today] as const,
} as const;

// Single barrel for the wire protocol. Both web and server import from
// `@boardgames/core/protocol/index` (or the bare `@boardgames/core/protocol`
// package subpath). Keep individual schema files focused and re-export from
// here so call sites stay tidy.

export * from "./common.ts";
export * from "./http/activity.ts";
export * from "./http/activity-events.ts";
export * from "./http/admin-outstanding.ts";
export * from "./http/agent.ts";
export * from "./http/ai-calls.ts";
export * from "./http/arrivals.ts";
export * from "./http/auth.ts";
export * from "./http/availability.ts";
export * from "./http/avatar.ts";
export * from "./http/bga.ts";
export * from "./http/bga-play.ts";
export * from "./http/bgg.ts";
export * from "./http/calendar.ts";
export * from "./http/calendar-feed.ts";
export * from "./http/chess-farm.ts";
export * from "./http/codenames.ts";
export * from "./http/collection.ts";
export * from "./http/companion-records.ts";
export * from "./http/decrypto.ts";
export * from "./http/dnd.ts";
export * from "./http/dnd-solo.ts";
export * from "./http/duet-campaign.ts";
export * from "./http/exit.ts";
export * from "./http/games.ts";
export * from "./http/go.ts";
export * from "./http/greetings.ts";
export * from "./http/history.ts";
export * from "./http/inventory.ts";
export * from "./http/onboarding.ts";
export * from "./http/profile.ts";
export * from "./http/profile-insights.ts";
export * from "./http/purchase-vote.ts";
export * from "./http/purchases.ts";
export * from "./http/quiz-capture.ts";
export * from "./http/quiz-reports.ts";
export * from "./http/site.ts";
export * from "./http/skills.ts";
export * from "./http/trainer-chess.ts";
export * from "./http/trainer-geography.ts";
export * from "./http/trainer-quiz.ts";
export * from "./http/wrapped.ts";
export * from "./ws/client-messages.ts";
export * from "./ws/room.ts";
export * from "./ws/server-messages.ts";

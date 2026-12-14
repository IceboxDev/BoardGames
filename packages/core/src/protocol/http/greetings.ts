import { z } from "zod";
import { NightKeySchema, TimeOfDaySchema } from "../common.ts";
import { ArrivalGreetingSchema } from "./arrivals.ts";
import { NightSeatsSchema, PickModeSchema } from "./calendar.ts";
import { ONBOARDING_CARDS } from "./onboarding.ts";
import { PollThemeShape, VOTES_PER_PLAYER } from "./purchase-vote.ts";
import { GreetingSchema, SkillPlayerRefSchema } from "./skills.ts";

// ── App-wide greeting queue: GET /api/greetings + POST /api/greetings/ack
//
// The generalization of the skill greeting queue (`skills.ts`): one
// server-arbitrated popup for the whole app, so exactly one can be pending
// and the client never has to arbitrate. The purchase ladder outranks
// everything: a one-time ANNOUNCE card ("game purchase voting is live" — the
// same treatment the skill-intro launch got), then the one-time ARRIVAL
// takeover once the bought games are physically here (arrivals.ts), then a
// REMINDER card on every later visit while the viewer still has votes to
// spend. A poll CLOSING is silent — the celebration waits for the boxes. The
// greetings are cards ABOUT the vote; the voting screen itself is a separate
// modal they open — so casting a vote can never unmount the surface the
// player is standing on.

export const PurchaseVoteAnnounceGreetingSchema = z.object({
  kind: z.literal("purchase-vote-announce"),
  pollId: z.number().int().positive(),
  ...PollThemeShape,
  /** Candidate slugs — the announce card shows a strip of contenders. */
  candidates: z.array(z.string().min(1)).min(1),
  voterCount: z.number().int().min(0),
  requiredVoters: z.number().int().min(1),
});
export type PurchaseVoteAnnounceGreeting = z.infer<typeof PurchaseVoteAnnounceGreetingSchema>;

export const PurchaseVoteReminderGreetingSchema = z.object({
  kind: z.literal("purchase-vote-reminder"),
  pollId: z.number().int().positive(),
  ...PollThemeShape,
  votesLeft: z.number().int().min(1).max(VOTES_PER_PLAYER),
  voterCount: z.number().int().min(0),
  requiredVoters: z.number().int().min(1),
});
export type PurchaseVoteReminderGreeting = z.infer<typeof PurchaseVoteReminderGreetingSchema>;

/**
 * "You're invited": the viewer is on a private night's guest list and has not
 * answered yet. Shown once per (night, viewer) — an RSVP either way, or the
 * ack, retires it. The host is in the `players` side-car. Outranks the
 * arrival takeover: a seat is first-come-first-served, so the card is
 * time-sensitive in a way the celebration is not.
 */
export const NightInviteGreetingSchema = z.object({
  kind: z.literal("night-invite"),
  date: NightKeySchema,
  hostUserId: z.string().min(1),
  title: z.string().nullable(),
  eventTime: TimeOfDaySchema.nullable(),
  seats: NightSeatsSchema,
  pickMode: PickModeSchema,
  /** The viewer's seat is saved for them (they need only say yes). */
  sureSeat: z.boolean().default(false),
});
export type NightInviteGreeting = z.infer<typeof NightInviteGreetingSchema>;

/**
 * The arrival takeover as the app serves it. When a new vote opens while the
 * viewer still has the last vote's arrival to see, the two travel as ONE
 * popup: the shelf of games the previous vote bought, then — page two of the
 * same takeover — the new vote's announcement. `nextVote` carries that
 * second page; the client acks both kinds when the takeover closes.
 */
export const AppArrivalGreetingSchema = ArrivalGreetingSchema.extend({
  nextVote: PurchaseVoteAnnounceGreetingSchema.optional(),
});
export type AppArrivalGreeting = z.infer<typeof AppArrivalGreetingSchema>;

/**
 * The welcome tour for a member who just joined — first in the ladder, so
 * nothing competes with it. Answered once ("cta" = finished, "later" =
 * skipped); it is never shown again.
 */
export const OnboardingGreetingSchema = z.object({ kind: z.literal("onboarding") });
export type OnboardingGreeting = z.infer<typeof OnboardingGreetingSchema>;

/**
 * "Your year in review is here": a published Wrapped edition the viewer has a
 * story in and hasn't opened. Its cover asks to start; "Later" brings it back
 * on the next visit, up to three times — after that it waits on the profile.
 */
export const WrappedGreetingSchema = z.object({
  kind: z.literal("wrapped"),
  year: z.number().int().min(2000).max(2100),
});
export type WrappedGreeting = z.infer<typeof WrappedGreetingSchema>;

export const AppGreetingSchema = z.discriminatedUnion("kind", [
  OnboardingGreetingSchema,
  WrappedGreetingSchema,
  ...GreetingSchema.options,
  PurchaseVoteAnnounceGreetingSchema,
  NightInviteGreetingSchema,
  PurchaseVoteReminderGreetingSchema,
  AppArrivalGreetingSchema,
]);
export type AppGreeting = z.infer<typeof AppGreetingSchema>;

export const AppGreetingResponseSchema = z.object({
  /** Null when the viewer has nothing pending. */
  greeting: AppGreetingSchema.nullable(),
  /** Side-car name/image map for every userId the greeting references.
   * Empty for the vote and arrival kinds. */
  players: z.record(z.string(), SkillPlayerRefSchema),
});
export type AppGreetingResponse = z.infer<typeof AppGreetingResponseSchema>;

// Every ack carries HOW the card was answered — "later" (clicked away) or
// "cta" (followed the button) — so the admin activity trail can show
// responses, not just displays. The reminder's ack is LOG-ONLY server-side:
// no seen-state is written, so it still returns every app open until the
// votes are spent — that IS the reminder behavior. The announce ack is what
// flips a viewer from announce to reminder.
export const GreetingAckActionSchema = z.enum(["later", "cta"]);
export type GreetingAckAction = z.infer<typeof GreetingAckActionSchema>;

const pollId = z.number().int().positive();
export const AppGreetingAckBodySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("onboarding"),
    action: GreetingAckActionSchema,
    /** The furthest card reached (1-based). */
    reached: z.number().int().min(1).max(ONBOARDING_CARDS),
  }),
  z.object({ kind: z.literal("skill-intro"), action: GreetingAckActionSchema }),
  z.object({
    kind: z.literal("spotlight"),
    id: z.number().int().positive(),
    action: GreetingAckActionSchema,
  }),
  z.object({ kind: z.literal("purchase-vote-announce"), pollId, action: GreetingAckActionSchema }),
  z.object({ kind: z.literal("purchase-vote-reminder"), pollId, action: GreetingAckActionSchema }),
  z.object({
    kind: z.literal("arrival"),
    arrivalId: z.string().min(1),
    action: GreetingAckActionSchema,
  }),
  z.object({
    kind: z.literal("night-invite"),
    date: NightKeySchema,
    action: GreetingAckActionSchema,
  }),
  z.object({
    kind: z.literal("wrapped"),
    year: z.number().int().min(2000).max(2100),
    action: GreetingAckActionSchema,
  }),
]);
export type AppGreetingAckBody = z.infer<typeof AppGreetingAckBodySchema>;

export const AppGreetingAckResponseSchema = z.object({ ok: z.literal(true) });

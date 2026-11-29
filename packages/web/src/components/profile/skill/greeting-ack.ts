import type {
  AppGreeting,
  AppGreetingAckBody,
  GreetingAckAction,
  PageViewPage,
} from "@boardgames/core/protocol";

// The pure halves of GreetingHost, exhaustive over the greeting union so
// a new kind fails to compile here before it can be forgotten in the host.

/** Stable identity per greeting, so dismissing one never hides a LATER,
 * different greeting that arrives in the same session. */
export function greetingKey(g: AppGreeting): string {
  switch (g.kind) {
    case "skill-intro":
      return "skill-intro";
    case "spotlight":
      return `spotlight:${g.id}`;
    case "purchase-vote-announce":
      return `pv-announce:${g.pollId}`;
    case "purchase-vote-reminder":
      return `pv-reminder:${g.pollId}`;
    case "arrival":
      return `arrival:${g.arrivalId}`;
    case "night-invite":
      return `night-invite:${g.date}`;
    case "onboarding":
      return "onboarding";
    case "wrapped":
      return `wrapped:${g.year}`;
  }
}

/** The ack body for a greeting, carrying HOW it was answered. */
export function ackBody(g: AppGreeting, action: GreetingAckAction): AppGreetingAckBody {
  switch (g.kind) {
    case "spotlight":
      return { kind: "spotlight", id: g.id, action };
    case "skill-intro":
      return { kind: "skill-intro", action };
    case "purchase-vote-announce":
      return { kind: "purchase-vote-announce", pollId: g.pollId, action };
    case "purchase-vote-reminder":
      return { kind: "purchase-vote-reminder", pollId: g.pollId, action };
    case "arrival":
      return { kind: "arrival", arrivalId: g.arrivalId, action };
    case "night-invite":
      return { kind: "night-invite", date: g.date, action };
    case "onboarding":
      // The host acks the tour itself with how far it got; this is the
      // fallback for a generic close (counted as the first card).
      return { kind: "onboarding", action, reached: 1 };
    case "wrapped":
      return { kind: "wrapped", year: g.year, action };
  }
}

/**
 * The page-view beacon for a greeting being shown: which card, and what it is
 * about when the admin trail can name it (the spotlight's subject, the
 * invitation's night, the poll, the arrival).
 */
export function greetingView(g: AppGreeting): { page: PageViewPage; detail?: string } {
  switch (g.kind) {
    case "skill-intro":
      return { page: "skill-intro" };
    case "spotlight":
      return { page: "skill-spotlight", detail: g.subjectUserId };
    case "purchase-vote-announce":
      return { page: "purchase-vote-announce", detail: String(g.pollId) };
    case "purchase-vote-reminder":
      return { page: "purchase-vote-reminder", detail: String(g.pollId) };
    case "arrival":
      return { page: "arrival", detail: g.arrivalId };
    case "night-invite":
      return { page: "night-invite", detail: g.date };
    case "onboarding":
      return { page: "onboarding" };
    case "wrapped":
      return { page: "wrapped-cover", detail: String(g.year) };
  }
}

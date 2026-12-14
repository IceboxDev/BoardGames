// Words and options shared by the lock-in dialog and the host's manage
// sheet: how games get picked, and the invitation as pasteable text.

import type { LockedDate, PickMode } from "@boardgames/core/protocol";
import { formatDayKey } from "../../lib/date-format";
import type { SegmentedOption } from "../ui/SegmentedControl";

export const PICK_MODE_OPTIONS: SegmentedOption<PickMode>[] = [
  { value: "host", label: "Host picks", tone: "amber", title: "The host curates the lineup" },
  {
    value: "group",
    label: "Everyone votes",
    tone: "accent",
    title: "Seated players vote as usual",
  },
  {
    value: "admin",
    label: "Admin picks",
    tone: "sky",
    title: "The admins curate the lineup; a host who isn't an admin doesn't pick",
  },
];

export function pickModeHint(mode: PickMode): string {
  if (mode === "host") {
    return "The host chooses the games (admins can add to the lineup); guests see it and what to bring.";
  }
  if (mode === "admin") {
    return "The admins choose the games — a host who isn't an admin doesn't pick; guests see the lineup.";
  }
  return "Everyone with a seat hypes and ranks games, like an open night.";
}

/** The guest-list hint: who is sure, how many seats are left for the rest. */
export function guestListHint(invited: number, sure: number, seatCount: number): string {
  if (invited === 0) return "Nobody invited yet — the host can add people later.";
  const open = Math.max(0, seatCount - 1 - sure);
  if (sure === 0) return `${invited} invited · seats go first come, first served.`;
  const rest = invited - sure;
  return `${invited} invited · ${sure} with a sure seat${
    rest > 0
      ? ` · the other ${rest} share ${open} ${open === 1 ? "seat" : "seats"}, first come, first served`
      : ""
  }.`;
}

/** The invitation as text — for the group chat, the only push we have. */
export function inviteText(date: string, lock: LockedDate, origin: string): string {
  const when = `${formatDayKey(date, "weekday")}${lock.eventTime ? ` at ${lock.eventTime}` : ""}`;
  const what = lock.title ? `${lock.title} — a private game night` : "a private game night";
  const seats = lock.seats
    ? ` ${Math.max(0, lock.seats.total - lock.seats.taken - lock.seats.held)} of ${lock.seats.total} seats are still free — first to answer, first seated.`
    : "";
  return `You're invited to ${what} on ${when}.${seats}\nRSVP here: ${origin}/offline?date=${date}`;
}

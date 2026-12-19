/**
 * The Christmas party 2026 — a one-off look for one night, like New Year's Eve
 * (new-years-eve.ts). The open night on 2026-12-19 is a present on the
 * calendar: wine-red paper under a satin bow that reaches past the cell, the
 * guest-list seal as its knot. Opened, its RSVP modal is the laid party table
 * (christmas-night.css). Picked on the Christmas Night Studio canvas, round 2
 * (concept 3's cell, concept 2's modal).
 *
 * Keyed to the date: the owner asked for this night only.
 */
export const CHRISTMAS_NIGHT_KEY = "2026-12-19";

/** Whether a night key (its date, or `date_2`) is the Christmas party. Only the first night on the date. */
export function isChristmasNight(nightKey: string): boolean {
  return nightKey === CHRISTMAS_NIGHT_KEY;
}

/** "5 days to Christmas Eve", counted in calendar days from `today`; null from the 24th on. */
export function christmasEveCountdown(today: Date): string | null {
  const days = Math.round(
    (Date.UTC(2026, 11, 24) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
      86_400_000,
  );
  if (days <= 0) return null;
  return `${days} ${days === 1 ? "day" : "days"} to Christmas Eve`;
}

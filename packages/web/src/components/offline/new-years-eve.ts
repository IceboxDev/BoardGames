/**
 * New Year's Eve 2026 — a one-off look for one night. The open night on
 * 2026-12-31 wears a midnight-to-champagne cell whose fuse crosses the gutter
 * into 1 January's afterglow, and its RSVP modal gets the same night sky with
 * an 18:00 → midnight → 2027 timeline (new-years-eve.css). Picked on the NYE
 * Night Studio canvas (concept 3, "Into 2027").
 *
 * Keyed to the date, not to "every 31 December": the owner asked for this
 * night only. Once it has passed nothing draws it.
 */
export const NYE_NIGHT_KEY = "2026-12-31";
export const NYE_NEW_DAY_KEY = "2027-01-01";
export const NYE_OLD_YEAR = "2026";
export const NYE_NEW_YEAR = "2027";

/** Whether a night key (its date, or `date_2`) is the New Year's Eve night. Only the first night on the date. */
export function isNyeNight(nightKey: string): boolean {
  return nightKey === NYE_NIGHT_KEY;
}

// Calendar arithmetic for Wrapped: local day keys and hours in the group's
// time zone, and the gaps and runs the presence/availability stats need.

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Local `{ dateKey, hour }` of an instant. */
export function localParts(ms: number, timeZone: string): { dateKey: string; hour: number } {
  const parts = formatter(timeZone).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    dateKey: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")) % 24,
  };
}

export function localDateKey(ms: number, timeZone: string): string {
  return localParts(ms, timeZone).dateKey;
}

/** The date part of a night key (`2026-05-01_2` → `2026-05-01`). */
export function nightDay(key: string): string {
  return key.slice(0, 10);
}

/** Days from `a` to `b` (both `YYYY-MM-DD`); negative when b is earlier. */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export function addDays(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayOf(key: string): number {
  const d = new Date(`${nightDay(key)}T00:00:00Z`).getUTCDay();
  return (d + 6) % 7;
}

/** 0 = January … 11 = December. */
export function monthOf(key: string): number {
  return Number(key.slice(5, 7)) - 1;
}

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;
export const WEEKDAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));

export function inPeriod(key: string, start: string, end: string): boolean {
  const day = nightDay(key);
  return day >= start && day <= end;
}

/** "14 March" */
export function formatDay(key: string): string {
  return `${Number(key.slice(8, 10))} ${MONTHS[monthOf(key)]}`;
}

/**
 * The longest run of consecutive days in a sorted, de-duplicated day list.
 * Returns the run's length and its first day.
 */
export function longestRun(sortedDays: readonly string[]): { length: number; from: string | null } {
  let best = 0;
  let bestFrom: string | null = null;
  let run = 0;
  let runFrom: string | null = null;
  let prev: string | null = null;
  for (const day of sortedDays) {
    if (prev !== null && daysBetween(prev, day) === 1) run += 1;
    else {
      run = 1;
      runFrom = day;
    }
    if (run > best) {
      best = run;
      bestFrom = runFrom;
    }
    prev = day;
  }
  return { length: best, from: bestFrom };
}

/**
 * The longest stretch of days with NO entry between `start` and `end`
 * (inclusive), given the sorted days that do have one. Gaps run between
 * entries and from the bounds to the first/last entry.
 */
export function longestGap(
  sortedDays: readonly string[],
  start: string,
  end: string,
): { days: number; from: string; to: string } | null {
  if (start > end) return null;
  let best: { days: number; from: string; to: string } | null = null;
  let cursor = start;
  const consider = (from: string, to: string) => {
    const days = daysBetween(from, to) + 1;
    if (days > 0 && (best === null || days > best.days)) best = { days, from, to };
  };
  for (const day of sortedDays) {
    if (day < start || day > end) continue;
    if (day > cursor) consider(cursor, addDays(day, -1));
    cursor = addDays(day, 1);
  }
  if (cursor <= end) consider(cursor, end);
  return best;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Wall-clock ISO (`2026-05-10T19:30Z`, `…+02:00`, `2026-05-10 19:30:00`) → its date part. */
export function isoDay(iso: string): string {
  return iso.slice(0, 10);
}

/** Cheap deterministic 32-bit hash (copy variants, tie order). */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

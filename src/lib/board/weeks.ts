/**
 * Weeks on the Tasks board. A week runs Monday to Sunday in India time (the
 * agency's business week), and is identified by its Monday as "YYYY-MM-DD".
 *
 * No server imports: the API routes and the board UI share these helpers.
 */

const DAY_MS = 86_400_000;
/** Asia/Kolkata is UTC+05:30 all year (no daylight saving). */
const IST_OFFSET_MS = 330 * 60_000;

/** A calendar date as a Date at UTC midnight (what a Postgres DATE round-trips as). */
function utcDate(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m, d));
}

/** Monday (India time) of the week containing this moment, as a UTC-midnight date. */
export function weekStartOf(moment: Date): Date {
  const ist = new Date(moment.getTime() + IST_OFFSET_MS);
  const sinceMonday = (ist.getUTCDay() + 6) % 7; // Monday = 0 ... Sunday = 6
  return utcDate(
    ist.getUTCFullYear(),
    ist.getUTCMonth(),
    ist.getUTCDate() - sinceMonday,
  );
}

/** Monday of the current week. */
export function currentWeekStart(now: Date = new Date()): Date {
  return weekStartOf(now);
}

/** "YYYY-MM-DD" for a UTC-midnight date. */
export function weekKey(weekStart: Date): string {
  return weekStart.toISOString().slice(0, 10);
}

/**
 * Parse a "YYYY-MM-DD" week parameter into that week's Monday. Any day of the
 * week is accepted. Returns null for anything that isn't a real date.
 */
export function parseWeekKey(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || weekKey(parsed) !== value) return null;
  const sinceMonday = (parsed.getUTCDay() + 6) % 7;
  return new Date(parsed.getTime() - sinceMonday * DAY_MS);
}

export function addWeeks(weekStart: Date, weeks: number): Date {
  return new Date(weekStart.getTime() + weeks * 7 * DAY_MS);
}

/** Sunday of the week that starts on `weekStart`. */
export function weekEnd(weekStart: Date): Date {
  return new Date(weekStart.getTime() + 6 * DAY_MS);
}

export function isCurrentWeek(weekStart: Date, now: Date = new Date()): boolean {
  return weekKey(weekStart) === weekKey(currentWeekStart(now));
}

/** A week before the current one. */
export function isPastWeek(weekStart: Date, now: Date = new Date()): boolean {
  return weekStart.getTime() < currentWeekStart(now).getTime();
}

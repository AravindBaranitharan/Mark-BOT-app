/**
 * How far into a month we are and how many videos should be live by now (pure: no
 * database). Days are counted in India time, the agency's business calendar (the same
 * convention as src/lib/board/weeks.ts).
 */

const IST_OFFSET_MS = 330 * 60_000;

export interface MonthPace {
  month: string;
  /** Days elapsed in the month: 0 for a future month, all of them for a past one. */
  dayOfMonth: number;
  daysInMonth: number;
  state: "past" | "current" | "future";
}

/** "YYYY-MM" of a moment in India time. */
export function istMonthKey(moment: Date): string {
  const ist = new Date(moment.getTime() + IST_OFFSET_MS);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function daysInMonthOf(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthPace(month: string, now: Date = new Date()): MonthPace {
  const daysInMonth = daysInMonthOf(month);
  const currentKey = istMonthKey(now);
  if (month === currentKey) {
    const ist = new Date(now.getTime() + IST_OFFSET_MS);
    return { month, dayOfMonth: ist.getUTCDate(), daysInMonth, state: "current" };
  }
  // "YYYY-MM" strings sort chronologically
  if (month < currentKey) return { month, dayOfMonth: daysInMonth, daysInMonth, state: "past" };
  return { month, dayOfMonth: 0, daysInMonth, state: "future" };
}

/**
 * Videos that should be live by this point of the month: the target spread evenly over the
 * days, rounded down (so day 1 of a 15-video month expects none, not a fraction of one).
 */
export function expectedLive(target: number, pace: Pick<MonthPace, "dayOfMonth" | "daysInMonth">): number {
  if (!(target > 0) || pace.daysInMonth <= 0) return 0;
  const day = Math.min(Math.max(pace.dayOfMonth, 0), pace.daysInMonth);
  return Math.floor((Math.floor(target) * day) / pace.daysInMonth);
}

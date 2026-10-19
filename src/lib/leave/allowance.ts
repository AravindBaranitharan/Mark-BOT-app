import type { prisma } from "@/lib/db";
import { differenceInCalendarDays } from "date-fns";
import {
  CAPPED_LEAVE_TYPES,
  MONTHLY_PAID_LEAVE_LIMIT,
  carryIntoMonth,
} from "./policy";

// Works with the Prisma client itself or an interactive-transaction client
type Db = Pick<typeof prisma, "attendance" | "leaveRequest" | "user">;

/**
 * Paid sick/casual days used in each calendar month between `from` (inclusive) and
 * `to` (exclusive), keyed by month number 1-12 of `from`'s year. Counts approved
 * days (paid attendance rows); `includePending` also counts days on pending
 * requests so several requests submitted up front can't dodge the cap.
 */
async function paidUsedByMonth(
  db: Db,
  userId: string,
  from: Date,
  to: Date,
  includePending: boolean,
  includeUnapprovedAbsent = false,
): Promise<Map<number, number>> {
  const used = new Map<number, number>();
  const add = (month: number, n: number) =>
    used.set(month, (used.get(month) ?? 0) + n);

  const approved = await db.attendance.findMany({
    where: {
      userId,
      status: "ABSENT",
      date: { gte: from, lt: to },
      leaveRequest: {
        is: { status: "APPROVED", leaveType: { in: CAPPED_LEAVE_TYPES } },
      },
    },
    select: { date: true },
  });
  approved.forEach((a) => add(new Date(a.date).getMonth() + 1, 1));

  // Payroll: a day marked Absent with no leave request still uses up the paid allowance
  if (includeUnapprovedAbsent) {
    const unapproved = await db.attendance.findMany({
      where: {
        userId,
        status: "ABSENT",
        date: { gte: from, lt: to },
        leaveRequest: { is: null },
      },
      select: { date: true },
    });
    unapproved.forEach((a) => add(new Date(a.date).getMonth() + 1, 1));
  }

  if (includePending) {
    const pending = await db.leaveRequest.findMany({
      where: {
        userId,
        status: "PENDING",
        leaveType: { in: CAPPED_LEAVE_TYPES },
        startDate: { lt: to },
        endDate: { gte: from },
      },
      select: { startDate: true, endDate: true },
    });
    for (const req of pending) {
      // Count each day of the request that falls inside [from, to)
      const first = req.startDate > from ? req.startDate : from;
      const last = new Date(to.getTime() - 1);
      const end = req.endDate < last ? req.endDate : last;
      for (
        let d = new Date(first.getFullYear(), first.getMonth(), first.getDate());
        differenceInCalendarDays(end, d) >= 0;
        d.setDate(d.getDate() + 1)
      ) {
        add(d.getMonth() + 1, 1);
      }
    }
  }
  return used;
}

/**
 * Paid days carried into (year, month) from earlier months of that year.
 *
 * Counting starts from the staff member's start month (hire date, falling back to
 * when the account was created) so someone who joined in October doesn't inherit
 * January-September. Resets every January.
 */
export async function getCarryIn(
  db: Db,
  userId: string,
  year: number,
  month: number,
  opts: { includePending?: boolean; includeUnapprovedAbsent?: boolean } = {},
): Promise<number> {
  if (month <= 1) return 0;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { hireDate: true, createdAt: true },
  });
  const start = user?.hireDate ?? user?.createdAt;
  let firstMonth = 1;
  if (start) {
    const s = new Date(start);
    if (s.getFullYear() > year) return 0;
    if (s.getFullYear() === year) firstMonth = s.getMonth() + 1;
  }
  if (firstMonth >= month) return 0;

  const used = await paidUsedByMonth(
    db,
    userId,
    new Date(year, firstMonth - 1, 1),
    new Date(year, month - 1, 1),
    !!opts.includePending,
    !!opts.includeUnapprovedAbsent,
  );
  return carryIntoMonth(month, firstMonth, (m) => used.get(m) ?? 0);
}

/** One month's paid allowance, what's been used and what's left. */
export async function getMonthAllowance(
  db: Db,
  userId: string,
  year: number,
  month: number,
  opts: { includePending?: boolean; includeUnapprovedAbsent?: boolean } = {},
) {
  const [carriedOver, usedMap] = await Promise.all([
    getCarryIn(db, userId, year, month, opts),
    paidUsedByMonth(
      db,
      userId,
      new Date(year, month - 1, 1),
      new Date(year, month, 1),
      !!opts.includePending,
      !!opts.includeUnapprovedAbsent,
    ),
  ]);
  const used = usedMap.get(month) ?? 0;
  const allowance = MONTHLY_PAID_LEAVE_LIMIT + carriedOver;
  return {
    base: MONTHLY_PAID_LEAVE_LIMIT,
    carriedOver,
    allowance,
    used,
    remaining: Math.max(0, allowance - used),
  };
}

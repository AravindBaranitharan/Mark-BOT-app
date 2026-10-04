import { prisma } from "@/lib/db";
import { LeaveType } from "@prisma/client";
import { differenceInCalendarDays } from "date-fns";
import {
  CAPPED_LEAVE_TYPES,
  MONTHLY_PAID_LEAVE_LIMIT,
  monthKey,
} from "./policy";

/** Leave types a regular staff member may request while paid days remain. */
export const STAFF_PAID_TYPES: LeaveType[] = CAPPED_LEAVE_TYPES;
/** The only type a staff member may request once the month's paid days are gone. */
export const STAFF_EXHAUSTED_TYPES: LeaveType[] = [LeaveType.LOSS_OF_PAY];

/**
 * Paid sick/casual days a staff member still has across the months a request
 * touches. Counts approved days (paid attendance rows) plus days on pending
 * requests, so submitting several requests up front can't dodge the cap.
 * The allowance is per calendar month, so it resets on the 1st.
 */
export async function getPaidLeaveAvailability(
  userId: string,
  start: Date,
  end: Date,
) {
  const months: { key: string; from: Date; to: Date }[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  while (cursor <= end) {
    months.push({
      key: monthKey(cursor),
      from: new Date(cursor),
      to: new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1),
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }

  const rangeFrom = months[0].from;
  const rangeTo = months[months.length - 1].to;

  const [approvedPaidDays, pendingRequests] = await Promise.all([
    prisma.attendance.findMany({
      where: {
        userId,
        status: "ABSENT",
        date: { gte: rangeFrom, lt: rangeTo },
        leaveRequest: {
          is: { status: "APPROVED", leaveType: { in: CAPPED_LEAVE_TYPES } },
        },
      },
      select: { date: true },
    }),
    prisma.leaveRequest.findMany({
      where: {
        userId,
        status: "PENDING",
        leaveType: { in: CAPPED_LEAVE_TYPES },
        startDate: { lt: rangeTo },
        endDate: { gte: rangeFrom },
      },
      select: { startDate: true, endDate: true },
    }),
  ]);

  const used = new Map<string, number>();
  const add = (key: string, n: number) => used.set(key, (used.get(key) ?? 0) + n);

  approvedPaidDays.forEach((a) => add(monthKey(a.date), 1));
  for (const req of pendingRequests) {
    for (const { key, from, to } of months) {
      const overlapStart = req.startDate > from ? req.startDate : from;
      const lastDay = new Date(to.getTime() - 1);
      const overlapEnd = req.endDate < lastDay ? req.endDate : lastDay;
      const days = differenceInCalendarDays(overlapEnd, overlapStart) + 1;
      if (days > 0) add(key, days);
    }
  }

  const remainingPaid = months.reduce(
    (sum, { key }) =>
      sum + Math.max(0, MONTHLY_PAID_LEAVE_LIMIT - (used.get(key) ?? 0)),
    0,
  );

  return {
    limit: MONTHLY_PAID_LEAVE_LIMIT,
    remainingPaid,
    exhausted: remainingPaid === 0,
  };
}

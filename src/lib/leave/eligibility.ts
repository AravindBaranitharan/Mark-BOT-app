import { prisma } from "@/lib/db";
import { LeaveType } from "@prisma/client";
import { CAPPED_LEAVE_TYPES } from "./policy";
import { getMonthAllowance } from "./allowance";

/** Leave types a regular staff member may request while paid days remain. */
export const STAFF_PAID_TYPES: LeaveType[] = CAPPED_LEAVE_TYPES;
/** The only type a staff member may request once the month's paid days are gone. */
export const STAFF_EXHAUSTED_TYPES: LeaveType[] = [LeaveType.LOSS_OF_PAY];

/**
 * Paid sick/casual days a staff member still has across the months a request
 * touches. Counts approved days plus days on pending requests, so submitting
 * several requests up front can't dodge the cap. Each month's allowance is the
 * base 2 plus any unused days carried over from earlier months of the year.
 */
export async function getPaidLeaveAvailability(
  userId: string,
  start: Date,
  end: Date,
) {
  const months: { year: number; month: number }[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  while (cursor <= end) {
    months.push({ year: cursor.getFullYear(), month: cursor.getMonth() + 1 });
    cursor.setMonth(cursor.getMonth() + 1);
  }

  const perMonth = await Promise.all(
    months.map(({ year, month }) =>
      getMonthAllowance(prisma, userId, year, month, { includePending: true }),
    ),
  );

  const remainingPaid = perMonth.reduce((sum, m) => sum + m.remaining, 0);

  return {
    /** Allowance for the first month of the range, including carried-over days */
    limit: perMonth[0].allowance,
    carriedOver: perMonth[0].carriedOver,
    remainingPaid,
    exhausted: remainingPaid === 0,
  };
}

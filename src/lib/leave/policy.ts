import { LeaveType } from "@prisma/client";

/**
 * Paid leave days (sick + casual combined) a staff member gets each calendar month.
 * Unused days carry over to the following months of the same year.
 */
export const MONTHLY_PAID_LEAVE_LIMIT = 2;

/** Leave types that draw from the monthly paid allowance. Anything past it is Loss of Pay. */
export const CAPPED_LEAVE_TYPES: LeaveType[] = [
  LeaveType.SICK_LEAVE,
  LeaveType.CASUAL_LEAVE,
];

export function isCappedLeaveType(leaveType: LeaveType): boolean {
  return CAPPED_LEAVE_TYPES.includes(leaveType);
}

export const monthKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}`;

export type LeaveDayStatus = "ABSENT" | "LEAVE";

/**
 * Paid days carried into `month` from the earlier months of the same calendar year.
 *
 * Each month brings MONTHLY_PAID_LEAVE_LIMIT days; whatever isn't used rolls into
 * the next month, and the whole balance resets on January 1. `firstMonth` is the
 * first month the staff member was employed that year (1 for a full year), and
 * `usedInMonth(m)` is the paid days used in month `m`.
 *
 * Example: nothing taken in Jan or Feb -> 4 days carried into March, so March's
 * allowance is 2 + 4 = 6. One day taken in January -> 1 carried into February.
 */
export function carryIntoMonth(
  month: number,
  firstMonth: number,
  usedInMonth: (m: number) => number,
): number {
  let carry = 0;
  for (let m = Math.max(1, firstMonth); m < month; m++) {
    carry = Math.max(0, carry + MONTHLY_PAID_LEAVE_LIMIT - usedInMonth(m));
  }
  return carry;
}

/**
 * Decide the attendance status for each day of an approved leave request.
 *
 * `ABSENT` = paid leave, `LEAVE` = Loss of Pay (matches the attendance system).
 * Days are taken in date order, so within a month the earliest days use the
 * paid allowance and the rest become LOP.
 *
 * - `paidUsedByMonth`: paid days already used in each month by the staff member's
 *   other leaves.
 * - `carryIn`: unused paid days carried into the request's first month. Later
 *   months in the request get their carry from what this request leaves unused,
 *   and January always starts from zero.
 * - A request whose type is LOSS_OF_PAY is always unpaid.
 * - Types outside the cap (earned, compensatory, other) are never converted.
 */
export function allocateLeaveDays(params: {
  dates: Date[];
  leaveType: LeaveType;
  paidUsedByMonth: Map<string, number>;
  carryIn?: number;
}): { date: Date; status: LeaveDayStatus }[] {
  const { dates, leaveType, paidUsedByMonth } = params;
  const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime());
  const capped = isCappedLeaveType(leaveType);

  const result: { date: Date; status: LeaveDayStatus }[] = [];
  let carry = params.carryIn ?? 0;
  let currentKey = "";
  let allowance = MONTHLY_PAID_LEAVE_LIMIT + carry;
  let used = 0;

  for (const date of sorted) {
    const key = monthKey(date);
    if (key !== currentKey) {
      if (currentKey) carry = Math.max(0, allowance - used);
      // A new calendar year starts from the base allowance again
      if (date.getMonth() === 0) carry = 0;
      currentKey = key;
      allowance = MONTHLY_PAID_LEAVE_LIMIT + carry;
      used = paidUsedByMonth.get(key) ?? 0;
    }

    if (leaveType === LeaveType.LOSS_OF_PAY) {
      result.push({ date, status: "LEAVE" });
    } else if (!capped) {
      result.push({ date, status: "ABSENT" });
    } else if (used < allowance) {
      used++;
      result.push({ date, status: "ABSENT" });
    } else {
      result.push({ date, status: "LEAVE" });
    }
  }
  return result;
}

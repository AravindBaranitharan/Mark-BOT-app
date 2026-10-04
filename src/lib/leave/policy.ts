import { LeaveType } from "@prisma/client";

/** Paid leave days (sick + casual combined) a staff member gets per calendar month. */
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
 * Decide the attendance status for each day of an approved leave request.
 *
 * `ABSENT` = paid leave, `LEAVE` = Loss of Pay (matches the attendance system).
 * Days are taken in date order, so within a month the earliest days use the
 * paid allowance and the rest become LOP. `paidUsedByMonth` is the number of
 * paid days already consumed in each month by the staff member's other leaves.
 *
 * - A request whose type is LOSS_OF_PAY is always unpaid.
 * - Types outside the cap (earned, compensatory, other) are never converted.
 */
export function allocateLeaveDays(params: {
  dates: Date[];
  leaveType: LeaveType;
  paidUsedByMonth: Map<string, number>;
}): { date: Date; status: LeaveDayStatus }[] {
  const { dates, leaveType, paidUsedByMonth } = params;
  const used = new Map(paidUsedByMonth);
  const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime());

  return sorted.map((date) => {
    if (leaveType === LeaveType.LOSS_OF_PAY) {
      return { date, status: "LEAVE" as const };
    }
    if (!isCappedLeaveType(leaveType)) {
      return { date, status: "ABSENT" as const };
    }
    const key = monthKey(date);
    const usedSoFar = used.get(key) ?? 0;
    if (usedSoFar < MONTHLY_PAID_LEAVE_LIMIT) {
      used.set(key, usedSoFar + 1);
      return { date, status: "ABSENT" as const };
    }
    return { date, status: "LEAVE" as const };
  });
}

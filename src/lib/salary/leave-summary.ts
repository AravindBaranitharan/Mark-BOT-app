import type { prisma } from "@/lib/db";
import { getMonthAllowance } from "@/lib/leave/allowance";
import { splitUnapprovedAbsent } from "./lop";

// Works with the Prisma client itself or an interactive-transaction client
type Db = Pick<typeof prisma, "attendance" | "leaveRequest" | "user">;

export interface LeaveSummary {
  year: number;
  month: number;
  /**
   * Leave days covered by the paid allowance: approved leave (`ABSENT` + a leave request)
   * plus Absent days with no request, while the allowance lasts.
   */
  paidLeaves: number;
  /**
   * Loss of Pay days: attendance `LEAVE`, plus Absent days with no request once the
   * paid allowance is used up.
   */
  lopDays: number;
  /** paidLeaves + lopDays */
  totalLeaves: number;
  /**
   * Days marked `ABSENT` with no leave request. They use the paid allowance like any
   * other leave day; the ones past the allowance are LOP (see `unapprovedLopDays`).
   */
  unapprovedAbsentDays: number;
  /** Of the unapproved Absent days, how many fell inside the paid allowance. */
  unapprovedPaidDays: number;
  /** Of the unapproved Absent days, how many are beyond the allowance (counted in `lopDays`). */
  unapprovedLopDays: number;
  /** Paid allowance for the month: base days plus carry-over. */
  allowance: number;
  carriedOver: number;
}

/**
 * Leave taken by one staff member in one calendar month, split into paid and
 * Loss of Pay. Counts the attendance rows themselves, so payroll matches what
 * the attendance calendar shows, including `LEAVE` days an admin marked
 * without a leave request (the leave-balance table only tracks approved
 * requests).
 */
export async function getLeaveSummary(
  db: Db,
  userId: string,
  year: number,
  month: number,
): Promise<LeaveSummary> {
  const from = new Date(year, month - 1, 1);
  const to = new Date(year, month, 1);
  const inMonth = { userId, date: { gte: from, lt: to } };

  const [approvedPaid, unapprovedAbsentDays, leaveRows, allowance] = await Promise.all([
    db.attendance.count({
      where: { ...inMonth, status: "ABSENT", leaveRequest: { isNot: null } },
    }),
    db.attendance.count({
      where: { ...inMonth, status: "ABSENT", leaveRequest: { is: null } },
    }),
    db.attendance.count({ where: { ...inMonth, status: "LEAVE" } }),
    // Absent days with no request use up the paid allowance, including in earlier months
    // (they reduce what carries over)
    getMonthAllowance(db, userId, year, month, { includeUnapprovedAbsent: true }),
  ]);

  // `allowance.used` = approved capped leave + every unapproved Absent day this month.
  // Unapproved days take whatever is left after the approved ones.
  const { paid: unapprovedPaidDays, lop: unapprovedLopDays } = splitUnapprovedAbsent(
    allowance.allowance,
    allowance.used,
    unapprovedAbsentDays,
  );
  const paidLeaves = approvedPaid + unapprovedPaidDays;
  const lopDays = leaveRows + unapprovedLopDays;

  return {
    year,
    month,
    paidLeaves,
    lopDays,
    totalLeaves: paidLeaves + lopDays,
    unapprovedAbsentDays,
    unapprovedPaidDays,
    unapprovedLopDays,
    allowance: allowance.allowance,
    carriedOver: allowance.carriedOver,
  };
}

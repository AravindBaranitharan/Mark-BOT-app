import type { prisma } from "@/lib/db";
import { getMonthAllowance } from "@/lib/leave/allowance";

// Works with the Prisma client itself or an interactive-transaction client
type Db = Pick<typeof prisma, "attendance" | "leaveRequest" | "user">;

export interface LeaveSummary {
  year: number;
  month: number;
  /** Approved leave days covered by the paid allowance (`ABSENT` + a leave request). */
  paidLeaves: number;
  /** Leave days that are Loss of Pay (attendance `LEAVE`). */
  lopDays: number;
  /** paidLeaves + lopDays */
  totalLeaves: number;
  /**
   * Days marked `ABSENT` with no approved leave request. The leave policy gives
   * no rule for these, so they are NOT deducted; payroll should review them
   * (mark as Loss of Pay in attendance if they are to be deducted).
   */
  unapprovedAbsentDays: number;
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

  const [paidLeaves, unapprovedAbsentDays, lopDays, allowance] = await Promise.all([
    db.attendance.count({
      where: { ...inMonth, status: "ABSENT", leaveRequest: { isNot: null } },
    }),
    db.attendance.count({
      where: { ...inMonth, status: "ABSENT", leaveRequest: { is: null } },
    }),
    db.attendance.count({ where: { ...inMonth, status: "LEAVE" } }),
    getMonthAllowance(db, userId, year, month),
  ]);

  return {
    year,
    month,
    paidLeaves,
    lopDays,
    totalLeaves: paidLeaves + lopDays,
    unapprovedAbsentDays,
    allowance: allowance.allowance,
    carriedOver: allowance.carriedOver,
  };
}

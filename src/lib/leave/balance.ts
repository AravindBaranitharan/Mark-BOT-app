import type { prisma } from "@/lib/db";
import { CAPPED_LEAVE_TYPES } from "./policy";

// Works with the Prisma client itself or an interactive-transaction client
type Db = Pick<typeof prisma, "attendance" | "monthlyLeaveBalance">;

/**
 * Rebuild one month's leave balance from the attendance records, so the balance
 * always matches what the attendance calendar shows. Paid = approved sick/casual
 * leave days; unpaid = every Loss of Pay day belonging to an approved request.
 */
export async function rebuildMonthlyBalance(
  db: Db,
  userId: string,
  year: number,
  month: number,
) {
  const from = new Date(year, month - 1, 1);
  const to = new Date(year, month, 1);

  const [paidLeavesUsed, unpaidLeavesUsed] = await Promise.all([
    db.attendance.count({
      where: {
        userId,
        status: "ABSENT",
        date: { gte: from, lt: to },
        leaveRequest: {
          is: { status: "APPROVED", leaveType: { in: CAPPED_LEAVE_TYPES } },
        },
      },
    }),
    db.attendance.count({
      where: {
        userId,
        status: "LEAVE",
        date: { gte: from, lt: to },
        leaveRequest: { is: { status: "APPROVED" } },
      },
    }),
  ]);

  await db.monthlyLeaveBalance.upsert({
    where: { userId_year_month: { userId, year, month } },
    update: { paidLeavesUsed, unpaidLeavesUsed },
    create: { userId, year, month, paidLeavesUsed, unpaidLeavesUsed },
  });

  return { paidLeavesUsed, unpaidLeavesUsed };
}

import { prisma } from "@/lib/db";
import { LeaveType } from "@prisma/client";
import {
  CAPPED_LEAVE_TYPES,
  allocateLeaveDays,
  isCappedLeaveType,
} from "./policy";
import { rebuildMonthlyBalance } from "./balance";
import { getCarryIn } from "./allowance";

/**
 * Write one attendance row per day of an approved leave request and refresh the
 * monthly balance. Sick/casual days beyond the month's paid allowance (2, plus any
 * unused days carried over from earlier months of the year) are stored as LEAVE
 * (Loss of Pay); the rest as ABSENT (paid leave).
 *
 * Safe to run again on an already-applied request (e.g. after its type changes):
 * its own rows are excluded from the "paid days used" count and then overwritten,
 * and the balance is rebuilt from attendance rather than incremented.
 *
 * The request's `leaveType` must already be saved with the value passed here, as
 * the balance rebuild reads the type from the database.
 */
export async function applyLeaveToAttendance(params: {
  leaveRequest: { id: string; userId: string; startDate: Date; endDate: Date };
  leaveType: LeaveType;
}): Promise<{ totalDays: number; lopDays: number }> {
  const { leaveRequest, leaveType } = params;
  const { id } = leaveRequest;

  const dates: Date[] = [];
  const cursor = new Date(leaveRequest.startDate);
  const endDate = new Date(leaveRequest.endDate);
  cursor.setHours(0, 0, 0, 0);
  endDate.setHours(23, 59, 59, 999);

  while (cursor <= endDate) {
    dates.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  const months = Array.from(
    new Set(dates.map((d) => `${d.getFullYear()}-${d.getMonth() + 1}`)),
  ).map((key) => {
    const [year, month] = key.split("-").map(Number);
    return {
      key,
      year,
      month,
      from: new Date(year, month - 1, 1),
      to: new Date(year, month, 1),
    };
  });

  const cappedLeave = {
    status: "APPROVED" as const,
    leaveType: { in: CAPPED_LEAVE_TYPES },
  };

  const lopDays = await prisma.$transaction(async (tx) => {
    // Touch each month's balance row first. The row lock serialises concurrent
    // approvals for the same staff/month so two requests can't both claim the
    // last paid day.
    for (const { year, month } of months) {
      await tx.monthlyLeaveBalance.upsert({
        where: {
          userId_year_month: { userId: leaveRequest.userId, year, month },
        },
        update: { updatedAt: new Date() },
        create: { userId: leaveRequest.userId, year, month },
      });
    }

    // Paid days already used this month by the staff member's *other* approved
    // sick/casual leaves (this request is excluded so re-applying can't double count).
    const paidUsedByMonth = new Map<string, number>();
    if (isCappedLeaveType(leaveType)) {
      for (const { key, from, to } of months) {
        paidUsedByMonth.set(
          key,
          await tx.attendance.count({
            where: {
              userId: leaveRequest.userId,
              status: "ABSENT",
              date: { gte: from, lt: to },
              leaveRequest: { is: { ...cappedLeave, id: { not: id } } },
            },
          }),
        );
      }
    }

    // Unused paid days carried into the request's first month; later months in the
    // request get theirs from what this request leaves unused (see allocateLeaveDays)
    const carryIn = isCappedLeaveType(leaveType)
      ? await getCarryIn(
          tx,
          leaveRequest.userId,
          months[0].year,
          months[0].month,
          { includeUnapprovedAbsent: true },
        )
      : 0;

    const allocation = allocateLeaveDays({
      dates,
      leaveType,
      paidUsedByMonth,
      carryIn,
    });

    for (const { date, status: dayStatus } of allocation) {
      await tx.attendance.upsert({
        where: {
          userId_date: { userId: leaveRequest.userId, date },
        },
        update: { status: dayStatus, leaveRequestId: id },
        create: {
          userId: leaveRequest.userId,
          date,
          status: dayStatus,
          leaveRequestId: id,
        },
      });
    }

    // Rebuild each month's balance from the attendance records so it always
    // matches what the attendance system shows.
    for (const { year, month } of months) {
      await rebuildMonthlyBalance(tx, leaveRequest.userId, year, month);
    }

    return allocation.filter((d) => d.status === "LEAVE").length;
  });

  return { totalDays: dates.length, lopDays };
}

import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole, LeaveRequestStatus, LeaveType } from "@prisma/client";
import { publish } from "@/lib/pubsub";
import { invalidateLeaveRequestsCache } from "@/lib/cache/leave-requests";
import { sendLeaveApprovedEmail, sendLeaveRejectedEmail } from "@/lib/email/service";

type RouteContext = {
  params: Promise<{ id: string }>;
};

// PATCH /api/leave-requests/[id]/approve - Approve or reject leave request
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role as UserRole;
    const userId = session.user.id;
    const { id } = await context.params;

    // Only Directors and Project Managers can approve/reject
    if (
      userRole !== UserRole.DIRECTOR &&
      userRole !== UserRole.PROJECT_MANAGER
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "You do not have permission to approve leave requests",
        },
        { status: 403 },
      );
    }

    const leaveRequest = await prisma.leaveRequest.findUnique({
      where: { id },
    });

    if (!leaveRequest) {
      return NextResponse.json(
        { success: false, error: "Leave request not found" },
        { status: 404 },
      );
    }

    // Allow updating approved requests to change between ABSENT and LEAVE (Loss of Pay)
    // Only reject if status is REJECTED or CANCELLED
    if (
      leaveRequest.status === "REJECTED" ||
      leaveRequest.status === "CANCELLED"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Rejected or cancelled leave requests cannot be modified",
        },
        { status: 400 },
      );
    }

    const body = await request.json();
    const { approved, rejectionReason, attendanceStatus } = body;

    if (typeof approved !== "boolean") {
      return NextResponse.json(
        { success: false, error: "Approved status is required" },
        { status: 400 },
      );
    }

    // Validate attendanceStatus if provided
    const validAttendanceStatus =
      attendanceStatus === "LEAVE" ? "LEAVE" : "ABSENT";

    const status: LeaveRequestStatus = approved ? "APPROVED" : "REJECTED";

    const updatedRequest = await prisma.leaveRequest.update({
      where: { id },
      data: {
        status,
        approvedBy: userId,
        approvedAt: new Date(),
        rejectionReason:
          !approved && rejectionReason ? rejectionReason.trim() : null,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        approver: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    await invalidateLeaveRequestsCache(leaveRequest.userId);

    // If approved, batch attendance upserts and leave balance in one transaction
    if (approved) {
      const dates: Date[] = [];
      const cursor = new Date(leaveRequest.startDate);
      const endDate = new Date(leaveRequest.endDate);
      cursor.setHours(0, 0, 0, 0);
      endDate.setHours(23, 59, 59, 999);

      while (cursor <= endDate) {
        dates.push(new Date(cursor));
        cursor.setDate(cursor.getDate() + 1);
      }

      const isPaidLeave =
        leaveRequest.leaveType === LeaveType.SICK_LEAVE ||
        leaveRequest.leaveType === LeaveType.CASUAL_LEAVE ||
        leaveRequest.leaveType === LeaveType.EARNED_LEAVE ||
        leaveRequest.leaveType === LeaveType.COMPENSATORY_LEAVE;

      await prisma.$transaction(async (tx) => {
        // Batch attendance upserts
        for (const date of dates) {
          const dateStart = new Date(date);
          dateStart.setHours(0, 0, 0, 0);
          await tx.attendance.upsert({
            where: {
              userId_date: {
                userId: leaveRequest.userId,
                date: dateStart,
              },
            },
            update: {
              status: validAttendanceStatus as any,
              leaveRequestId: id,
            },
            create: {
              userId: leaveRequest.userId,
              date: dateStart,
              status: validAttendanceStatus as any,
              leaveRequestId: id,
            },
          });
        }

        // Batch leave balance: one findMany for all affected months, then create/update per month
        if (isPaidLeave && dates.length > 0) {
          const monthKeys = Array.from(
            new Set(dates.map((d) => `${d.getFullYear()}-${d.getMonth() + 1}`)),
          ).map((key) => {
            const [y, m] = key.split("-").map(Number);
            return { year: y, month: m };
          });

          const existingBalances = await tx.monthlyLeaveBalance.findMany({
            where: {
              userId: leaveRequest.userId,
              OR: monthKeys.map((k) => ({ year: k.year, month: k.month })),
            },
          });

          const existingByKey = new Map(
            existingBalances.map((b) => [`${b.year}-${b.month}`, b]),
          );

          for (const { year, month } of monthKeys) {
            const daysInMonth = dates.filter(
              (d) => d.getFullYear() === year && d.getMonth() + 1 === month,
            ).length;
            const key = `${year}-${month}`;
            const bal = existingByKey.get(key);
            const paidBefore = bal?.paidLeavesUsed ?? 0;
            const paidIncrement = Math.min(
              daysInMonth,
              Math.max(0, 2 - paidBefore),
            );
            const unpaidIncrement = daysInMonth - paidIncrement;

            if (!bal) {
              await tx.monthlyLeaveBalance.create({
                data: {
                  userId: leaveRequest.userId,
                  year,
                  month,
                  paidLeavesUsed: paidIncrement,
                  unpaidLeavesUsed: unpaidIncrement,
                },
              });
            } else {
              await tx.monthlyLeaveBalance.update({
                where: {
                  userId_year_month: {
                    userId: leaveRequest.userId,
                    year,
                    month,
                  },
                },
                data: {
                  ...(paidIncrement > 0 && {
                    paidLeavesUsed: { increment: paidIncrement },
                  }),
                  ...(unpaidIncrement > 0 && {
                    unpaidLeavesUsed: { increment: unpaidIncrement },
                  }),
                },
              });
            }
          }
        }
      });
    }

    // Create notification for the user (both approved and rejected)
    try {
      // Get approver's name for the notification
      const approver = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true },
      });
      const approverName =
        approver?.name || approver?.email?.split("@")[0] || "Admin";

      // Format date range
      const startDate = new Date(leaveRequest.startDate);
      const endDate = new Date(leaveRequest.endDate);
      const isSingleDay = startDate.toDateString() === endDate.toDateString();
      const dateRange = isSingleDay
        ? startDate.toLocaleDateString()
        : `${startDate.toLocaleDateString()} - ${endDate.toLocaleDateString()}`;

      let title: string;
      let message: string;

      if (!approved) {
        // Rejected notification
        title = "Leave Request Rejected";
        const reasonText = updatedRequest.rejectionReason
          ? ` Reason: ${updatedRequest.rejectionReason}`
          : "";
        message = `${approverName} rejected your leave request for ${dateRange}.${reasonText}`;
      } else {
        // Approved notification
        const isStatusChange = leaveRequest.status === "APPROVED";

        // Format notification similar to task assignments
        title = isStatusChange
          ? "Leave Request Updated"
          : validAttendanceStatus === "LEAVE"
            ? "Leave Request Marked as Loss of Pay"
            : "Leave Request Approved";

        message = isStatusChange
          ? validAttendanceStatus === "LEAVE"
            ? `${approverName} updated your leave request to Loss of Pay for ${dateRange}`
            : `${approverName} updated your leave request to Approved Leave for ${dateRange}`
          : validAttendanceStatus === "LEAVE"
            ? `${approverName} marked your leave request as Loss of Pay for ${dateRange}`
            : `${approverName} approved your leave request for ${dateRange}`;
      }

      const notification = await prisma.notification.create({
        data: {
          userId: leaveRequest.userId,
          type: "TASK_ASSIGNED", // Using TASK_ASSIGNED type for leave-related notifications (same as task assignments)
          title: title,
          message: message,
        },
      });

      console.log(
        `[Leave Request API] Created notification for user ${leaveRequest.userId}:`,
        notification.id,
      );

      // Publish notification event for real-time updates
      const publishData = {
        notification: {
          ...notification,
          createdAt: notification.createdAt.toISOString(),
        },
        leaveRequest: updatedRequest,
      };
      await publish(`notifications:user:${leaveRequest.userId}`, publishData);
      console.log(
        `[Leave Request API] Published notification event to notifications:user:${leaveRequest.userId}`,
      );
    } catch (error) {
      logger.error("Failed to create notification:", error);
    }

    // Send email notification
    try {
      const userEmail = updatedRequest.user?.email;
      const approverName = updatedRequest.approver?.name || "Admin";
      const startDateStr = new Date(leaveRequest.startDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
      const endDateStr = new Date(leaveRequest.endDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
      if (userEmail) {
        if (approved) {
          await sendLeaveApprovedEmail({
            to: userEmail,
            userName: updatedRequest.user?.name || "Team Member",
            leaveType: leaveRequest.leaveType,
            startDate: startDateStr,
            endDate: endDateStr,
            approverName,
          });
        } else {
          await sendLeaveRejectedEmail({
            to: userEmail,
            userName: updatedRequest.user?.name || "Team Member",
            leaveType: leaveRequest.leaveType,
            startDate: startDateStr,
            endDate: endDateStr,
            approverName,
            reason: updatedRequest.rejectionReason || undefined,
          });
        }
      }
    } catch (emailErr) {
      logger.error("Failed to send leave email:", emailErr);
    }

    // Publish to Redis for SSE - notify user about approval
    try {
      await publish(`leave-requests:user:${leaveRequest.userId}`, {
        leaveRequest: updatedRequest,
        action: approved ? "approved" : "rejected",
        userId: userId,
      });
      // Also publish to general leave requests channel
      await publish("leave-requests:updated", {
        leaveRequest: updatedRequest,
        action: approved ? "approved" : "rejected",
        userId: userId,
      });
    } catch (error) {
      logger.error("Failed to publish leave request event:", error);
    }

    return NextResponse.json({
      success: true,
      data: updatedRequest,
    });
  } catch (error) {
    logger.error("Leave request approve/reject error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

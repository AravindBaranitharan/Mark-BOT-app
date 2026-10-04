import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole, LeaveRequestStatus, LeaveType } from "@prisma/client";
import { MONTHLY_PAID_LEAVE_LIMIT } from "@/lib/leave/policy";
import { applyLeaveToAttendance } from "@/lib/leave/apply";
import { publish } from "@/lib/pubsub";
import { invalidateLeaveRequestsCache } from "@/lib/cache/leave-requests";
import { sendLeaveApprovedEmail, sendLeaveRejectedEmail } from "@/lib/email/service";
import { hasPermission } from "@/lib/rbac/guard";
import { leaveDecisionDeniedMessage } from "@/lib/leave/approval-rules";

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
    if (!hasPermission(userRole, "APPROVE_LEAVE_REQUEST")) {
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

    // Nobody decides their own request, and a Project Manager's (or
    // Director's) request can only be decided by a Director
    const requester = await prisma.user.findUnique({
      where: { id: leaveRequest.userId },
      select: { role: true },
    });
    const denied = leaveDecisionDeniedMessage(
      { id: userId, role: userRole },
      { id: leaveRequest.userId, role: requester?.role ?? "" },
    );
    if (denied) {
      return NextResponse.json(
        { success: false, error: denied },
        { status: 403 },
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
    const { approved, rejectionReason, leaveType } = body;

    if (typeof approved !== "boolean") {
      return NextResponse.json(
        { success: false, error: "Approved status is required" },
        { status: 400 },
      );
    }

    // Approvers may reclassify the request (e.g. to earned/compensatory leave),
    // which staff can't request themselves.
    if (leaveType !== undefined && !Object.values(LeaveType).includes(leaveType)) {
      return NextResponse.json(
        { success: false, error: "Invalid leave type" },
        { status: 400 },
      );
    }
    const effectiveLeaveType: LeaveType =
      approved && leaveType ? leaveType : leaveRequest.leaveType;

    const status: LeaveRequestStatus = approved ? "APPROVED" : "REJECTED";

    const updatedRequest = await prisma.leaveRequest.update({
      where: { id },
      data: {
        status,
        leaveType: effectiveLeaveType,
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

    // If approved, write the attendance rows and refresh the monthly balance.
    // Sick/casual days beyond the monthly paid allowance become Loss of Pay.
    let totalDays = 0;
    let lopDays = 0;
    if (approved) {
      ({ totalDays, lopDays } = await applyLeaveToAttendance({
        leaveRequest,
        leaveType: effectiveLeaveType,
      }));
    }
    const allDaysLop = approved && totalDays > 0 && lopDays === totalDays;
    const someDaysLop = approved && lopDays > 0 && !allDaysLop;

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
          : allDaysLop
            ? "Leave Request Marked as Loss of Pay"
            : "Leave Request Approved";

        message = isStatusChange
          ? allDaysLop
            ? `${approverName} updated your leave request to Loss of Pay for ${dateRange}`
            : `${approverName} updated your leave request to Approved Leave for ${dateRange}`
          : allDaysLop
            ? `${approverName} marked your leave request as Loss of Pay for ${dateRange}`
            : `${approverName} approved your leave request for ${dateRange}`;

        // Beyond the monthly paid allowance the extra days are unpaid
        if (someDaysLop) {
          message += `. ${lopDays} of ${totalDays} day(s) exceed your ${MONTHLY_PAID_LEAVE_LIMIT} paid leaves per month and are Loss of Pay`;
        } else if (allDaysLop && effectiveLeaveType !== LeaveType.LOSS_OF_PAY) {
          message += `. You have used your ${MONTHLY_PAID_LEAVE_LIMIT} paid leaves for the month`;
        }
      }

      const notification = await prisma.notification.create({
        data: {
          userId: leaveRequest.userId,
          type: approved ? "APPROVAL_APPROVED" : "APPROVAL_REJECTED",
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
            leaveType: effectiveLeaveType,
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
      meta: { totalDays, lopDays },
    });
  } catch (error) {
    logger.error("Leave request approve/reject error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

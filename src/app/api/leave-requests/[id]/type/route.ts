import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole, LeaveType } from "@prisma/client";
import { publish } from "@/lib/pubsub";
import { invalidateLeaveRequestsCache } from "@/lib/cache/leave-requests";
import { hasPermission } from "@/lib/rbac/guard";
import { MONTHLY_PAID_LEAVE_LIMIT } from "@/lib/leave/policy";
import { applyLeaveToAttendance } from "@/lib/leave/apply";
import { leaveDecisionDeniedMessage } from "@/lib/leave/approval-rules";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const typeLabel = (t: string) =>
  t
    .split("_")
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(" ");

// PATCH /api/leave-requests/[id]/type - Change a leave request's type at any time.
// Approvers only (directors and project managers). If the request is already
// approved, its attendance rows and the monthly balance are re-applied so the
// paid / Loss of Pay split follows the new type.
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    if (
      !hasPermission(session.user.role as UserRole, "APPROVE_LEAVE_REQUEST")
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "You do not have permission to change leave types",
        },
        { status: 403 },
      );
    }

    const { id } = await context.params;
    const { leaveType } = await request.json();

    if (!Object.values(LeaveType).includes(leaveType)) {
      return NextResponse.json(
        { success: false, error: "Invalid leave type" },
        { status: 400 },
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

    // Same rule as approving: not your own request, and a Project Manager's
    // request is a Director's call
    const requester = await prisma.user.findUnique({
      where: { id: leaveRequest.userId },
      select: { role: true },
    });
    const denied = leaveDecisionDeniedMessage(
      { id: session.user.id, role: session.user.role as string },
      { id: leaveRequest.userId, role: requester?.role ?? "" },
    );
    if (denied) {
      return NextResponse.json(
        { success: false, error: denied },
        { status: 403 },
      );
    }

    if (leaveRequest.leaveType === leaveType) {
      return NextResponse.json({ success: true, data: leaveRequest });
    }

    // Save the type first: the balance rebuild reads it from the database
    const updatedRequest = await prisma.leaveRequest.update({
      where: { id },
      data: { leaveType },
      include: {
        user: { select: { id: true, name: true, email: true } },
        approver: { select: { id: true, name: true, email: true } },
      },
    });

    let totalDays = 0;
    let lopDays = 0;
    if (updatedRequest.status === "APPROVED") {
      ({ totalDays, lopDays } = await applyLeaveToAttendance({
        leaveRequest: updatedRequest,
        leaveType,
      }));
    }

    await invalidateLeaveRequestsCache(leaveRequest.userId);

    // Let the staff member know their leave was reclassified
    try {
      const changer = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { name: true, email: true },
      });
      const changerName =
        changer?.name || changer?.email?.split("@")[0] || "An admin";
      let message = `${changerName} changed your leave type from ${typeLabel(leaveRequest.leaveType)} to ${typeLabel(leaveType)}`;
      if (updatedRequest.status === "APPROVED" && lopDays > 0) {
        message += `. ${lopDays} of ${totalDays} day(s) are Loss of Pay (paid leave is limited to ${MONTHLY_PAID_LEAVE_LIMIT} days a month)`;
      }
      const notification = await prisma.notification.create({
        data: {
          userId: leaveRequest.userId,
          type: "APPROVAL_APPROVED",
          title: "Leave Type Updated",
          message,
        },
      });
      await publish(`notifications:user:${leaveRequest.userId}`, {
        notification: {
          ...notification,
          createdAt: notification.createdAt.toISOString(),
        },
        leaveRequest: updatedRequest,
      });
    } catch (error) {
      logger.error("Failed to notify leave type change:", error);
    }

    try {
      await publish(`leave-requests:user:${leaveRequest.userId}`, {
        leaveRequest: updatedRequest,
        action: "updated",
      });
      await publish("leave-requests:updated", {
        leaveRequest: updatedRequest,
        action: "updated",
      });
    } catch (error) {
      logger.error("Failed to publish leave type change:", error);
    }

    return NextResponse.json({
      success: true,
      data: updatedRequest,
      meta: { totalDays, lopDays },
    });
  } catch (error) {
    logger.error("Leave type change error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole, AttendanceStatus } from "@prisma/client";
import { startOfDay, parseISO, format } from "date-fns";
import { invalidateAttendanceCache } from "@/lib/cache/attendance";
import { publish } from "@/lib/pubsub";
import { hasPermission } from "@/lib/rbac/guard";
import { rebuildMonthlyBalance } from "@/lib/leave/balance";

type RouteContext = {
  params: Promise<{ id: string }>;
};

// GET /api/attendance/[id] - Get specific attendance record
export async function GET(request: NextRequest, context: RouteContext) {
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

    const attendance = await prisma.attendance.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
        leaveRequest: {
          select: {
            id: true,
            leaveType: true,
            reason: true,
            status: true,
          },
        },
      },
    });

    if (!attendance) {
      return NextResponse.json(
        { success: false, error: "Attendance record not found" },
        { status: 404 },
      );
    }

    // Check permissions: user can view their own, Directors/PMs can view any
    if (
      attendance.userId !== userId &&
      userRole !== UserRole.DIRECTOR &&
      userRole !== UserRole.PROJECT_MANAGER
    ) {
      return NextResponse.json(
        { success: false, error: "You can only view your own attendance" },
        { status: 403 },
      );
    }

    return NextResponse.json({
      success: true,
      data: attendance,
    });
  } catch (error) {
    logger.error("Attendance fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

// PATCH /api/attendance/[id] - Update attendance record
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

    const attendance = await prisma.attendance.findUnique({
      where: { id },
    });

    if (!attendance) {
      return NextResponse.json(
        { success: false, error: "Attendance record not found" },
        { status: 404 },
      );
    }

    // Check permissions: user can update their own, Directors/PMs can update any
    if (
      attendance.userId !== userId &&
      !hasPermission(userRole, "MANAGE_ATTENDANCE")
    ) {
      return NextResponse.json(
        { success: false, error: "You can only update your own attendance" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const { status, checkInTime, checkOutTime, notes, leaveRequestId } = body;

    // Validate status if provided
    if (status && !Object.values(AttendanceStatus).includes(status)) {
      return NextResponse.json(
        { success: false, error: "Invalid attendance status" },
        { status: 400 },
      );
    }

    // Validate check-in/check-out times
    const finalCheckIn =
      checkInTime !== undefined
        ? checkInTime
          ? new Date(checkInTime)
          : null
        : attendance.checkInTime;
    const finalCheckOut =
      checkOutTime !== undefined
        ? checkOutTime
          ? new Date(checkOutTime)
          : null
        : attendance.checkOutTime;

    if (finalCheckIn && finalCheckOut && finalCheckOut <= finalCheckIn) {
      return NextResponse.json(
        { success: false, error: "Check-out time must be after check-in time" },
        { status: 400 },
      );
    }

    // If leave request is provided, verify it exists and belongs to user
    if (leaveRequestId) {
      const leaveRequest = await prisma.leaveRequest.findFirst({
        where: {
          id: leaveRequestId,
          userId: attendance.userId,
          status: "APPROVED",
        },
      });

      if (!leaveRequest) {
        return NextResponse.json(
          { success: false, error: "Invalid or unapproved leave request" },
          { status: 400 },
        );
      }
    }

    const updatedAttendance = await prisma.attendance.update({
      where: { id },
      data: {
        ...(status && { status }),
        ...(checkInTime !== undefined && { checkInTime: finalCheckIn }),
        ...(checkOutTime !== undefined && { checkOutTime: finalCheckOut }),
        ...(notes !== undefined && { notes: notes || null }),
        ...(leaveRequestId !== undefined && {
          leaveRequestId: leaveRequestId || null,
        }),
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        leaveRequest: {
          select: {
            id: true,
            leaveType: true,
            reason: true,
          },
        },
      },
    });

    // Keep the monthly leave balance in step when a leave day flips between paid and
    // Loss of Pay (or is linked to / unlinked from a leave request)
    const statusChanged = !!status && status !== attendance.status;
    const isLeaveDay = !!(attendance.leaveRequestId || updatedAttendance.leaveRequest);
    if (isLeaveDay && (statusChanged || leaveRequestId !== undefined)) {
      const d = new Date(updatedAttendance.date);
      await rebuildMonthlyBalance(
        prisma,
        updatedAttendance.userId,
        d.getFullYear(),
        d.getMonth() + 1,
      );
    }

    // Tell the staff member when one of their days moves to or from Loss of Pay
    if (
      statusChanged &&
      (status === "LEAVE" || attendance.status === "LEAVE") &&
      attendance.userId !== userId
    ) {
      try {
        const actor = await prisma.user.findUnique({
          where: { id: userId },
          select: { name: true, email: true },
        });
        const actorName = actor?.name || actor?.email?.split("@")[0] || "An admin";
        const label = (s: string) =>
          s === "LEAVE"
            ? "Loss of Pay"
            : s === "ABSENT" && isLeaveDay
              ? "paid leave"
              : s.toLowerCase().replace(/_/g, " ");
        const notification = await prisma.notification.create({
          data: {
            userId: attendance.userId,
            type: "APPROVAL_APPROVED",
            title: "Attendance Updated",
            message: `${actorName} changed ${format(new Date(updatedAttendance.date), "MMM d, yyyy")} from ${label(attendance.status)} to ${label(status)}`,
          },
        });
        await publish(`notifications:user:${attendance.userId}`, {
          notification: {
            ...notification,
            createdAt: notification.createdAt.toISOString(),
          },
        });
      } catch (e) {
        logger.error("Failed to notify attendance change:", e);
      }
    }

    const dateStr = format(new Date(updatedAttendance.date), "yyyy-MM-dd");
    await invalidateAttendanceCache(updatedAttendance.userId, dateStr, dateStr);
    try {
      const monthKey = dateStr.slice(0, 7);
      await publish(`attendance:${monthKey}`, {
        type: "updated",
        attendance: updatedAttendance,
      });
      await publish(`attendance:user:${updatedAttendance.userId}`, {
        type: "updated",
        attendance: updatedAttendance,
      });
      await publish(`attendance:date:${dateStr}`, {
        type: "updated",
        attendance: updatedAttendance,
      });
      await publish("attendance:all", {
        type: "updated",
        attendance: updatedAttendance,
      });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      data: updatedAttendance,
    });
  } catch (error) {
    logger.error("Attendance update error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

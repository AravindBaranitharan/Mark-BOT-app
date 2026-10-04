import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole, LeaveRequestStatus, LeaveType } from "@prisma/client";
import { startOfDay, endOfDay, parseISO } from "date-fns";
import {
  getCachedLeaveRequests,
  cacheLeaveRequests,
  invalidateLeaveRequestsCache,
} from "@/lib/cache/leave-requests";
import { publish } from "@/lib/pubsub";
import { hasPermission } from "@/lib/rbac/guard";
import {
  STAFF_EXHAUSTED_TYPES,
  STAFF_PAID_TYPES,
  getPaidLeaveAvailability,
} from "@/lib/leave/eligibility";

// GET /api/leave-requests - Get leave requests
export async function GET(request: NextRequest) {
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

    const { searchParams } = new URL(request.url);
    const targetUserId = searchParams.get("userId");
    const status = searchParams.get("status") as LeaveRequestStatus | null;
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const scope =
      userRole === UserRole.DIRECTOR || userRole === UserRole.PROJECT_MANAGER
        ? (targetUserId ?? "all")
        : userId;

    const cached = await getCachedLeaveRequests(
      scope,
      status,
      startDate,
      endDate,
    );
    if (cached) {
      return NextResponse.json({
        success: true,
        data: cached,
        cached: true,
      });
    }

    // Build where clause
    const where: any = {};

    // Directors and Project Managers can see all requests
    if (
      userRole === UserRole.DIRECTOR ||
      userRole === UserRole.PROJECT_MANAGER
    ) {
      if (targetUserId) {
        where.userId = targetUserId;
      }
    } else {
      // Other roles can only see their own requests
      where.userId = userId;
    }

    if (status) {
      where.status = status;
    }

    if (startDate && endDate) {
      where.OR = [
        {
          startDate: {
            lte: endOfDay(parseISO(endDate)),
          },
          endDate: {
            gte: startOfDay(parseISO(startDate)),
          },
        },
      ];
    }

    const leaveRequests = await prisma.leaveRequest.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
        approver: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        // Include attendance records to check if it's Loss of Pay
        _count: {
          select: {
            attendances: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    // Fetch attendance records for approved leave requests to check status
    const approvedRequestIds = leaveRequests
      .filter((lr) => lr.status === "APPROVED")
      .map((lr) => lr.id);

    const attendanceStatusMap: Record<string, string> = {};
    if (approvedRequestIds.length > 0) {
      const attendances = await prisma.attendance.findMany({
        where: {
          leaveRequestId: {
            in: approvedRequestIds,
          },
        },
        select: {
          leaveRequestId: true,
          status: true,
        },
      });

      // A request is "LEAVE" (Loss of Pay) only when every one of its days is unpaid.
      // A request with some paid and some Loss of Pay days (the monthly cap kicked in
      // part-way) is shown as a normal approved leave; its calendar shows the split.
      const dayCounts = new Map<string, { total: number; lop: number }>();
      attendances.forEach((att) => {
        if (!att.leaveRequestId) return;
        const c = dayCounts.get(att.leaveRequestId) ?? { total: 0, lop: 0 };
        c.total++;
        if (att.status === "LEAVE") c.lop++;
        dayCounts.set(att.leaveRequestId, c);
      });
      dayCounts.forEach((c, requestId) => {
        attendanceStatusMap[requestId] = c.lop === c.total ? "LEAVE" : "ABSENT";
      });
    }

    // Add attendance status to leave requests
    const leaveRequestsWithStatus = leaveRequests.map((lr) => ({
      ...lr,
      attendanceStatus: attendanceStatusMap[lr.id] || null,
    }));

    await cacheLeaveRequests(
      leaveRequestsWithStatus,
      scope,
      status,
      startDate,
      endDate,
    );

    return NextResponse.json({
      success: true,
      data: leaveRequestsWithStatus,
    });
  } catch (error) {
    logger.error("Leave requests fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

// POST /api/leave-requests - Create leave request
export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userId = session.user.id;

    const body = await request.json();
    const { startDate, endDate, leaveType, reason } = body;

    if (!startDate || !endDate || !leaveType || !reason) {
      return NextResponse.json(
        {
          success: false,
          error: "Start date, end date, leave type, and reason are required",
        },
        { status: 400 },
      );
    }

    // Validate leave type
    if (!Object.values(LeaveType).includes(leaveType)) {
      return NextResponse.json(
        { success: false, error: "Invalid leave type" },
        { status: 400 },
      );
    }

    // Parse dates
    const start = startOfDay(parseISO(startDate));
    const end = endOfDay(parseISO(endDate));

    // Validate date range
    if (end < start) {
      return NextResponse.json(
        { success: false, error: "End date must be after start date" },
        { status: 400 },
      );
    }

    // Check for overlapping leave requests
    const overlappingRequest = await prisma.leaveRequest.findFirst({
      where: {
        userId,
        status: {
          in: ["PENDING", "APPROVED"],
        },
        OR: [
          {
            startDate: {
              lte: end,
            },
            endDate: {
              gte: start,
            },
          },
        ],
      },
    });

    if (overlappingRequest) {
      return NextResponse.json(
        {
          success: false,
          error: "You already have a leave request for this date range",
        },
        { status: 400 },
      );
    }

    // Staff may only request sick/casual leave while paid days remain this month,
    // and only Loss of Pay once they're used up. Other types are set by approvers.
    if (!hasPermission(session.user.role as UserRole, "APPROVE_LEAVE_REQUEST")) {
      const { exhausted, limit } = await getPaidLeaveAvailability(
        userId,
        start,
        end,
      );
      const allowed = exhausted ? STAFF_EXHAUSTED_TYPES : STAFF_PAID_TYPES;
      if (!allowed.includes(leaveType)) {
        return NextResponse.json(
          {
            success: false,
            error: exhausted
              ? `You have used your ${limit} paid leaves for this month. Please request Loss of Pay.`
              : "You can only request Sick or Casual leave. Other leave types are assigned by an approver.",
          },
          { status: 400 },
        );
      }
    }

    const leaveRequest = await prisma.leaveRequest.create({
      data: {
        userId,
        startDate: start,
        endDate: end,
        leaveType,
        reason: reason.trim(),
        status: "PENDING",
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    await invalidateLeaveRequestsCache(userId);

    try {
      await publish(`leave-requests:user:${userId}`, { leaveRequest, action: "created" });
      await publish("leave-requests:updated", { leaveRequest, action: "created" });
    } catch (e) {
      // Non-fatal: cache invalidated, real-time is best-effort
    }

    return NextResponse.json({
      success: true,
      data: leaveRequest,
    });
  } catch (error) {
    logger.error("Leave request create error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { UserRole, LeaveType } from "@prisma/client";
import { endOfDay, parseISO, startOfDay } from "date-fns";
import { hasPermission } from "@/lib/rbac/guard";
import {
  STAFF_EXHAUSTED_TYPES,
  STAFF_PAID_TYPES,
  getPaidLeaveAvailability,
} from "@/lib/leave/eligibility";

// GET /api/leave-requests/eligibility?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
// Which leave types the caller may request for that date range.
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { searchParams } = new URL(request.url);
    const startParam = searchParams.get("startDate");
    if (!startParam) {
      return NextResponse.json(
        { success: false, error: "startDate is required" },
        { status: 400 },
      );
    }
    const start = startOfDay(parseISO(startParam));
    const end = endOfDay(parseISO(searchParams.get("endDate") || startParam));
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
      return NextResponse.json(
        { success: false, error: "Invalid date range" },
        { status: 400 },
      );
    }

    const availability = await getPaidLeaveAvailability(
      session.user.id,
      start,
      end,
    );

    const isApprover = hasPermission(
      session.user.role as UserRole,
      "APPROVE_LEAVE_REQUEST",
    );
    const allowedTypes: LeaveType[] = isApprover
      ? Object.values(LeaveType)
      : availability.exhausted
        ? STAFF_EXHAUSTED_TYPES
        : STAFF_PAID_TYPES;

    return NextResponse.json({
      success: true,
      data: { ...availability, allowedTypes },
    });
  } catch (error) {
    logger.error("Leave eligibility error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

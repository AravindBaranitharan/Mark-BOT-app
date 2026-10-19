import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { getCarryIn } from "@/lib/leave/allowance";
import { MONTHLY_PAID_LEAVE_LIMIT } from "@/lib/leave/policy";

// GET /api/leave-balance - Get monthly leave balance for a user
export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role as UserRole;
    const userId = session.user.id;

    const { searchParams } = new URL(request.url);
    const targetUserId = searchParams.get("userId");
    const yearParam = searchParams.get("year");
    const monthParam = searchParams.get("month");

    // Determine which user's balance to fetch
    let queryUserId = userId;

    // Directors and Project Managers can view any user's balance
    if (userRole === UserRole.DIRECTOR || userRole === UserRole.PROJECT_MANAGER) {
      if (targetUserId) {
        queryUserId = targetUserId;
      }
    } else {
      // Other roles can only view their own balance
      if (targetUserId && targetUserId !== userId) {
        return NextResponse.json(
          { success: false, error: "You can only view your own leave balance" },
          { status: 403 }
        );
      }
    }

    // Default to current month if not specified
    const now = new Date();
    const year = yearParam ? parseInt(yearParam, 10) : now.getFullYear();
    const month = monthParam ? parseInt(monthParam, 10) : now.getMonth() + 1;

    // Validate month
    if (month < 1 || month > 12) {
      return NextResponse.json(
        { success: false, error: "Invalid month. Must be between 1 and 12" },
        { status: 400 }
      );
    }

    // Get or create monthly leave balance
    let leaveBalance = await prisma.monthlyLeaveBalance.findUnique({
      where: {
        userId_year_month: {
          userId: queryUserId,
          year,
          month,
        },
      },
    });

    // If not found, create with default values
    if (!leaveBalance) {
      leaveBalance = await prisma.monthlyLeaveBalance.create({
        data: {
          userId: queryUserId,
          year,
          month,
          paidLeavesUsed: 0,
          unpaidLeavesUsed: 0,
        },
      });
    }

    // Unused paid leaves from earlier months of the year roll into this month
    const carriedOver = await getCarryIn(prisma, queryUserId, year, month, {
      includeUnapprovedAbsent: true,
    });
    const allowance = MONTHLY_PAID_LEAVE_LIMIT + carriedOver;
    const remainingPaidLeaves = Math.max(
      0,
      allowance - leaveBalance.paidLeavesUsed,
    );

    return NextResponse.json({
      success: true,
      data: {
        paidLeavesUsed: leaveBalance.paidLeavesUsed,
        unpaidLeavesUsed: leaveBalance.unpaidLeavesUsed,
        remainingPaidLeaves,
        allowance,
        carriedOver,
        totalLeavesUsed: leaveBalance.paidLeavesUsed + leaveBalance.unpaidLeavesUsed,
        year,
        month,
      },
    });
  } catch (error) {
    logger.error("Leave balance fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}


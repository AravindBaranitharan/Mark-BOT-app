import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import {
  startOfDay,
  endOfDay,
  parseISO,
  startOfMonth,
  endOfMonth,
  format,
} from "date-fns";
import {
  getCachedAttendanceStats,
  cacheAttendanceStats,
} from "@/lib/cache/attendance";

// GET /api/attendance/stats - Get attendance statistics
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
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    // Determine which user's stats to fetch
    let fetchUserId = userId;

    // Directors and Project Managers can view any user's stats
    if (
      targetUserId &&
      (userRole === UserRole.DIRECTOR || userRole === UserRole.PROJECT_MANAGER)
    ) {
      fetchUserId = targetUserId;
    } else if (targetUserId && targetUserId !== userId) {
      // Other roles can only view their own stats
      return NextResponse.json(
        {
          success: false,
          error: "You can only view your own attendance statistics",
        },
        { status: 403 },
      );
    }

    // Determine date range
    let start: Date;
    let end: Date;
    let startStr: string;
    let endStr: string;

    if (startDate && endDate) {
      start = startOfDay(parseISO(startDate));
      end = endOfDay(parseISO(endDate));
      startStr = startDate;
      endStr = endDate;
    } else {
      // Default to current month
      const now = new Date();
      start = startOfMonth(now);
      end = endOfMonth(now);
      startStr = format(start, "yyyy-MM-dd");
      endStr = format(end, "yyyy-MM-dd");
    }

    const cached = await getCachedAttendanceStats(
      fetchUserId,
      startStr,
      endStr,
    );
    if (cached) {
      return NextResponse.json({
        success: true,
        data: cached,
        cached: true,
      });
    }

    // Get all attendance records in the date range
    const attendances = await prisma.attendance.findMany({
      where: {
        userId: fetchUserId,
        date: {
          gte: start,
          lte: end,
        },
      },
    });

    // Calculate statistics
    const totalDays = attendances.length;
    const present = attendances.filter((a) => a.status === "PRESENT").length;
    const absent = attendances.filter((a) => a.status === "ABSENT").length;
    const leave = attendances.filter((a) => a.status === "LEAVE").length;
    const workFromHome = attendances.filter(
      (a) => a.status === "WORK_FROM_HOME",
    ).length;
    const holiday = attendances.filter((a) => a.status === "HOLIDAY").length;

    // Calculate attendance percentage (Present / Total)
    const attendancePercentage =
      totalDays > 0 ? (present / totalDays) * 100 : 0;

    const stats = {
      totalDays,
      present,
      absent,
      leave,
      workFromHome,
      holiday,
      attendancePercentage: Math.round(attendancePercentage * 100) / 100,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    };

    await cacheAttendanceStats(stats, fetchUserId, startStr, endStr);

    return NextResponse.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    logger.error("Attendance stats error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

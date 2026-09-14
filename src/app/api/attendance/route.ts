import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { UserRole, AttendanceStatus } from "@prisma/client";
import { startOfDay, endOfDay, format } from "date-fns";
import { publish } from "@/lib/pubsub";
import {
  parseDateLocal,
  parseDateTimeLocal,
  formatDateTimeLocal,
} from "@/lib/utils";
import {
  getCachedAttendanceList,
  cacheAttendanceList,
  invalidateAttendanceCache,
} from "@/lib/cache/attendance";
import { hasPermission } from "@/lib/rbac/guard";

// GET /api/attendance - Get attendance records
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
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const targetUserId = searchParams.get("userId"); // For admins to view specific user
    const allUsers = searchParams.get("allUsers") === "true"; // Fetch all users for a date (admin only)
    const calendarOnly = searchParams.get("calendarOnly") === "true"; // Optimized query for calendar view

    console.log(`🔍 Attendance API Request:`, {
      sessionUserId: userId,
      targetUserId,
      userRole,
      startDate,
      endDate,
      calendarOnly,
      allUsers,
    });

    // Determine which user's attendance to fetch
    let fetchUserId = userId;
    let fetchAllUsers = false;

    // Directors and Project Managers can view any user's attendance
    if (
      allUsers &&
      (userRole === UserRole.DIRECTOR || userRole === UserRole.PROJECT_MANAGER)
    ) {
      // Admin wants to fetch all users' attendance for a date range
      fetchAllUsers = true;
    } else if (
      targetUserId &&
      (userRole === UserRole.DIRECTOR || userRole === UserRole.PROJECT_MANAGER)
    ) {
      fetchUserId = targetUserId;
    } else if (targetUserId && targetUserId !== userId) {
      // Other roles can only view their own attendance
      return NextResponse.json(
        { success: false, error: "You can only view your own attendance" },
        { status: 403 },
      );
    }

    const cacheUserId = fetchAllUsers ? "all" : fetchUserId;
    if (startDate && endDate) {
      const cached = await getCachedAttendanceList(
        cacheUserId,
        startDate,
        endDate,
        fetchAllUsers,
        calendarOnly ?? false,
      );
      if (cached) {
        return NextResponse.json({
          success: true,
          data: cached,
          cached: true,
        });
      }
    }

    // Build date filter
    const where: any = fetchAllUsers ? {} : { userId: fetchUserId };

    if (startDate && endDate) {
      try {
        const start = startOfDay(parseDateLocal(startDate));
        const end = endOfDay(parseDateLocal(endDate));
        where.date = {
          gte: start,
          lte: end,
        };
      } catch (error) {
        logger.error(
          `❌ Error parsing dates: startDate=${startDate}, endDate=${endDate}`,
          error,
        );
        return NextResponse.json(
          {
            success: false,
            error: `Invalid date format: ${error instanceof Error ? error.message : String(error)}`,
          },
          { status: 400 },
        );
      }
    } else if (startDate) {
      try {
        const start = startOfDay(parseDateLocal(startDate));
        where.date = {
          gte: start,
        };
      } catch (error) {
        logger.error(`❌ Error parsing startDate: ${startDate}`, error);
        return NextResponse.json(
          {
            success: false,
            error: `Invalid startDate format: ${error instanceof Error ? error.message : String(error)}`,
          },
          { status: 400 },
        );
      }
    } else if (endDate) {
      try {
        const end = endOfDay(parseDateLocal(endDate));
        where.date = {
          lte: end,
        };
      } catch (error) {
        logger.error(`❌ Error parsing endDate: ${endDate}`, error);
        return NextResponse.json(
          {
            success: false,
            error: `Invalid endDate format: ${error instanceof Error ? error.message : String(error)}`,
          },
          { status: 400 },
        );
      }
    }

    // Ultra-optimized query for calendar view - minimal data fetch
    // Uses [userId, date] composite index for fast lookups
    if (calendarOnly) {
      // Build optimized where clause that uses the [userId, date] index
      const calendarWhere: any = {};

      if (!fetchAllUsers) {
        // Validate userId
        if (!fetchUserId) {
          logger.error("❌ fetchUserId is missing for calendarOnly query");
          return NextResponse.json(
            { success: false, error: "User ID is required" },
            { status: 400 },
          );
        }

        // For single user queries, verify user is active first
        try {
          const user = await prisma.user.findUnique({
            where: { id: fetchUserId },
            select: { isActive: true },
          });
          if (!user || !user.isActive) {
            console.log(
              `ℹ️ User ${fetchUserId} not found or inactive, returning empty array`,
            );
            return NextResponse.json({
              success: true,
              data: [],
            });
          }
          calendarWhere.userId = fetchUserId; // Uses index: [userId, date]
        } catch (error) {
          logger.error(`❌ Error checking user ${fetchUserId}:`, error);
          throw error;
        }
      } else {
        // For all users queries, filter out deactivated users
        calendarWhere.user = {
          isActive: true,
        };
      }

      if (startDate && endDate) {
        try {
          const start = startOfDay(parseDateLocal(startDate));
          const end = endOfDay(parseDateLocal(endDate));
          calendarWhere.date = {
            gte: start,
            lte: end,
          };
          console.log(
            `📅 Date range: ${formatDateTimeLocal(start)} to ${formatDateTimeLocal(end)} (IST)`,
          );
        } catch (error) {
          logger.error(
            `❌ Error parsing dates: startDate=${startDate}, endDate=${endDate}`,
            error,
          );
          throw new Error(
            `Invalid date format: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      } else if (startDate) {
        try {
          const start = startOfDay(parseDateLocal(startDate));
          calendarWhere.date = { gte: start };
          console.log(`📅 Start date: ${formatDateTimeLocal(start)} (IST)`);
        } catch (error) {
          logger.error(`❌ Error parsing startDate: ${startDate}`, error);
          throw new Error(
            `Invalid startDate format: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      } else if (endDate) {
        try {
          const end = endOfDay(parseDateLocal(endDate));
          calendarWhere.date = { lte: end };
          console.log(`📅 End date: ${formatDateTimeLocal(end)} (IST)`);
        } catch (error) {
          logger.error(`❌ Error parsing endDate: ${endDate}`, error);
          throw new Error(
            `Invalid endDate format: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }

      console.log(
        `🔍 Calendar Query Where Clause:`,
        JSON.stringify(calendarWhere, null, 2),
      );

      // Minimal select - only essential fields for calendar coloring
      // Removed: checkInTime, checkOutTime, userId (we already know it)
      // Only fetch: date, status, notes, and leaveRequest.leaveType (for LOSS_OF_PAY detection)
      const totalStartTime = Date.now();
      const queryStartTime = Date.now();

      console.log(`🔍 Executing Prisma query with where:`, calendarWhere);

      let attendances;
      try {
        attendances = await prisma.attendance.findMany({
          where: calendarWhere,
          select: {
            id: true,
            date: true,
            status: true,
            notes: true,
            leaveRequestId: true,
            leaveRequest: {
              select: {
                leaveType: true, // Only needed to detect LOSS_OF_PAY
              },
            },
          },
          orderBy: {
            date: "asc",
          },
          take: 1000, // Safety limit - prevent huge queries
        });
      } catch (dbError) {
        logger.error(`❌ Database error in attendance query:`, dbError);
        throw new Error(
          `Database query failed: ${dbError instanceof Error ? dbError.message : String(dbError)}`,
        );
      }
      const queryTime = Date.now() - queryStartTime;

      console.log(`📊 Query Result: ${attendances.length} records found`);
      if (attendances.length === 0) {
        console.warn(
          `⚠️ No attendance records found for user ${fetchUserId} in date range`,
        );
        // Let's also check if there are ANY records for this user
        const anyRecords = await prisma.attendance.findFirst({
          where: { userId: fetchUserId },
          select: { id: true, date: true, status: true },
        });
        if (anyRecords) {
          console.log(
            `ℹ️ User has attendance records, but none in the requested date range. Sample record:`,
            anyRecords,
          );
        } else {
          console.log(
            `ℹ️ User has no attendance records at all in the database`,
          );
        }
      }

      const transformStartTime = Date.now();

      // Minimal transformation
      const formattedAttendances = attendances.map((a) => ({
        id: a.id,
        userId: fetchUserId,
        date: a.date,
        status: a.status,
        notes: a.notes || null,
        checkInTime: null,
        checkOutTime: null,
        leaveRequest: a.leaveRequest
          ? {
              id: a.leaveRequestId || "",
              leaveType: a.leaveRequest.leaveType,
            }
          : null,
      }));
      const transformTime = Date.now() - transformStartTime;
      const totalTime = Date.now() - totalStartTime;

      console.log(
        `📤 Formatted ${formattedAttendances.length} records:`,
        formattedAttendances.slice(0, 2).map((a) => ({
          id: a.id,
          date: a.date instanceof Date ? formatDateTimeLocal(a.date) : a.date,
          status: a.status,
          leaveRequest: a.leaveRequest,
        })),
      );

      // Performance logging
      console.log(`⏱️  Attendance Query Performance:`, {
        userId: fetchUserId,
        recordCount: attendances.length,
        queryTime: `${queryTime}ms`,
        transformTime: `${transformTime}ms`,
        totalTime: `${totalTime}ms`,
        dateRange: startDate && endDate ? `${startDate} to ${endDate}` : "all",
        performance:
          totalTime < 100
            ? "⚡ Excellent"
            : totalTime < 300
              ? "✅ Good"
              : totalTime < 1000
                ? "⚠️ Slow"
                : "❌ Very Slow",
      });

      if (queryTime > 1000) {
        console.warn(
          `⚠️ Slow database query: ${queryTime}ms for user ${fetchUserId}`,
        );
      }

      if (startDate && endDate) {
        await cacheAttendanceList(
          formattedAttendances,
          cacheUserId,
          startDate,
          endDate,
          fetchAllUsers,
          true,
        );
      }
      return NextResponse.json({
        success: true,
        data: formattedAttendances,
      });
    }

    // Regular query with full includes
    const attendances = await prisma.attendance.findMany({
      where: {
        ...where,
        // Filter out attendance records for deactivated users
        user: {
          isActive: true,
        },
      },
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
          },
        },
      },
      orderBy: {
        date: "desc",
      },
    });

    if (startDate && endDate) {
      await cacheAttendanceList(
        attendances,
        cacheUserId,
        startDate,
        endDate,
        fetchAllUsers,
        false,
      );
    }
    return NextResponse.json({
      success: true,
      data: attendances,
    });
  } catch (error) {
    logger.error("Attendance fetch error:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Error details:", { message: errorMessage, error });
    return apiError(500, "Internal server error", {
      details:
        process.env.NODE_ENV === "development" ? errorMessage : undefined,
    });
  }
}

// POST /api/attendance - Create or update today's attendance
export async function POST(request: NextRequest) {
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

    const body = await request.json();
    const {
      date,
      status,
      checkInTime,
      checkOutTime,
      notes,
      leaveRequestId,
      targetUserId, // For admins to mark attendance for other users
    } = body;

    if (!date || !status) {
      return NextResponse.json(
        { success: false, error: "Date and status are required" },
        { status: 400 },
      );
    }

    // Validate status
    if (!Object.values(AttendanceStatus).includes(status)) {
      return NextResponse.json(
        { success: false, error: "Invalid attendance status" },
        { status: 400 },
      );
    }

    // Validate check-in/check-out times
    if (checkInTime && checkOutTime) {
      const checkIn = new Date(checkInTime);
      const checkOut = new Date(checkOutTime);
      if (checkOut <= checkIn) {
        return NextResponse.json(
          {
            success: false,
            error: "Check-out time must be after check-in time",
          },
          { status: 400 },
        );
      }
    }

    // Parse the date and normalize to start of day in local timezone (IST)
    // Use parseDateTimeLocal to handle both date-only and datetime strings
    const attendanceDate = startOfDay(parseDateTimeLocal(date));

    // Determine which user's attendance to create/update
    let targetUserIdForAttendance = userId;
    if (targetUserId && hasPermission(userRole, "MANAGE_ATTENDANCE")) {
      // Admins can mark attendance for other users
      targetUserIdForAttendance = targetUserId;
    } else if (targetUserId && targetUserId !== userId) {
      // Non-admins cannot mark attendance for others
      return NextResponse.json(
        { success: false, error: "You can only mark your own attendance" },
        { status: 403 },
      );
    }

    // If leave request is provided, verify it exists and belongs to user
    if (leaveRequestId) {
      const leaveRequest = await prisma.leaveRequest.findFirst({
        where: {
          id: leaveRequestId,
          userId: targetUserIdForAttendance,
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

    // Use upsert to handle race conditions atomically
    const attendance = await prisma.attendance.upsert({
      where: {
        userId_date: {
          userId: targetUserIdForAttendance,
          date: attendanceDate,
        },
      },
      update: {
        status,
        checkInTime: checkInTime ? new Date(checkInTime) : null,
        checkOutTime: checkOutTime ? new Date(checkOutTime) : null,
        notes: notes || null,
        leaveRequestId: leaveRequestId || null,
      },
      create: {
        userId: targetUserIdForAttendance,
        date: attendanceDate,
        status,
        checkInTime: checkInTime ? new Date(checkInTime) : null,
        checkOutTime: checkOutTime ? new Date(checkOutTime) : null,
        notes: notes || null,
        leaveRequestId: leaveRequestId || null,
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

    try {
      const monthKey = format(attendanceDate, "yyyy-MM");
      const dateStr = format(attendanceDate, "yyyy-MM-dd");
      await publish(`attendance:${monthKey}`, {
        attendance,
        userId: attendance.userId,
      });
      await publish(`attendance:user:${attendance.userId}`, {
        attendance,
        userId: attendance.userId,
      });
      await publish(`attendance:date:${dateStr}`, {
        attendance,
        userId: attendance.userId,
      });
      await publish("attendance:all", {
        attendance,
        userId: attendance.userId,
      });
    } catch (error) {
      logger.error("Failed to publish attendance event:", error);
    }

    const dateStr = format(attendanceDate, "yyyy-MM-dd");
    await invalidateAttendanceCache(attendance.userId, dateStr, dateStr);

    return NextResponse.json({
      success: true,
      data: attendance,
    });
  } catch (error: any) {
    logger.error("Attendance create/update error:", error);

    if (error.code === "P2002") {
      return apiError(400, "Attendance record already exists for this date");
    }

    return apiError(500, "Internal server error");
  }
}

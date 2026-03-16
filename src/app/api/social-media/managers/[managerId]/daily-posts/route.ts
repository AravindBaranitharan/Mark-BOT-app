import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { parse, format, startOfDay, endOfDay } from "date-fns";

type RouteContext = {
  params: Promise<{
    managerId: string;
  }>;
};

// GET: Get all posts scheduled for a specific date for a manager
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { managerId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get("date"); // Format: YYYY-MM-DD

    if (!dateParam) {
      return NextResponse.json(
        { success: false, error: "Date parameter is required" },
        { status: 400 }
      );
    }

    const selectedDate = parse(dateParam, "yyyy-MM-dd", new Date());
    const dayStart = startOfDay(selectedDate);
    const dayEnd = endOfDay(selectedDate);

    const userRole = session.user.role;

    // For Directors and Project Managers, get all actively managed clients
    // For other users, get only clients assigned to the specified manager
    const isDirectorOrPM = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole);

    let assignments;
    if (isDirectorOrPM) {
      // Get all assignments for all managers
      assignments = await prisma.socialMediaManagerAssignment.findMany({
        select: {
          clientId: true,
        },
      });
    } else {
      // Get assignments for the specific manager
      assignments = await prisma.socialMediaManagerAssignment.findMany({
        where: { managerId },
        select: {
          clientId: true,
        },
      });
    }

    const clientIds = assignments.map((a) => a.clientId);

    if (clientIds.length === 0) {
      return NextResponse.json({
        success: true,
        data: [],
      });
    }

    // Get posting records for this date
    // Show records where:
    // 1. scheduledDate matches (and status is NOT "planned" OR it's "missed" with plannedDate)
    // 2. scheduledDate matches AND status is "planned" AND scheduledDate is the selected date
    // 3. status is "planned" AND plannedDate matches (new planned records)
    const records = await prisma.clientPostingRecord.findMany({
      where: {
        clientId: { in: clientIds },
        OR: [
          {
            // Records scheduled for this date that are not planned (pending, posted, missed)
            scheduledDate: {
              gte: dayStart,
              lte: dayEnd,
            },
            status: {
              not: "planned",
            },
          },
          {
            // Records planned for this date (created when planning a missed post)
            scheduledDate: {
              gte: dayStart,
              lte: dayEnd,
            },
            status: "planned",
            plannedDate: {
              gte: dayStart,
              lte: dayEnd,
            },
          },
        ],
      },
      include: {
        client: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        schedule: {
          select: {
            postingTime: true,
          },
        },
      },
      orderBy: [
        {
          schedule: {
            postingTime: "asc",
          },
        },
      ],
    });

    // Also check for clients with schedules that should have posts on this date
    // but don't have records yet (for newly added schedules)
    const schedules = await prisma.clientPostingSchedule.findMany({
      where: {
        clientId: { in: clientIds },
      },
      include: {
        client: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    // Calculate which schedules should have posts on this date
    const recordsWithIds = records.map((r) => r.clientId);
    const missingRecords = [];

    for (const schedule of schedules) {
      if (!recordsWithIds.includes(schedule.clientId)) {
        // Check if this date should have a post based on initial date and frequency
        const initialDate = new Date(schedule.initialPostingDate);
        initialDate.setHours(0, 0, 0, 0);
        const checkDate = new Date(selectedDate);
        checkDate.setHours(0, 0, 0, 0);

        let shouldHavePost = false;

        if (checkDate >= initialDate) {
          if (schedule.frequency === "daily") {
            shouldHavePost = true;
          } else if (schedule.frequency === "alternate_days") {
            const daysDiff = Math.floor(
              (checkDate.getTime() - initialDate.getTime()) / (1000 * 60 * 60 * 24)
            );
            shouldHavePost = daysDiff % 2 === 0;
          }
        }

        if (shouldHavePost) {
          missingRecords.push({
            id: null,
            clientId: schedule.clientId,
            client: schedule.client,
            scheduledDate: selectedDate,
            postingTime: schedule.postingTime,
            status: "pending",
            isBacklog: false,
            schedule: {
              postingTime: schedule.postingTime,
            },
          });
        }
      }
    }

    // Combine existing records with missing ones
    // Note: Planned posts are now separate records, so use scheduledDate directly
    const allRecords = [
      ...records.map((r) => ({
        id: r.id,
        clientId: r.clientId,
        client: r.client,
        scheduledDate: r.scheduledDate,
        postingTime: r.schedule?.postingTime || "",
        status: r.status,
        isBacklog: r.isBacklog,
        postedDate: r.postedDate,
        plannedDate: r.plannedDate,
        videoMonth: r.videoMonth,
        reelSequenceNumber: r.reelSequenceNumber,
        schedule: r.schedule,
      })),
      ...missingRecords.map((r) => ({
        ...r,
        videoMonth: null,
        reelSequenceNumber: null,
      })),
    ];

    // Sort by posting time
    allRecords.sort((a, b) => {
      const timeA = a.postingTime || "";
      const timeB = b.postingTime || "";
      return timeA.localeCompare(timeB);
    });

    return NextResponse.json({
      success: true,
      data: allRecords,
    });
  } catch (error) {
    logger.error("Get daily posts error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}


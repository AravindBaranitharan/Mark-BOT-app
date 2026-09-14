import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { publish } from "@/lib/pubsub";
import { addDays, startOfMonth, endOfMonth, parse, format } from "date-fns";
import { invalidatePostingCounterCache } from "@/lib/cache/posting";
import { invalidatePostingRecordsListCache } from "@/lib/cache/posting-records-list";
import { requirePermission } from "@/lib/rbac/guard";

// Helper function to calculate posting dates for a month
function calculatePostingDates(
  initialDate: Date,
  frequency: "daily" | "alternate_days",
  month: Date, // First day of the month
): Date[] {
  const dates: Date[] = [];
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  let currentDate = new Date(initialDate);

  // If initial date is before month, find first occurrence in month
  if (currentDate < month) {
    if (frequency === "daily") {
      currentDate = new Date(year, monthIndex, 1);
    } else {
      // For alternate days, find next occurrence
      while (currentDate < month) {
        currentDate = addDays(currentDate, 2);
      }
    }
  }

  while (
    currentDate.getMonth() === monthIndex &&
    currentDate <= new Date(year, monthIndex, daysInMonth)
  ) {
    dates.push(new Date(currentDate));

    if (frequency === "daily") {
      currentDate = addDays(currentDate, 1);
    } else {
      currentDate = addDays(currentDate, 2);
    }
  }

  return dates;
}

// POST: Generate posting records for a specific month
export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const permError = requirePermission(session.user.role, "GENERATE_POSTING_RECORDS");
    if (permError) return permError;

    const body = await request.json();
    const { clientId, month } = body; // month format: YYYY-MM

    if (!clientId || !month) {
      return NextResponse.json(
        { success: false, error: "Client ID and month are required" },
        { status: 400 },
      );
    }

    const schedule = await prisma.clientPostingSchedule.findUnique({
      where: { clientId },
      include: {
        client: true,
      },
    });

    if (!schedule) {
      return NextResponse.json(
        { success: false, error: "Posting schedule not found for this client" },
        { status: 404 },
      );
    }

    const parsedMonth = parse(month, "yyyy-MM", new Date());
    const monthStart = startOfMonth(parsedMonth);
    const dates = calculatePostingDates(
      schedule.initialPostingDate,
      schedule.frequency as "daily" | "alternate_days",
      monthStart,
    );

    const records = [];
    for (const date of dates) {
      const record = await prisma.clientPostingRecord.upsert({
        where: {
          clientId_scheduledDate: {
            clientId,
            scheduledDate: date,
          },
        },
        update: {},
        create: {
          clientId,
          scheduleId: schedule.id,
          scheduledDate: date,
          status: "pending",
          isBacklog: false,
        },
      });
      records.push(record);
    }

    await invalidatePostingRecordsListCache(clientId);
    await invalidatePostingCounterCache(clientId, month);

    // Publish to Redis for SSE (publish all created records)
    try {
      for (const record of records) {
        await publish("posting-records:created", {
          record,
          userId: session.user.id,
        });
        await publish(`posting-records:client:${clientId}`, {
          record,
          action: "created",
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish posting record events:", error);
    }

    return NextResponse.json({
      success: true,
      data: {
        records,
        count: records.length,
        month: format(monthStart, "yyyy-MM"),
      },
    });
  } catch (error: any) {
    logger.error("Generate month posting records error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Internal server error" },
      { status: 500 },
    );
  }
}

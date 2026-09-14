import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { addDays, startOfMonth, endOfMonth, format } from "date-fns";
import { requirePermission } from "@/lib/rbac/guard";
import { invalidatePostingCounterCache } from "@/lib/cache/posting";
import { invalidatePostingRecordsListCache } from "@/lib/cache/posting-records-list";
import { parseDateLocal, startOfDayLocal } from "@/lib/utils";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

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

// POST: Create or update posting schedule
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;
    const permError = requirePermission(userRole, "UPDATE_CLIENT");
    if (permError) return permError;

    const body = await request.json();
    const { initialPostingDate, frequency, postingTime, billingDate } = body;

    if (!initialPostingDate || !frequency || !postingTime) {
      return NextResponse.json(
        { success: false, error: "All fields are required" },
        { status: 400 },
      );
    }

    if (!["daily", "alternate_days"].includes(frequency)) {
      return NextResponse.json(
        {
          success: false,
          error: "Frequency must be 'daily' or 'alternate_days'",
        },
        { status: 400 },
      );
    }

    if (billingDate && (billingDate < 1 || billingDate > 31)) {
      return NextResponse.json(
        { success: false, error: "Billing date must be between 1 and 31" },
        { status: 400 },
      );
    }

    // Check if client exists
    const client = await prisma.client.findUnique({
      where: { id: clientId },
    });

    if (!client) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 },
      );
    }

    // Parse initial posting date in local timezone (IST) and set to start of day
    const initialDate = startOfDayLocal(parseDateLocal(initialPostingDate));

    // Upsert posting schedule
    const schedule = await prisma.clientPostingSchedule.upsert({
      where: { clientId },
      update: {
        initialPostingDate: initialDate,
        frequency,
        postingTime,
        billingDate: billingDate || null,
      },
      create: {
        clientId,
        initialPostingDate: initialDate,
        frequency,
        postingTime,
        billingDate: billingDate || null,
      },
      include: {
        client: true,
      },
    });

    // Generate posting records for current month
    const currentMonth = startOfMonth(new Date());
    const dates = calculatePostingDates(initialDate, frequency, currentMonth);

    // Create records for each date
    const createdRecords = [];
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
        include: {
          client: true,
          schedule: true,
        },
      });
      // Only add if it was created (not updated)
      if (
        !record.updatedAt ||
        new Date(record.updatedAt).getTime() ===
          new Date(record.createdAt).getTime()
      ) {
        createdRecords.push(record);
      }
    }

    await invalidatePostingRecordsListCache(clientId);
    await invalidatePostingCounterCache(
      clientId,
      format(currentMonth, "yyyy-MM"),
    );

    await createActivityLog({
      userId: session.user.id,
      action: "posting_schedule_created",
      entityType: "client_posting_schedule",
      entityId: schedule.id,
      description: `Created posting schedule for client "${client.name}"`,
      metadata: {
        scheduleId: schedule.id,
        clientId,
        frequency,
        postingTime,
        billingDate,
      },
    });

    // Publish to Redis for SSE (only for newly created records)
    try {
      for (const record of createdRecords) {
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
      data: schedule,
    });
  } catch (error: any) {
    logger.error("Create posting schedule error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Internal server error" },
      { status: 500 },
    );
  }
}

// GET: Get posting schedule for a client
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const schedule = await prisma.clientPostingSchedule.findUnique({
      where: { clientId },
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

    if (!schedule) {
      return NextResponse.json({
        success: true,
        data: null,
      });
    }

    return NextResponse.json({
      success: true,
      data: schedule,
    });
  } catch (error) {
    logger.error("Get posting schedule error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { startOfMonth, endOfMonth, parse, format } from "date-fns";

type RouteContext = {
  params: Promise<{
    managerId: string;
  }>;
};

// GET: Get calendar data for a manager (all their clients' posts in a month)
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
    const monthParam = searchParams.get("month"); // Format: YYYY-MM

    let monthStart: Date;
    let monthEnd: Date;

    if (monthParam) {
      const parsed = parse(monthParam, "yyyy-MM", new Date());
      monthStart = startOfMonth(parsed);
      monthEnd = endOfMonth(parsed);
    } else {
      // Default to current month
      const now = new Date();
      monthStart = startOfMonth(now);
      monthEnd = endOfMonth(now);
    }

    // Get all clients assigned to this manager
    const assignments = await prisma.socialMediaManagerAssignment.findMany({
      where: { managerId },
      select: {
        clientId: true,
      },
    });

    const clientIds = assignments.map((a) => a.clientId);

    if (clientIds.length === 0) {
      return NextResponse.json({
        success: true,
        data: {
          posted: [],
          plannedPosted: [],
          missed: [],
          planned: [],
          backlog: [],
          backlogCount: 0,
        },
      });
    }

    // Get all posting records for these clients in the month
    const records = await prisma.clientPostingRecord.findMany({
      where: {
        clientId: { in: clientIds },
        scheduledDate: {
          gte: monthStart,
          lte: monthEnd,
        },
      },
      select: {
        scheduledDate: true,
        status: true,
        isBacklog: true,
        postedDate: true,
        plannedDate: true,
      },
    });

    const posted: string[] = [];
    const plannedPosted: string[] = [];
    const missed: string[] = [];
    const planned: string[] = [];
    const backlog: string[] = [];

    records.forEach((record) => {
      const dateStr = format(new Date(record.scheduledDate), "yyyy-MM-dd");

      if (record.status === "posted") {
        posted.push(dateStr);
      } else if (record.status === "planned_posted") {
        plannedPosted.push(dateStr);
      } else if (record.status === "missed") {
        missed.push(dateStr);
        if (record.isBacklog && !record.postedDate && !record.plannedDate) {
          backlog.push(dateStr);
        }
      } else if (record.status === "planned") {
        planned.push(dateStr);
      }
    });

    // Remove duplicates
    const uniquePosted = Array.from(new Set(posted));
    const uniquePlannedPosted = Array.from(new Set(plannedPosted));
    const uniqueMissed = Array.from(new Set(missed));
    const uniquePlanned = Array.from(new Set(planned));
    const uniqueBacklog = Array.from(new Set(backlog));

    return NextResponse.json({
      success: true,
      data: {
        posted: uniquePosted,
        plannedPosted: uniquePlannedPosted,
        missed: uniqueMissed,
        planned: uniquePlanned,
        backlog: uniqueBacklog,
        backlogCount: uniqueBacklog.length,
      },
    });
  } catch (error) {
    logger.error("Get posting calendar error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}


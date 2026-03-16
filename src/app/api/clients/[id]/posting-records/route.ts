import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { startOfMonth, endOfMonth, parse, format } from "date-fns";
import {
  getCachedPostingRecordsList,
  setCachedPostingRecordsList,
} from "@/lib/cache/posting-records-list";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// GET: Get posting records for a client in a specific month
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const monthParam = searchParams.get("month"); // Format: YYYY-MM
    const allParam = searchParams.get("all"); // If "true", return all records (for count calculation)

    const scope = allParam === "true" ? "all" : (monthParam || format(new Date(), "yyyy-MM"));
    const cached = await getCachedPostingRecordsList(clientId, scope);
    if (cached != null) {
      return NextResponse.json({ success: true, data: cached });
    }

    let records: any[];

    if (allParam === "true") {
      records = await prisma.clientPostingRecord.findMany({
        where: { clientId },
        orderBy: { scheduledDate: "asc" },
      });
    } else {
      let monthStart: Date;
      let monthEnd: Date;
      if (monthParam) {
        const parsed = parse(monthParam, "yyyy-MM", new Date());
        monthStart = startOfMonth(parsed);
        monthEnd = endOfMonth(parsed);
      } else {
        const now = new Date();
        monthStart = startOfMonth(now);
        monthEnd = endOfMonth(now);
      }
      records = await prisma.clientPostingRecord.findMany({
        where: {
          clientId,
          scheduledDate: { gte: monthStart, lte: monthEnd },
        },
        orderBy: { scheduledDate: "asc" },
      });
    }

    await setCachedPostingRecordsList(clientId, scope, records);

    return NextResponse.json({
      success: true,
      data: records,
    });
  } catch (error) {
    logger.error("Get posting records error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}


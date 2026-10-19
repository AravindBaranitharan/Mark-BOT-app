import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import {
  getCachedPostingCounter,
  cachePostingCounter,
} from "@/lib/cache/posting";
import {
  nextFreeSequenceNumber,
  resolveMonthlyVideoTarget,
} from "@/lib/clients/monthly-target";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// GET: Get counter for a specific videoMonth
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

    const { searchParams } = new URL(request.url);
    const videoMonth = searchParams.get("videoMonth"); // Format: YYYY-MM

    if (!videoMonth) {
      return NextResponse.json(
        { success: false, error: "Video month parameter is required" },
        { status: 400 },
      );
    }

    const cached = await getCachedPostingCounter(clientId, videoMonth);
    if (cached) {
      return NextResponse.json({
        success: true,
        data: cached,
        cached: true,
      });
    }

    // Monthly cap comes from the client's own target (defaults to 15)
    const clientRow = await prisma.client.findUnique({
      where: { id: clientId },
      select: { monthlyVideoTarget: true },
    });
    const capacity = resolveMonthlyVideoTarget(clientRow?.monthlyVideoTarget);

    // Get or create counter
    const counter = await prisma.clientPostingMonthCounter.upsert({
      where: {
        clientId_videoMonth: {
          clientId,
          videoMonth,
        },
      },
      update: {},
      create: {
        clientId,
        videoMonth,
        activeCount: 0,
        lastSequenceNumber: 0,
      },
    });

    // Also get actual count from records to ensure accuracy (sync check)
    // IMPORTANT: \"active\" here means any record that has this videoMonth
    // assigned, regardless of status (posting_date, posted, planned_posted, missed, etc.).
    const actualCount = await prisma.clientPostingRecord.count({
      where: {
        clientId,
        videoMonth,
      },
    });

    // Get all used sequence numbers across all statuses for this month
    // (once a number is assigned, we don't want to reuse it)
    const records = await prisma.clientPostingRecord.findMany({
      where: {
        clientId,
        videoMonth,
        reelSequenceNumber: { not: null },
      },
      select: {
        reelSequenceNumber: true,
      },
    });

    const usedNumbers = records
      .map((r) => r.reelSequenceNumber)
      .filter((num): num is number => num !== null)
      .sort((a, b) => a - b);

    // Calculate next available sequence number
    const nextSequenceNumber = nextFreeSequenceNumber(usedNumbers, capacity);

    // Sync counter if there's a discrepancy (shouldn't happen, but safety check)
    if (counter.activeCount !== actualCount) {
      await prisma.clientPostingMonthCounter.update({
        where: {
          clientId_videoMonth: {
            clientId,
            videoMonth,
          },
        },
        data: {
          activeCount: actualCount,
          lastSequenceNumber:
            usedNumbers.length > 0 ? Math.max(...usedNumbers) : 0,
        },
      });
    }

    const responseData = {
      activeCount: actualCount,
      nextSequenceNumber,
      usedNumbers,
      totalCapacity: capacity,
    };
    await cachePostingCounter(clientId, videoMonth, responseData);

    return NextResponse.json({
      success: true,
      data: responseData,
    });
  } catch (error: any) {
    logger.error("Get counter error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Internal server error" },
      { status: 500 },
    );
  }
}

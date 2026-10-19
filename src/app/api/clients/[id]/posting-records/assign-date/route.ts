import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { UserRole } from "@prisma/client";
import { invalidatePostingCounterCache } from "@/lib/cache/posting";
import { invalidatePostingRecordsListCache } from "@/lib/cache/posting-records-list";
import { parseDateLocal, startOfDayLocal } from "@/lib/utils";
import {
  nextFreeSequenceNumber,
  resolveMonthlyVideoTarget,
} from "@/lib/clients/monthly-target";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// POST: Assign a posting date manually (only for social media managers)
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

    // Check if user is assigned as manager for this client
    const assignment = await prisma.socialMediaManagerAssignment.findUnique({
      where: { clientId },
    });

    if (!assignment || assignment.managerId !== session.user.id) {
      return NextResponse.json(
        {
          success: false,
          error: "Only assigned social media managers can assign posting dates",
        },
        { status: 403 },
      );
    }

    // Verify user is a social media manager (member of social-media-marketing team)
    const currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      include: {
        teamMemberships: {
          include: {
            team: true,
          },
        },
      },
    });

    const isSocialMediaManager = currentUser?.teamMemberships.some(
      (membership) => {
        const typeMatch = membership.team.description?.match(/\[TYPE:(.+?)\]/);
        const teamTypeId = typeMatch ? typeMatch[1] : null;
        return teamTypeId === "social-media-marketing";
      },
    );

    if (!isSocialMediaManager) {
      return NextResponse.json(
        {
          success: false,
          error: "Only social media managers can assign posting dates",
        },
        { status: 403 },
      );
    }

    const body = await request.json();
    const { scheduledDate, videoMonth } = body;

    if (!scheduledDate) {
      return NextResponse.json(
        { success: false, error: "Scheduled date is required" },
        { status: 400 },
      );
    }

    if (!videoMonth) {
      return NextResponse.json(
        { success: false, error: "Video month is required" },
        { status: 400 },
      );
    }

    // Validate videoMonth format (YYYY-MM)
    if (!/^\d{4}-\d{2}$/.test(videoMonth)) {
      return NextResponse.json(
        { success: false, error: "Video month must be in YYYY-MM format" },
        { status: 400 },
      );
    }

    // Check if client exists
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      include: {
        postingSchedule: true,
      },
    });

    if (!client) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 },
      );
    }

    if (!client.postingSchedule) {
      return NextResponse.json(
        { success: false, error: "Posting schedule not found for this client" },
        { status: 404 },
      );
    }

    // Monthly cap comes from the client's own target (defaults to 15)
    const capacity = resolveMonthlyVideoTarget(client.monthlyVideoTarget);

    // Parse date in local timezone (IST) and set to start of day
    const scheduledDateObj = startOfDayLocal(parseDateLocal(scheduledDate));

    // Use transaction for atomic operations
    const result = await prisma.$transaction(async (tx) => {
      // Get or create counter for this client+videoMonth
      const counter = await tx.clientPostingMonthCounter.upsert({
        where: {
          clientId_videoMonth: {
            clientId,
            videoMonth,
          },
        },
        update: {}, // Don't update on upsert, we'll update after checking
        create: {
          clientId,
          videoMonth,
          activeCount: 0,
          lastSequenceNumber: 0,
        },
      });

      // Check if we've reached the limit
      if (counter.activeCount >= capacity) {
        throw new Error(
          `Maximum ${capacity} reels allowed per month. This month already has ${capacity} reels assigned for posting.`,
        );
      }

      // Calculate next sequence number (increment from lastSequenceNumber, but find first available gap)
      // First, get all used sequence numbers for this videoMonth
      const existingRecords = await tx.clientPostingRecord.findMany({
        where: {
          clientId,
          videoMonth,
          status: "posting_date",
          reelSequenceNumber: { not: null },
        },
        select: {
          reelSequenceNumber: true,
        },
      });

      const usedNumbers = existingRecords
        .map((r) => r.reelSequenceNumber)
        .filter((num): num is number => num !== null)
        .sort((a, b) => a - b);

      // Find next available number (prefer gaps, then increment)
      const nextSequenceNumber = nextFreeSequenceNumber(usedNumbers, capacity);

      // Check if record already exists for this date
      const existingRecord = await tx.clientPostingRecord.findUnique({
        where: {
          clientId_scheduledDate: {
            clientId,
            scheduledDate: scheduledDateObj,
          },
        },
      });

      // Determine if this is an update (record exists)
      const wasUpdate = !!existingRecord;

      let oldVideoMonth: string | null = null;
      let oldSequenceNumber: number | null = null;

      // If record exists and has a different videoMonth, decrement old counter
      if (
        existingRecord &&
        existingRecord.videoMonth &&
        existingRecord.videoMonth !== videoMonth &&
        existingRecord.reelSequenceNumber
      ) {
        oldVideoMonth = existingRecord.videoMonth;
        oldSequenceNumber = existingRecord.reelSequenceNumber;

        // Decrement old counter
        await tx.clientPostingMonthCounter.updateMany({
          where: {
            clientId,
            videoMonth: existingRecord.videoMonth,
            activeCount: { gt: 0 },
          },
          data: {
            activeCount: { decrement: 1 },
          },
        });
      }

      // Check if another record (not the one we're updating) already has this videoMonth + reelSequenceNumber combination
      // This can happen if a missed record has these values and we're trying to assign them to a new date
      const conflictingRecord = await tx.clientPostingRecord.findFirst({
        where: {
          clientId,
          videoMonth,
          reelSequenceNumber: nextSequenceNumber,
          // Exclude the record we're about to update (if it exists)
          ...(existingRecord ? { id: { not: existingRecord.id } } : {}),
        },
      });

      // If there's a conflict, clear the values from the conflicting record
      // This allows the values to "follow through" from missed -> planned -> posted
      if (conflictingRecord) {
        await tx.clientPostingRecord.update({
          where: { id: conflictingRecord.id },
          data: {
            videoMonth: null,
            reelSequenceNumber: null,
          },
        });
      }

      // Create or update posting record
      const record = await tx.clientPostingRecord.upsert({
        where: {
          clientId_scheduledDate: {
            clientId,
            scheduledDate: scheduledDateObj,
          },
        },
        update: {
          status: "posting_date",
          videoMonth,
          reelSequenceNumber: nextSequenceNumber,
          isBacklog: false,
        },
        create: {
          clientId,
          scheduleId: client.postingSchedule.id,
          scheduledDate: scheduledDateObj,
          status: "posting_date",
          videoMonth,
          reelSequenceNumber: nextSequenceNumber,
          isBacklog: false,
        },
        include: {
          client: true,
          schedule: true,
        },
      });

      // Update counter atomically
      if (wasUpdate) {
        // If updating, we're replacing one record with another, so activeCount stays the same
        // But we need to update lastSequenceNumber
        await tx.clientPostingMonthCounter.update({
          where: {
            clientId_videoMonth: {
              clientId,
              videoMonth,
            },
          },
          data: {
            lastSequenceNumber: Math.max(
              counter.lastSequenceNumber,
              nextSequenceNumber,
            ),
          },
        });
      } else {
        // New record - increment activeCount and update lastSequenceNumber
        await tx.clientPostingMonthCounter.update({
          where: {
            clientId_videoMonth: {
              clientId,
              videoMonth,
            },
          },
          data: {
            activeCount: { increment: 1 },
            lastSequenceNumber: Math.max(
              counter.lastSequenceNumber,
              nextSequenceNumber,
            ),
          },
        });
      }

      return { record, nextSequenceNumber, wasUpdate };
    });

    const { record, nextSequenceNumber, wasUpdate } = result;

    await createActivityLog({
      userId: session.user.id,
      action: "posting_date_assigned",
      entityType: "client_posting_record",
      entityId: record.id,
      description: `Assigned posting date ${scheduledDateObj.toLocaleDateString()} for client "${client.name}" (${videoMonth} videos, count: ${nextSequenceNumber})`,
      metadata: {
        recordId: record.id,
        clientId,
        scheduledDate: scheduledDateObj.toISOString(),
        videoMonth,
        reelSequenceNumber: nextSequenceNumber,
      },
    });

    await invalidatePostingRecordsListCache(clientId);
    await invalidatePostingCounterCache(clientId, videoMonth);

    // Publish to Redis for SSE
    try {
      await publish("posting-records:created", {
        record,
        userId: session.user.id,
      });
      await publish(`posting-records:client:${clientId}`, {
        record,
        action: wasUpdate ? "updated" : "created",
        userId: session.user.id,
      });
      await publish(`posting-records:manager:${session.user.id}`, {
        record,
        action: wasUpdate ? "updated" : "created",
        userId: session.user.id,
      });
    } catch (error) {
      logger.error("Failed to publish posting record event:", error);
    }

    return NextResponse.json({
      success: true,
      data: record,
    });
  } catch (error: any) {
    logger.error("Assign posting date error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Internal server error" },
      { status: 500 },
    );
  }
}

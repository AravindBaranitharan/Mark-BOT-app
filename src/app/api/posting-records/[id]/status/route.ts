import { NextRequest, NextResponse } from "next/server";
import { notifyShootAvailabilityIfDue } from "@/lib/notifications/live-video-milestone";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma, prismaUnscoped } from "@/lib/db";
import { syncTopicStatuses } from "@/lib/client-topics/status-sync-server";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { format } from "date-fns";
import { invalidatePostingCounterCache } from "@/lib/cache/posting";
import { invalidatePostingRecordsListCache } from "@/lib/cache/posting-records-list";
import { hasPermission } from "@/lib/rbac/guard";
import { QC_GATE_MESSAGE } from "@/lib/qc/gate";
import { loadQcGateBlocks } from "@/lib/qc/server";
import { syncEditTaskFromReelStatus } from "@/lib/board/status-sync-server";
import {
  parseDateLocal,
  parseDateTimeLocal,
  startOfDayLocal,
  getNowLocal,
} from "@/lib/utils";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// POST: Update posting record status
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: recordId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    // Check if user has permission to perform posting actions
    // Only social media managers (members of social-media-marketing team) or Directors/PMs can perform actions
    const userRole = session.user.role;
    const isDirectorOrPM = hasPermission(userRole, "UPDATE_POSTING_RECORD_STATUS");

    if (!isDirectorOrPM) {
      // Check if user is a member of social-media-marketing team
      // Use a more efficient query that only checks team description
      const socialMediaTeamMembership = await prisma.teamMembership.findFirst({
        where: {
          userId: session.user.id,
          team: {
            description: {
              contains: "[TYPE:social-media-marketing]",
            },
          },
        },
        select: {
          id: true,
        },
      });

      if (!socialMediaTeamMembership) {
        return NextResponse.json(
          {
            success: false,
            error: "Only social media managers can perform posting actions",
          },
          { status: 403 },
        );
      }
    }

    const body = await request.json();
    const { status, postedDate, plannedDate, notes, reelId, reelTitle } = body;

    if (!status) {
      return NextResponse.json(
        { success: false, error: "Status is required" },
        { status: 400 },
      );
    }

    if (
      ![
        "posted",
        "missed",
        "planned",
        "planned_posted",
        "pending",
        "posting_date",
      ].includes(status)
    ) {
      return NextResponse.json(
        { success: false, error: "Invalid status" },
        { status: 400 },
      );
    }

    const record = await prisma.clientPostingRecord.findUnique({
      where: { id: recordId },
      include: {
        client: true,
        schedule: true,
      },
    });

    if (!record) {
      return NextResponse.json(
        { success: false, error: "Posting record not found" },
        { status: 404 },
      );
    }

    // Special handling: If current status is "missed" and we're planning,
    // keep the original record as "missed" and create a new record for the planned date
    // This needs to be handled BEFORE the transaction since it returns early
    if (record.status === "missed" && status === "planned") {
      if (!plannedDate) {
        return NextResponse.json(
          {
            success: false,
            error: "Planned date is required for planned status",
          },
          { status: 400 },
        );
      }

      // Parse planned date in local timezone (IST) and set to start of day
      const plannedDateObj = startOfDayLocal(parseDateLocal(plannedDate));

      // IMPORTANT: Clear videoMonth and reelSequenceNumber from the missed record FIRST
      // This prevents unique constraint violations when creating the planned record
      // The values will be copied to the planned record, so we clear them from missed first
      await prisma.clientPostingRecord.update({
        where: { id: recordId },
        data: {
          plannedDate: plannedDateObj,
          isBacklog: false, // No longer backlog since it's been planned
          // Clear videoMonth and reelSequenceNumber from missed record BEFORE creating planned record
          // This ensures the unique constraint is maintained
          videoMonth: null,
          reelSequenceNumber: null,
        },
      });

      // Store the values from the missed record before they were cleared
      const videoMonthToTransfer = record.videoMonth;
      const reelSequenceNumberToTransfer = record.reelSequenceNumber;

      // Check if a record already exists for the planned date
      const existingPlannedRecord = await prisma.clientPostingRecord.findUnique(
        {
          where: {
            clientId_scheduledDate: {
              clientId: record.clientId,
              scheduledDate: plannedDateObj,
            },
          },
        },
      );

      let plannedRecord;

      if (existingPlannedRecord) {
        // Update existing record to planned status
        // Preserve videoMonth and reelSequenceNumber from the missed record
        plannedRecord = await prisma.clientPostingRecord.update({
          where: { id: existingPlannedRecord.id },
          data: {
            status: "planned",
            plannedDate: plannedDateObj,
            isBacklog: false,
            postedDate: null,
            // Copy videoMonth and reelSequenceNumber from the missed record
            videoMonth:
              videoMonthToTransfer || existingPlannedRecord.videoMonth,
            reelSequenceNumber:
              reelSequenceNumberToTransfer ??
              existingPlannedRecord.reelSequenceNumber,
          },
          include: {
            client: true,
            schedule: true,
          },
        });
      } else {
        // Create new record for the planned date
        // Preserve videoMonth and reelSequenceNumber from the missed record
        plannedRecord = await prisma.clientPostingRecord.create({
          data: {
            clientId: record.clientId,
            scheduleId: record.scheduleId,
            scheduledDate: plannedDateObj,
            status: "planned",
            plannedDate: plannedDateObj,
            isBacklog: false,
            postedDate: null,
            // Copy videoMonth and reelSequenceNumber from the missed record
            videoMonth: videoMonthToTransfer,
            reelSequenceNumber: reelSequenceNumberToTransfer,
          },
          include: {
            client: true,
            schedule: true,
          },
        });
      }

      await createActivityLog({
        userId: session.user.id,
        action: "posting_record_planned",
        entityType: "client_posting_record",
        entityId: plannedRecord.id,
        description: `Planned missed post for client "${record.client.name}" from ${format(record.scheduledDate, "PPP")} to ${format(plannedDateObj, "PPP")}`,
        metadata: {
          originalRecordId: recordId,
          plannedRecordId: plannedRecord.id,
          clientId: record.clientId,
          originalDate: record.scheduledDate,
          plannedDate: plannedDateObj,
        },
      });

      // Publish to Redis for SSE
      try {
        await publish("posting-records:created", {
          record: plannedRecord,
          userId: session.user.id,
        });
        await publish(`posting-records:client:${record.clientId}`, {
          record: plannedRecord,
          action: "created",
          userId: session.user.id,
        });
        // Also publish status change for the original record
        await publish("posting-records:updated", {
          recordId,
          record: { ...record, plannedDate: plannedDateObj, isBacklog: false },
          userId: session.user.id,
        });
        await publish(`posting-records:client:${record.clientId}`, {
          recordId,
          record: { ...record, plannedDate: plannedDateObj, isBacklog: false },
          action: "updated",
          userId: session.user.id,
        });
      } catch (error) {
        logger.error("Failed to publish posting record event:", error);
      }

      return NextResponse.json({
        success: true,
        data: plannedRecord,
        message: "Post planned successfully",
      });
    }

    // Special handling: If current status is "planned" and we're marking as "posted",
    // change status to "planned_posted" instead
    // This is a simple update, no counter changes needed
    if (record.status === "planned" && status === "posted") {
      const updateData: any = {
        status: "planned_posted",
        postedDate: postedDate ? parseDateTimeLocal(postedDate) : getNowLocal(),
        isBacklog: false,
        // Keep plannedDate as it was already set
      };

      if (notes !== undefined) {
        updateData.notes = notes;
      }

      const updatedRecord = await prisma.clientPostingRecord.update({
        where: { id: recordId },
        data: updateData,
        include: {
          client: true,
          schedule: true,
        },
      });

      await createActivityLog({
        userId: session.user.id,
        action: "posting_record_updated",
        entityType: "client_posting_record",
        entityId: recordId,
        description: `Marked planned post as posted for client "${record.client.name}"`,
        metadata: {
          recordId,
          clientId: record.clientId,
          status: "planned_posted",
          postedDate: updateData.postedDate,
          plannedDate: record.plannedDate,
        },
      });

      // Publish to Redis for SSE
      try {
        await publish("posting-records:updated", {
          record: updatedRecord,
          userId: session.user.id,
        });
        await publish("posting-records:status-changed", {
          record: updatedRecord,
          oldStatus: "planned",
          newStatus: "planned_posted",
          userId: session.user.id,
        });
        await publish(`posting-records:client:${record.clientId}`, {
          record: updatedRecord,
          action: "updated",
          userId: session.user.id,
        });
      } catch (error) {
        logger.error("Failed to publish posting record event:", error);
      }

      // Enough of this batch is live now? Ask the PM to get the client's shoot availability
      await notifyShootAvailabilityIfDue(record.clientId, updatedRecord.videoMonth);

      return NextResponse.json({
        success: true,
        data: updatedRecord,
        message: "Post marked as planned and posted successfully",
      });
    }

    // Posting a record that carries a reel also marks that reel "posted". A reel made for a
    // monthly client topic may not be finished before both heads passed QC, so the same gate
    // as PUT /api/reels applies; refuse before anything is written.
    if (reelId && (status === "posted" || status === "planned_posted")) {
      const reelToPost = await prisma.reel.findUnique({
        where: { id: reelId },
        select: { clientTopicId: true, videoStatus: true },
      });
      if (reelToPost) {
        const blocked = await loadQcGateBlocks([
          {
            reelId,
            clientTopicId: reelToPost.clientTopicId,
            currentStatus: reelToPost.videoStatus,
            nextStatus: "posted",
          },
        ]);
        if (blocked.length > 0) {
          return NextResponse.json(
            { success: false, error: QC_GATE_MESSAGE, code: "QC_REQUIRED", reelIds: blocked },
            { status: 409 },
          );
        }
      }
    }

    // Normal status update for other cases - use transaction for atomic counter + record update
    const updatedRecord = await prisma.$transaction(async (tx) => {
      // Handle counter updates for status changes (within transaction)
      // If changing from posting_date to missed/planned, decrement counter
      if (
        record.status === "posting_date" &&
        status !== "posted" &&
        status !== "posting_date" &&
        record.videoMonth
      ) {
        await tx.clientPostingMonthCounter.updateMany({
          where: {
            clientId: record.clientId,
            videoMonth: record.videoMonth,
            activeCount: { gt: 0 },
          },
          data: {
            activeCount: { decrement: 1 },
          },
        });
      }

      // If changing to posting_date from something else (not handled by assign-date API), increment counter
      if (
        status === "posting_date" &&
        record.status !== "posting_date" &&
        record.videoMonth
      ) {
        await tx.clientPostingMonthCounter.upsert({
          where: {
            clientId_videoMonth: {
              clientId: record.clientId,
              videoMonth: record.videoMonth,
            },
          },
          update: {
            activeCount: { increment: 1 },
          },
          create: {
            clientId: record.clientId,
            videoMonth: record.videoMonth,
            activeCount: 1,
            lastSequenceNumber: 0,
          },
        });
      }

      const updateData: any = {
        status,
        isBacklog: status === "missed" ? true : false,
      };

      if (status === "posted") {
        updateData.postedDate = postedDate
          ? new Date(postedDate)
          : getNowLocal();
        updateData.plannedDate = null;
        updateData.isBacklog = false;

        // Store reel information if provided
        if (reelId) {
          updateData.reelId = reelId;
        }
        if (reelTitle) {
          updateData.reelTitle = reelTitle;
        }

        // If reelId is provided, update the reel's status to "posted"
        if (reelId) {
          try {
            await tx.reel.update({
              where: { id: reelId },
              data: {
                videoStatus: "posted",
                postedDate: updateData.postedDate,
                postedBy: session.user.name || session.user.email || "Unknown",
              },
            });
          } catch (reelError) {
            logger.error("Failed to update reel status:", reelError);
            // Don't fail the entire operation if reel update fails
          }
        }
        // Preserve videoMonth and reelSequenceNumber when posting (they should follow through)
        // Only clear if explicitly provided as null
        if (body.videoMonth === null) {
          updateData.videoMonth = null;
          updateData.reelSequenceNumber = null;
          // Decrement counter if clearing videoMonth and was posting_date
          if (record.videoMonth && record.status === "posting_date") {
            await tx.clientPostingMonthCounter.updateMany({
              where: {
                clientId: record.clientId,
                videoMonth: record.videoMonth,
                activeCount: { gt: 0 },
              },
              data: {
                activeCount: { decrement: 1 },
              },
            });
          }
        } else {
          // When transitioning from posting_date to posted, we now KEEP the
          // month counter as-is. The counter represents all reels assigned to
          // this billing month (regardless of status), so posting should not
          // reduce the displayed reel count.
          // Explicitly preserve videoMonth and reelSequenceNumber so they are never lost (DB + response)
          if (record.videoMonth != null) {
            updateData.videoMonth = record.videoMonth;
          }
          if (record.reelSequenceNumber != null) {
            updateData.reelSequenceNumber = record.reelSequenceNumber;
          }
        }
      } else if (status === "planned_posted") {
        updateData.postedDate = postedDate
          ? new Date(postedDate)
          : getNowLocal();
        updateData.isBacklog = false;

        // Store reel information if provided
        if (reelId) {
          updateData.reelId = reelId;
        }
        if (reelTitle) {
          updateData.reelTitle = reelTitle;
        }

        // Keep plannedDate as it was already set
        // Explicitly preserve videoMonth and reelSequenceNumber when posting a planned record
        if (record.videoMonth != null) {
          updateData.videoMonth = record.videoMonth;
        }
        if (record.reelSequenceNumber != null) {
          updateData.reelSequenceNumber = record.reelSequenceNumber;
        }
      } else if (status === "planned") {
        if (!plannedDate) {
          throw new Error("Planned date is required for planned status");
        }
        // Parse planned date in local timezone (IST) and set to start of day
        updateData.plannedDate = startOfDayLocal(parseDateLocal(plannedDate));
        updateData.postedDate = null;
        updateData.isBacklog = false;
        // Preserve videoMonth and reelSequenceNumber when planning (they should follow through)
      } else if (status === "missed") {
        updateData.postedDate = null;
        updateData.plannedDate = null;
        updateData.isBacklog = true;
        // Preserve videoMonth and reelSequenceNumber when marking as missed
        // These should follow through everywhere for billing cycle tracking
        // Don't clear them - they remain associated with the missed record
      }

      if (notes !== undefined) {
        updateData.notes = notes;
      }

      return await tx.clientPostingRecord.update({
        where: { id: recordId },
        data: updateData,
        include: {
          client: true,
          schedule: true,
        },
      });
    });

    // The reel was marked posted inside the transaction; its topic follows once that has committed
    if (reelId) {
      const postedReel = await prisma.reel.findUnique({ where: { id: reelId }, select: { clientTopicId: true } });
      await syncTopicStatuses(prismaUnscoped, [postedReel?.clientTopicId]);
    }

    // Update reel status if reelId is provided (after transaction succeeds)
    if (reelId && (status === "posted" || status === "planned_posted")) {
      try {
        // Get existing reel data for logging
        const existingReel = await prisma.reel.findUnique({
          where: { id: reelId },
          select: {
            id: true,
            topics: true,
            videoStatus: true,
            shootId: true,
            clientId: true,
            shoot: {
              select: {
                title: true,
                teamId: true,
              },
            },
          },
        });

        await prisma.reel.update({
          where: { id: reelId },
          data: {
            videoStatus: "posted",
            postedDate: updatedRecord.postedDate || getNowLocal(),
            postedBy: session.user.name || session.user.email || "Unknown",
          },
        });

        // The reel's "Edit: ..." card follows it to done (best-effort, never throws; a
        // no-op when the card is already done, which is the case if the transaction above
        // already marked the reel posted)
        if (existingReel) {
          await syncEditTaskFromReelStatus({
            reelId,
            clientId: existingReel.clientId,
            videoStatus: "posted",
            userId: session.user.id,
          });
        }

        // Log reel status change activity
        if (existingReel && existingReel.videoStatus !== "posted") {
          await createActivityLog({
            userId: session.user.id,
            action: "status_changed",
            entityType: "reel",
            entityId: reelId,
            description: `Reel "${existingReel.topics || "Untitled"}" status changed from "${existingReel.videoStatus || "stashed"}" to "posted" via posting record`,
            metadata: {
              reelId,
              postingRecordId: recordId,
              oldStatus: existingReel.videoStatus || "stashed",
              newStatus: "posted",
              postedDate: updatedRecord.postedDate,
              reelTitle: existingReel.topics,
            },
            oldValues: {
              videoStatus: existingReel.videoStatus || "stashed",
            },
            newValues: {
              videoStatus: "posted",
              postedDate: updatedRecord.postedDate,
              postedBy: session.user.name || session.user.email || "Unknown",
            },
            teamId: existingReel.shoot?.teamId || record.client.teamId || null,
          });
        }
      } catch (reelError) {
        logger.error("Failed to update reel status:", reelError);
        // Log error but don't fail the entire operation
        // The posting record is already updated, reel update is secondary
      }
    }

    await createActivityLog({
      userId: session.user.id,
      action: "posting_record_updated",
      entityType: "client_posting_record",
      entityId: recordId,
      description: `Updated posting record for client "${record.client.name}" to status "${status}"`,
      metadata: {
        recordId,
        clientId: record.clientId,
        status,
        postedDate: updatedRecord.postedDate,
        plannedDate: updatedRecord.plannedDate,
      },
    });

    const videoMonth =
      updatedRecord.videoMonth ||
      (updatedRecord.scheduledDate
        ? format(new Date(updatedRecord.scheduledDate), "yyyy-MM")
        : undefined);
    await invalidatePostingRecordsListCache(record.clientId);
    if (videoMonth) {
      await invalidatePostingCounterCache(record.clientId, videoMonth);
    } else {
      await invalidatePostingCounterCache(record.clientId);
    }

    // Publish to Redis for SSE
    try {
      const oldStatus = record.status;
      await publish("posting-records:updated", {
        record: updatedRecord,
        userId: session.user.id,
      });
      if (oldStatus !== status) {
        await publish("posting-records:status-changed", {
          record: updatedRecord,
          oldStatus,
          newStatus: status,
          userId: session.user.id,
        });
      }
      await publish(`posting-records:client:${record.clientId}`, {
        record: updatedRecord,
        action: "updated",
        userId: session.user.id,
      });
      // Get manager assignment if exists for manager-specific channel
      const assignment = await prisma.socialMediaManagerAssignment.findUnique({
        where: { clientId: record.clientId },
        select: { managerId: true },
      });
      if (assignment?.managerId) {
        await publish(`posting-records:manager:${assignment.managerId}`, {
          record: updatedRecord,
          action: "updated",
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish posting record event:", error);
    }

    // A post just went live: if enough of this batch is live, ask the PM to get the client's
    // shoot availability (sent once per client and batch month)
    if (status === "posted" || status === "planned_posted") {
      await notifyShootAvailabilityIfDue(record.clientId, updatedRecord.videoMonth);
    }

    return NextResponse.json({
      success: true,
      data: updatedRecord,
    });
  } catch (error: any) {
    logger.error("Update posting record status error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Internal server error" },
      { status: 500 },
    );
  }
}

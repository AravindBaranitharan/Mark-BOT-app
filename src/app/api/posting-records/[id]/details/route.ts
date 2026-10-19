import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { requirePostingRecordAccess } from "@/lib/posting-details/access";
import { updatePostingDetailsSchema } from "@/lib/posting-details/constants";
import { refreshPostingRecordCaches, toPostingDetailsDto } from "@/lib/posting-details/server";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// GET: the posting details (platform, time, caption, hashtags, thumbnail) of one posting record
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id: recordId } = await context.params;
    const access = await requirePostingRecordAccess(recordId, "read");
    if ("error" in access) return access.error;

    return NextResponse.json({ success: true, data: await toPostingDetailsDto(access.record) });
  } catch (error) {
    logger.error("Get posting details error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}

// PATCH: set or clear any of platform, scheduledTime, caption, hashtags (null / "" clears)
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id: recordId } = await context.params;
    const access = await requirePostingRecordAccess(recordId, "write");
    if ("error" in access) return access.error;

    const parsed = updatePostingDetailsSchema.safeParse(
      await request.json().catch(() => undefined),
    );
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }
    const input = parsed.data;

    const updated = await prisma.clientPostingRecord.update({
      where: { id: recordId },
      data: {
        ...(input.platform !== undefined && { platform: input.platform }),
        ...(input.scheduledTime !== undefined && { scheduledTime: input.scheduledTime }),
        ...(input.caption !== undefined && { caption: input.caption }),
        ...(input.hashtags !== undefined && { hashtags: input.hashtags }),
      },
      select: {
        id: true,
        clientId: true,
        status: true,
        scheduledDate: true,
        platform: true,
        scheduledTime: true,
        caption: true,
        hashtags: true,
        thumbnailAssetId: true,
      },
    });

    await createActivityLog({
      userId: access.userId,
      action: "posting_details_updated",
      entityType: "client_posting_record",
      entityId: recordId,
      description: `Updated posting details for client "${access.record.client.name}"`,
      metadata: {
        recordId,
        clientId: updated.clientId,
        changedFields: Object.keys(input).filter(
          (k) => input[k as keyof typeof input] !== undefined,
        ),
      },
    });

    await refreshPostingRecordCaches(updated.clientId);
    try {
      await publish(`posting-records:client:${updated.clientId}`, {
        record: updated,
        action: "updated",
        userId: access.userId,
      });
    } catch (error) {
      logger.error("Failed to publish posting details event:", error);
    }

    return NextResponse.json({ success: true, data: await toPostingDetailsDto(updated) });
  } catch (error) {
    logger.error("Update posting details error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
